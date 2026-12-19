import type { GradingConfigDefinition } from '../grading/calculationTypes';
import type { TemplateInspectionReport } from '../templates/templateTypes';

export type EcrCalendarFormat = 'three_term' | 'four_quarter' | 'two_semester';

export interface EcrComponentWeights {
  writtenWork: number;
  performanceTask: number;
  exam: number;
}

export interface EcrTemplateAttachmentMeta {
  originalFilename: string;
  sanitizedFilename: string;
  fileSizeBytes: number;
  sha256Checksum: string;
  sheetCount: number;
  formulaCount: number;
  warningCount: number;
  detectedSheets: string[];
  hasHiddenSheet: boolean;
  /** Optional base64 data URL kept only for small workbooks (<= 1.5 MB) so teachers can download the blank sheet. */
  fileDataUrl: string | null;
}

export interface EcrTemplateAssignment {
  id: string;
  schoolSlug: string;
  title: string;
  subjectArea: string;
  gradeLevel: string;
  calendarFormat: EcrCalendarFormat;
  schoolYear: string;
  memoReference: string;
  passingThreshold: number;
  weights: EcrComponentWeights;
  status: 'active' | 'archived';
  version: number;
  attachment: EcrTemplateAttachmentMeta | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface EcrPresetOption {
  id: string;
  label: string;
  subjectHint: string;
  gradeHint: string;
  weights: EcrComponentWeights;
  calendarFormat: EcrCalendarFormat;
  memoHint: string;
}

/**
 * Editable starting-point presets reflecting common DepEd learning area groupings
 * (including SY 2026–2027 three-term / MATATAG updates). Admins can adjust any weight
 * or attach a newer official .xlsx whenever DepEd issues a revised template.
 */
export const ECR_PRESETS: EcrPresetOption[] = [
  {
    id: 'lang-ap-esp',
    label: 'Languages / AP / EsP',
    subjectHint: 'English / Filipino / AP',
    gradeHint: 'Grades 1–10',
    weights: { writtenWork: 30, performanceTask: 50, exam: 20 },
    calendarFormat: 'three_term',
    memoHint: 'SY 2026–2027 · 3-Term ECR (Editable)',
  },
  {
    id: 'math-science',
    label: 'Math & Science',
    subjectHint: 'Mathematics / Science',
    gradeHint: 'Grades 4–10',
    weights: { writtenWork: 40, performanceTask: 40, exam: 20 },
    calendarFormat: 'three_term',
    memoHint: 'SY 2026–2027 · 3-Term ECR (Editable)',
  },
  {
    id: 'mapeh-epp-tle',
    label: 'MAPEH / EPP / TLE',
    subjectHint: 'MAPEH / TLE / EPP',
    gradeHint: 'Grades 4–10',
    weights: { writtenWork: 20, performanceTask: 60, exam: 20 },
    calendarFormat: 'three_term',
    memoHint: 'SY 2026–2027 · 3-Term ECR (Editable)',
  },
  {
    id: 'gmrc-values',
    label: 'GMRC / Values Ed',
    subjectHint: 'GMRC / Values Education',
    gradeHint: 'Grades 1–10',
    weights: { writtenWork: 20, performanceTask: 50, exam: 30 },
    calendarFormat: 'three_term',
    memoHint: 'SY 2026–2027 · 3-Term MATATAG (Editable)',
  },
  {
    id: 'shs-core',
    label: 'SHS Core / Academic',
    subjectHint: 'SHS Core Subject',
    gradeHint: 'Grades 11–12',
    weights: { writtenWork: 25, performanceTask: 50, exam: 25 },
    calendarFormat: 'two_semester',
    memoHint: 'SY 2026–2027 · Senior High School (Editable)',
  },
  {
    id: 'shs-tvl',
    label: 'SHS TVL / Immersion',
    subjectHint: 'TVL / Work Immersion',
    gradeHint: 'Grades 11–12',
    weights: { writtenWork: 20, performanceTask: 60, exam: 20 },
    calendarFormat: 'two_semester',
    memoHint: 'SY 2026–2027 · Senior High School (Editable)',
  },
];

export const GRADE_LEVEL_OPTIONS = [
  'Kindergarten',
  'Grade 1',
  'Grade 2',
  'Grade 3',
  'Grades 1–3 (Key Stage 1)',
  'Grade 4',
  'Grade 5',
  'Grade 6',
  'Grades 4–6 (Key Stage 2)',
  'Grade 7',
  'Grade 8',
  'Grade 9',
  'Grade 10',
  'Grades 7–10 (JHS)',
  'Grade 11',
  'Grade 12',
  'Grades 11–12 (SHS)',
];

export function formatCalendarFormat(fmt: EcrCalendarFormat): string {
  switch (fmt) {
    case 'three_term':
      return '3 Terms (Trimester)';
    case 'four_quarter':
      return '4 Quarters';
    case 'two_semester':
      return '2 Semesters (SHS)';
  }
}

export function formatWeightsSummary(w: EcrComponentWeights): string {
  return `WW ${w.writtenWork}% · PT ${w.performanceTask}% · Exam ${w.exam}%`;
}

export function detectEcrTraitsFromReport(report: TemplateInspectionReport): {
  calendarFormat: EcrCalendarFormat;
  detectedSheets: string[];
  hasHiddenSheet: boolean;
  summaryHint: string;
} {
  const sheetNames = report.sheets.map((s) => s.sheet_name);
  const joined = sheetNames.join(' ').toLowerCase();
  const hasHiddenSheet = report.sheets.some((s) => s.visibility !== 'visible');

  let calendarFormat: EcrCalendarFormat = 'three_term';
  if (/q4|4th\s*q|fourth\s*q/i.test(joined)) {
    calendarFormat = 'four_quarter';
  } else if (/sem|semester|midterm|finals/i.test(joined) && !/t3|3rd\s*term/i.test(joined)) {
    calendarFormat = 'two_semester';
  } else if (/t1|t2|t3|1st\s*term|2nd\s*term|3rd\s*term|trimester/i.test(joined)) {
    calendarFormat = 'three_term';
  }

  const keyHits: string[] = [];
  if (/input|data/i.test(joined)) keyHits.push('Input Data');
  if (/ww|written/i.test(joined)) keyHits.push('Written Works');
  if (/pt|performance/i.test(joined)) keyHits.push('Performance Tasks');
  if (/qa|qe|exam|assessment/i.test(joined)) keyHits.push('Term/Quarter Exam');
  if (/summary|final|grade/i.test(joined)) keyHits.push('Summary Sheet');

  const summaryHint =
    keyHits.length > 0
      ? `Detected ECR sections: ${keyHits.join(', ')}`
      : `${report.sheet_count} worksheet(s) inspected cleanly`;

  return { calendarFormat, detectedSheets: sheetNames, hasHiddenSheet, summaryHint };
}

/**
 * Converts a school-published ECR Template into a deterministic GradingConfigDefinition
 * so teachers automatically get the right WW / PT / Exam weights in the Gradebook.
 */
export function ecrTemplateToGradingConfig(tpl: EcrTemplateAssignment): GradingConfigDefinition {
  return {
    config_id: `ecr-${tpl.id}`,
    config_version: tpl.version,
    title: `${tpl.subjectArea} · ${tpl.gradeLevel} — ${tpl.title}`,
    assessment_approach: 'numerical',
    is_synthetic_preset: false,
    missing_score_policy: 'zero',
    rounding_mode: 'half_up',
    rounding_decimals: 0,
    passing_threshold: tpl.passingThreshold || 75,
    components: [
      {
        key: 'ww',
        label: 'Written Works (WW)',
        assessment_mode: 'numerical',
        weight_percent: tpl.weights.writtenWork,
        max_score: 50,
      },
      {
        key: 'pt',
        label: 'Performance Tasks (PT)',
        assessment_mode: 'numerical',
        weight_percent: tpl.weights.performanceTask,
        max_score: 50,
      },
      {
        key: 'qa',
        label: tpl.calendarFormat === 'four_quarter' ? 'Quarterly Assessment (QA)' : 'Term Exam (EX)',
        assessment_mode: 'numerical',
        weight_percent: tpl.weights.exam,
        max_score: 50,
      },
    ],
    // Clean, transparent editable descriptor bands based on passing threshold (no hidden macros).
    conversion_scale: [
      { min_raw: 0, max_raw: 59.999, converted_value: 68, descriptor: 'Did Not Meet Expectations' },
      { min_raw: 60, max_raw: 74.999, converted_value: 74, descriptor: 'Did Not Meet Expectations' },
      { min_raw: 75, max_raw: 79.999, converted_value: 78, descriptor: 'Fairly Satisfactory' },
      { min_raw: 80, max_raw: 84.999, converted_value: 83, descriptor: 'Satisfactory' },
      { min_raw: 85, max_raw: 89.999, converted_value: 88, descriptor: 'Very Satisfactory' },
      { min_raw: 90, max_raw: 100, converted_value: 95, descriptor: 'Outstanding' },
    ],
  };
}
