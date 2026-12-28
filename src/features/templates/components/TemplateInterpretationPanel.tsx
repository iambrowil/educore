import { useMemo, useState } from 'react';
import { AlertTriangle, Save, RotateCcw } from 'lucide-react';
import {
  interpretTemplateReport,
  type InterpretedColumnMapping,
  type MappedFieldTarget,
} from '../templateInterpreter';
import type { TemplateInspectionReport } from '../templateTypes';
import { saveTemplateMappings } from '../templateService';

interface TemplateInterpretationPanelProps {
  report: TemplateInspectionReport;
  schoolId?: string | null;
  userId?: string | null;
  templateVersionId?: string | null;
  canManage?: boolean;
}

const TARGET_OPTIONS: Array<{ value: MappedFieldTarget; label: string }> = [
  { value: 'learner_id', label: 'Learner ID / Student No.' },
  { value: 'learner_name', label: 'Learner Name (identifier only)' },
  { value: 'written_work', label: 'Written Work (Numerical)' },
  { value: 'performance_task', label: 'Performance Task (Numerical)' },
  { value: 'period_exam', label: 'Period Exam (Numerical)' },
  { value: 'rubric_criterion', label: 'Rubric Criterion' },
  { value: 'competency_code', label: 'Competency Item' },
  { value: 'descriptive_note', label: 'Descriptive Observation' },
  { value: 'computed_total', label: 'Computed Output (Skip Import)' },
  { value: 'ignored', label: 'Ignored Column' },
  { value: 'unknown', label: 'Needs Review (Unknown)' },
];

export const DRAFT_HANDOFF_KEY = 'educore_template_config_handoff_v1';

export function TemplateInterpretationPanel({ report, schoolId, userId, templateVersionId, canManage = false }: TemplateInterpretationPanelProps) {
  const initialSummary = useMemo(() => interpretTemplateReport(report), [report]);
  const [mappings, setMappings] = useState<InterpretedColumnMapping[]>(initialSummary.mappings);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const handleReanalyze = () => {
    setMappings(interpretTemplateReport(report).mappings);
    setSaveNotice('Re-analyzed using deterministic rules. Manual overrides reset.');
  };

  const updateMapping = (
    id: string,
    patch: Partial<Pick<InterpretedColumnMapping, 'mapped_field' | 'max_score' | 'weight_percent'>>,
  ) => {
    setMappings((prev) =>
      prev.map((row) =>
        row.id === id
          ? {
              ...row,
              ...patch,
              is_manual_override: true,
              confidence_label: patch.mapped_field && patch.mapped_field !== 'unknown' ? 'high' : row.confidence_label,
              confidence_score: patch.mapped_field && patch.mapped_field !== 'unknown' ? 1 : row.confidence_score,
            }
          : row,
      ),
    );
  };

  const unresolvedCount = mappings.filter((m) => m.mapped_field === 'unknown').length;

  const handleSaveMappings = async () => {
    if (!schoolId || !userId || !templateVersionId || !canManage) {
      setSaveNotice('Save this inspected workbook to private storage first. Then reviewed mappings can be persisted to its immutable version.');
      return;
    }
    setIsSaving(true);
    setSaveNotice(null);
    const result = await saveTemplateMappings({ schoolId, versionId: templateVersionId, userId, mappings });
    setIsSaving(false);
    setSaveNotice(result.ok
      ? 'Reviewed mappings saved to this template version. They remain suggestions until an authorized reviewer approves the grading configuration.'
      : result.error ?? 'Could not save mappings.');
  };

  return (
    <section className="space-y-6 border-t border-line pt-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-ink-muted">Phase 4 · Deterministic Interpretation</p>
          <h2 className="mt-1 text-xl font-semibold text-ink">Header Mapping &amp; Manual Overrides</h2>
          <p className="mt-1 max-w-2xl text-sm text-ink-secondary">
            Rule-based detection only (no AI calls). Correct the suggestions, then save the reviewed column map to the stored template version. It does not approve grading rules.
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={handleReanalyze}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md border border-line-strong bg-surface px-4 py-2 text-sm font-medium text-ink transition-colors hover:bg-surface-muted"
          >
            <RotateCcw className="h-4 w-4" />
            <span>Re-analyze</span>
          </button>
          <button
            type="button"
            onClick={() => void handleSaveMappings()}
            disabled={mappings.length === 0 || isSaving || !templateVersionId || !canManage}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md bg-navy px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-navy-hover disabled:opacity-60"
          >
            <span>{isSaving ? 'Saving…' : 'Save Reviewed Mappings'}</span>
          </button>
        </div>
      </div>

      {!templateVersionId && <p className="text-xs text-ink-secondary">Mappings can be adjusted here, but saving requires the inspected workbook to be stored as a private template version first.</p>}

      {saveNotice && (
        <p role="status" className="text-xs font-medium text-verified">
          {saveNotice}
        </p>
      )}

      <dl className="grid grid-cols-2 gap-6 sm:grid-cols-3">
        <div>
          <dt className="text-xs font-medium text-ink-muted">Detected Columns</dt>
          <dd className="mt-1 font-display text-xl font-semibold text-ink tabular-nums">
            {mappings.length}
          </dd>
        </div>
        <div>
          <dt className="text-xs font-medium text-ink-muted">Needs Manual Review</dt>
          <dd className="mt-1 font-display text-xl font-semibold text-ink tabular-nums">
            {unresolvedCount}
          </dd>
        </div>
        <div>
          <dt className="text-xs font-medium text-ink-muted">Unsupported Formulas</dt>
          <dd className="mt-1 font-display text-xl font-semibold text-ink tabular-nums">
            {initialSummary.unsupported_formulas.length}
          </dd>
        </div>
      </dl>

      <div className="overflow-hidden rounded-lg border border-line bg-surface">
        <div className="border-b border-line px-5 py-3.5">
          <h3 className="text-sm font-semibold text-ink">Mapped Field Candidates</h3>
        </div>
        {mappings.length === 0 ? (
          <p className="px-5 py-6 text-sm text-ink-secondary">
            No multi-column header rows found to interpret in this workbook.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-line bg-surface-muted/60 text-xs font-medium text-ink-muted">
                  <th className="px-4 py-3">Sheet / Cell</th>
                  <th className="px-4 py-3">Detected Header</th>
                  <th className="px-4 py-3">Target Mapping</th>
                  <th className="w-24 px-4 py-3">Max</th>
                  <th className="w-24 px-4 py-3">Weight %</th>
                  <th className="px-4 py-3">Confidence</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {mappings.map((row) => (
                  <tr key={row.id}>
                    <td className="px-4 py-3 font-mono text-xs text-ink-muted tabular-nums">
                      {row.sheet_name} · {row.column_letter}
                      {row.row_number}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-ink">{row.detected_header}</p>
                      {row.warning_note && (
                        <p className="mt-0.5 text-xs text-ink-muted">{row.warning_note}</p>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <select
                        aria-label={`Target mapping for ${row.detected_header}`}
                        value={row.mapped_field}
                        onChange={(e) =>
                          updateMapping(row.id, {
                            mapped_field: e.target.value as MappedFieldTarget,
                          })
                        }
                        className="min-h-[40px] w-full min-w-[210px] rounded-md border border-line-strong bg-surface px-2.5 py-1.5 text-xs text-ink focus:border-navy focus:outline-none"
                      >
                        {TARGET_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-3">
                      <input
                        type="number"
                        min={1}
                        aria-label={`Max score for ${row.detected_header}`}
                        value={row.max_score}
                        onChange={(e) => updateMapping(row.id, { max_score: e.target.value })}
                        placeholder="—"
                        className="min-h-[40px] w-20 rounded-md border border-line-strong bg-surface px-2 py-1.5 font-mono text-xs text-ink tabular-nums focus:border-navy focus:outline-none"
                      />
                    </td>
                    <td className="px-4 py-3">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        aria-label={`Weight percent for ${row.detected_header}`}
                        value={row.weight_percent}
                        onChange={(e) => updateMapping(row.id, { weight_percent: e.target.value })}
                        placeholder="—"
                        className="min-h-[40px] w-20 rounded-md border border-line-strong bg-surface px-2 py-1.5 font-mono text-xs text-ink tabular-nums focus:border-navy focus:outline-none"
                      />
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <span
                        className={
                          row.confidence_label === 'high'
                            ? 'font-medium text-verified'
                            : row.confidence_label === 'medium'
                              ? 'font-medium text-review'
                              : 'font-medium text-blocked'
                        }
                      >
                        {row.is_manual_override
                          ? 'Manual'
                          : `${Math.round(row.confidence_score * 100)}% (${row.confidence_label})`}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {initialSummary.unsupported_formulas.length > 0 && (
        <div className="overflow-hidden rounded-lg border border-line bg-surface">
          <div className="flex items-center gap-2 border-b border-line px-5 py-3.5">
            <AlertTriangle className="h-4 w-4 text-review" />
            <h3 className="text-sm font-semibold text-ink">
              Flagged Formulas Requiring Manual Review ({initialSummary.unsupported_formulas.length})
            </h3>
          </div>
          <ul className="divide-y divide-line text-sm">
            {initialSummary.unsupported_formulas.map((f, idx) => (
              <li key={`${f.sheet_name}-${f.cell_ref}-${idx}`} className="px-5 py-3">
                <p className="font-mono text-xs text-ink">
                  {f.sheet_name}!{f.cell_ref} — ={f.formula}
                </p>
                <p className="mt-0.5 text-xs text-ink-secondary">{f.reason}</p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
