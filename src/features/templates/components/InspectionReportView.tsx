import { useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, ShieldAlert } from 'lucide-react';
import type { TemplateInspectionReport } from '../templateTypes';

interface InspectionReportViewProps {
  report: TemplateInspectionReport;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function InspectionReportView({ report }: InspectionReportViewProps) {
  const [selectedSheetIndex, setSelectedSheetIndex] = useState(0);
  const activeSheet = report.sheets[selectedSheetIndex] ?? report.sheets[0] ?? null;

  return (
    <div className="space-y-8">
      {/* Unboxed summary strip */}
      <section aria-label="Inspection summary" className="border-b border-line pb-6">
        <div className="flex flex-wrap items-center gap-3">
          {report.inspection_status === 'rejected' ? (
            <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-blocked">
              <ShieldAlert className="h-4 w-4" />
              Rejected — macro or unsafe content detected
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-verified">
              <CheckCircle2 className="h-4 w-4" />
              Inspected read-only (no macros or formulas executed)
            </span>
          )}
          <span className="font-mono text-xs text-ink-muted">{report.sanitized_filename}</span>
        </div>

        <dl className="mt-5 grid grid-cols-2 gap-6 sm:grid-cols-4">
          <div>
            <dt className="text-xs font-medium text-ink-muted">File Size</dt>
            <dd className="mt-1 font-display text-xl font-semibold text-ink tabular-nums">
              {formatBytes(report.file_size_bytes)}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-ink-muted">Worksheets</dt>
            <dd className="mt-1 font-display text-xl font-semibold text-ink tabular-nums">
              {report.sheet_count}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-ink-muted">Formula Cells</dt>
            <dd className="mt-1 font-display text-xl font-semibold text-ink tabular-nums">
              {report.formula_count}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-ink-muted">Warnings</dt>
            <dd className="mt-1 font-display text-xl font-semibold text-ink tabular-nums">
              {report.warning_count}
            </dd>
          </div>
        </dl>

        <div className="mt-5 flex flex-wrap gap-x-8 gap-y-2 text-xs text-ink-secondary">
          <div>
            <span className="font-medium text-ink-muted">SHA-256: </span>
            <span className="break-all font-mono text-ink">{report.sha256_checksum}</span>
          </div>
          <div>
            <span className="font-medium text-ink-muted">External links: </span>
            <span className="text-ink">
              {report.external_links_detected ? 'Detected (ignored)' : 'None detected'}
            </span>
          </div>
        </div>
      </section>

      {/* Findings */}
      {report.findings.length > 0 && (
        <section className="overflow-hidden rounded-lg border border-line bg-surface">
          <div className="border-b border-line px-5 py-3.5">
            <h3 className="text-sm font-semibold text-ink">
              Inspection Findings ({report.findings.length})
            </h3>
          </div>
          <ul className="divide-y divide-line">
            {report.findings.map((finding, idx) => (
              <li key={`${finding.code}-${idx}`} className="flex items-start gap-3 px-5 py-3.5 text-sm">
                {finding.severity === 'blocker' ? (
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-blocked" />
                ) : finding.severity === 'warning' ? (
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-review" />
                ) : (
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-navy" />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-2">
                    <span className="font-mono text-[11px] font-medium uppercase tracking-wide text-ink-muted">
                      {finding.code}
                    </span>
                    {finding.sheet_name && (
                      <span className="text-xs text-ink-muted">· {finding.sheet_name}</span>
                    )}
                  </div>
                  <p className="mt-0.5 leading-relaxed text-ink-secondary">{finding.message}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Worksheet Inspector */}
      {activeSheet && (
        <section className="space-y-5">
          <div className="overflow-x-auto border-b border-line">
            <div role="tablist" aria-label="Inspected worksheets" className="flex min-w-max gap-1">
              {report.sheets.map((sheet, index) => {
                const isSelected = index === selectedSheetIndex;
                return (
                  <button
                    key={`${sheet.sheet_name}-${sheet.sheet_index}`}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => setSelectedSheetIndex(index)}
                    className={`min-h-[44px] whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${
                      isSelected
                        ? 'border-navy text-ink'
                        : 'border-transparent text-ink-muted hover:text-ink'
                    }`}
                  >
                    {sheet.sheet_name}
                    {sheet.visibility !== 'visible' ? ` (${sheet.visibility})` : ''}
                  </button>
                );
              })}
            </div>
          </div>

          <dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
            <div>
              <dt className="text-xs text-ink-muted">Visibility</dt>
              <dd className="mt-0.5 font-medium capitalize text-ink">{activeSheet.visibility}</dd>
            </div>
            <div>
              <dt className="text-xs text-ink-muted">Dimensions</dt>
              <dd className="mt-0.5 font-mono text-xs text-ink tabular-nums">
                {activeSheet.row_count} rows × {activeSheet.column_count} cols
              </dd>
            </div>
            <div>
              <dt className="text-xs text-ink-muted">Merged Ranges</dt>
              <dd className="mt-0.5 font-mono text-xs text-ink tabular-nums">
                {activeSheet.merged_cell_count}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-ink-muted">Formulas Detected</dt>
              <dd className="mt-0.5 font-mono text-xs text-ink tabular-nums">
                {activeSheet.formula_cell_count}
              </dd>
            </div>
          </dl>

          {/* Header Candidate Rows */}
          <div className="overflow-hidden rounded-lg border border-line bg-surface">
            <div className="border-b border-line px-5 py-3.5">
              <h4 className="text-sm font-semibold text-ink">Detected Header Candidates</h4>
              <p className="mt-0.5 text-xs text-ink-muted">
                First non-empty text rows scanned in top 25 rows (structural labels only; truncated safely).
              </p>
            </div>
            {activeSheet.header_candidates.length === 0 ? (
              <p className="px-5 py-5 text-sm text-ink-secondary">
                No multi-column header candidate rows detected in the first 25 rows.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-line bg-surface-muted/60 text-xs font-medium text-ink-muted">
                      <th className="w-20 px-5 py-2.5">Row</th>
                      <th className="px-5 py-2.5">Detected Labels (Column : Text)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {activeSheet.header_candidates.map((row) => (
                      <tr key={row.row_number}>
                        <td className="px-5 py-3 font-mono text-xs text-ink-muted tabular-nums">
                          #{row.row_number}
                        </td>
                        <td className="px-5 py-3 text-xs leading-relaxed text-ink">
                          {row.cells.map((cell, i) => (
                            <span key={`${row.row_number}-${cell.col}-${i}`} className="mr-4 inline-block">
                              <span className="font-mono text-ink-muted">{cell.col}:</span>{' '}
                              {cell.value}
                            </span>
                          ))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Formula Text Inventory */}
          <div className="overflow-hidden rounded-lg border border-line bg-surface">
            <div className="border-b border-line px-5 py-3.5">
              <h4 className="text-sm font-semibold text-ink">
                Read-Only Formula Inventory (Sample)
              </h4>
              <p className="mt-0.5 text-xs text-ink-muted">
                Recorded strictly as plain text for Phase 4–6 review. EduCore never executes workbook formulas.
              </p>
            </div>
            {activeSheet.formula_samples.length === 0 ? (
              <p className="px-5 py-5 text-sm text-ink-secondary">
                No formulas detected in the scanned area of this worksheet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-line bg-surface-muted/60 text-xs font-medium text-ink-muted">
                      <th className="w-24 px-5 py-2.5">Cell</th>
                      <th className="px-5 py-2.5">Formula Text</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {activeSheet.formula_samples.map((sample, idx) => (
                      <tr key={`${sample.cell_ref}-${idx}`}>
                        <td className="px-5 py-2.5 font-mono text-xs text-ink-muted tabular-nums">
                          {sample.cell_ref}
                        </td>
                        <td className="break-all px-5 py-2.5 font-mono text-xs text-ink">
                          ={sample.formula}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
