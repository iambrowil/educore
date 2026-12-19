import type { TemplateInspectionReport } from './templateTypes';

export type MappedFieldTarget =
  | 'learner_id'
  | 'learner_name'
  | 'written_work'
  | 'performance_task'
  | 'period_exam'
  | 'rubric_criterion'
  | 'competency_code'
  | 'descriptive_note'
  | 'computed_total'
  | 'ignored'
  | 'unknown';

export interface InterpretedColumnMapping {
  id: string;
  sheet_name: string;
  row_number: number;
  column_letter: string;
  detected_header: string;
  mapped_field: MappedFieldTarget;
  confidence_score: number; // 0..1
  confidence_label: 'high' | 'medium' | 'low';
  is_manual_override: boolean;
  component_label: string;
  max_score: string;
  weight_percent: string;
  warning_note: string | null;
}

export interface InterpretationSummary {
  mappings: InterpretedColumnMapping[];
  unsupported_formulas: Array<{ sheet_name: string; cell_ref: string; formula: string; reason: string }>;
  ambiguous_count: number;
}

const RULES: Array<{
  pattern: RegExp;
  target: MappedFieldTarget;
  confidence: number;
  label: string;
}> = [
  { pattern: /\b(lrn|learner\s*(no|id|number)|student\s*(no|id|number))\b/i, target: 'learner_id', confidence: 0.94, label: 'Learner ID' },
  { pattern: /\b(learner|student|pupil)\s*name|\bfull\s*name\b|\blast\s*name\b/i, target: 'learner_name', confidence: 0.92, label: 'Learner Name' },
  { pattern: /\b(ww|written\s*work|quiz|quizzes|seatwork)\b/i, target: 'written_work', confidence: 0.85, label: 'Written Work' },
  { pattern: /\b(pt|performance\s*task|project|lab|output|practicum)\b/i, target: 'performance_task', confidence: 0.85, label: 'Performance Task' },
  { pattern: /\b(qa|qe|quarter(ly)?\s*(assessment|exam)|period\s*exam|final\s*exam|midterm)\b/i, target: 'period_exam', confidence: 0.86, label: 'Period Exam' },
  { pattern: /\b(rubric|criterion|criteria|scoring\s*guide)\b/i, target: 'rubric_criterion', confidence: 0.8, label: 'Rubric Criterion' },
  { pattern: /\b(comp|competenc(y|ies)|learning\s*outcome|melc|skill)\b/i, target: 'competency_code', confidence: 0.8, label: 'Competency' },
  { pattern: /\b(remark|observation|comment|descriptive|narrative|note)\b/i, target: 'descriptive_note', confidence: 0.78, label: 'Descriptive Note' },
  { pattern: /\b(total|ps|ws|initial\s*grade|quarterly\s*grade|final\s*grade|transmuted|average|avg)\b/i, target: 'computed_total', confidence: 0.88, label: 'Computed Output (ignored on import)' },
];

const UNSUPPORTED_FORMULA_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  { pattern: /\b(VLOOKUP|HLOOKUP|XLOOKUP|INDEX|MATCH)\s*\(/i, reason: 'Lookup table formula — configure explicit conversion bands in Phase 5.' },
  { pattern: /\b(INDIRECT|OFFSET|WEBSERVICE|HYPERLINK)\s*\(/i, reason: 'Dynamic/external reference formula is blocked for safety.' },
  { pattern: /\b(SHARED)\s*\(/i, reason: 'Shared formula reference — expand and review manually.' },
  { pattern: /!\[|\]/i, reason: 'Cross-workbook external reference is ignored.' },
];

function classifyConfidence(score: number): 'high' | 'medium' | 'low' {
  if (score >= 0.85) return 'high';
  if (score >= 0.65) return 'medium';
  return 'low';
}

/**
 * Pure deterministic header & formula interpreter (no AI calls, no API keys required).
 * Flags ambiguous columns and unsupported formulas for explicit human review.
 */
export function interpretTemplateReport(
  report: TemplateInspectionReport,
): InterpretationSummary {
  const mappings: InterpretedColumnMapping[] = [];
  const unsupportedFormulas: InterpretationSummary['unsupported_formulas'] = [];

  for (const sheet of report.sheets) {
    // Use the richest candidate header row (most non-empty labels) per sheet.
    const primaryHeader = [...sheet.header_candidates].sort(
      (a, b) => b.cells.length - a.cells.length,
    )[0];

    if (primaryHeader) {
      for (const cell of primaryHeader.cells) {
        let matchedTarget: MappedFieldTarget = 'unknown';
        let confidence = 0.2;
        let label = cell.value;

        for (const rule of RULES) {
          if (rule.pattern.test(cell.value)) {
            matchedTarget = rule.target;
            confidence = rule.confidence;
            label = rule.label;
            break;
          }
        }

        const isUnknown = matchedTarget === 'unknown';
        const warningNote = isUnknown
          ? 'Unrecognized header label — assign a target manually or set to Ignored.'
          : matchedTarget === 'computed_total'
            ? 'Computed summary column detected. EduCore recalculates grades deterministically instead of trusting spreadsheet outputs.'
            : confidence < 0.85
              ? 'Moderate confidence — confirm component mapping and weight before approving.'
              : null;

        mappings.push({
          id: `${sheet.sheet_name}-${primaryHeader.row_number}-${cell.col}`,
          sheet_name: sheet.sheet_name,
          row_number: primaryHeader.row_number,
          column_letter: cell.col,
          detected_header: cell.value,
          mapped_field: matchedTarget,
          confidence_score: confidence,
          confidence_label: classifyConfidence(confidence),
          is_manual_override: false,
          component_label: label,
          max_score: '',
          weight_percent: '',
          warning_note: warningNote,
        });
      }
    }

    for (const sample of sheet.formula_samples) {
      for (const rule of UNSUPPORTED_FORMULA_PATTERNS) {
        if (rule.pattern.test(sample.formula)) {
          unsupportedFormulas.push({
            sheet_name: sheet.sheet_name,
            cell_ref: sample.cell_ref,
            formula: sample.formula,
            reason: rule.reason,
          });
          break;
        }
      }
    }
  }

  const ambiguousCount = mappings.filter(
    (m) => m.mapped_field === 'unknown' || m.confidence_label === 'low',
  ).length;

  return {
    mappings,
    unsupported_formulas: unsupportedFormulas,
    ambiguous_count: ambiguousCount,
  };
}
