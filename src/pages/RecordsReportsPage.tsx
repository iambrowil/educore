import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Printer,
  ShieldCheck,
} from 'lucide-react';
import { PageHeader } from '../components/ui/PageHeader';
import { recomputeFromSnapshot } from '../features/grading/calculationEngine';
import {
  downloadReportPdf,
  downloadReportXlsx,
  type ReportKind,
} from '../features/reports/reportExportService';
import { useAuth } from '../features/auth/AuthContext';
import { useSchool } from '../features/school/SchoolContext';
import {
  SNAPSHOTS_STORAGE_KEY,
  type StoredGradeSnapshot,
} from './GradebookPage';

function neutralizeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  const trimmed = str.replace(/"/g, '""');
  if (/^[=+\-@\t\r]/.test(trimmed)) {
    return `"'${trimmed}"`;
  }
  return `"${trimmed}"`;
}

function downloadBlob(content: string, filename: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function RecordsReportsPage() {
  const { settings, brandDomain, currentUser } = useSchool();
  const { activeMembership } = useAuth();

  const [snapshots, setSnapshots] = useState<StoredGradeSnapshot[]>(() => {
    try {
      const raw = window.localStorage.getItem(SNAPSHOTS_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as StoredGradeSnapshot[]) : [];
    } catch {
      return [];
    }
  });
  const [filterMode, setFilterMode] = useState<'all' | 'official' | 'draft'>('all');
  const [subjectFilter, setSubjectFilter] = useState<string>('all');
  const [verifyNotice, setVerifyNotice] = useState<string | null>(null);
  const [errorNotice, setErrorNotice] = useState<string | null>(null);
  const [busyExport, setBusyExport] = useState<string | null>(null);

  const offerings = useMemo(
    () => Array.from(new Set(snapshots.map((s) => s.offering_label))).sort(),
    [snapshots],
  );

  const visible = snapshots.filter((snap) => {
    if (subjectFilter !== 'all' && snap.offering_label !== subjectFilter) return false;
    if (filterMode === 'official') {
      return snap.result_status === 'finalized' || snap.result_status === 'revised';
    }
    if (filterMode === 'draft') {
      return snap.result_status === 'draft';
    }
    return true;
  });

  const handleRefresh = () => {
    try {
      const raw = window.localStorage.getItem(SNAPSHOTS_STORAGE_KEY);
      setSnapshots(raw ? (JSON.parse(raw) as StoredGradeSnapshot[]) : []);
      setErrorNotice(null);
      setVerifyNotice('Reloaded saved grade records.');
    } catch {
      setErrorNotice('Could not read saved grade records.');
    }
  };

  const handleVerifyReproducibility = () => {
    setErrorNotice(null);
    if (visible.length === 0) {
      setVerifyNotice('No records available to verify yet. Save grades in the Gradebook first.');
      return;
    }

    let matched = 0;
    for (const snap of visible) {
      const replay = recomputeFromSnapshot(snap.result.input_snapshot);
      if (
        replay.snapshot_fingerprint === snap.result.snapshot_fingerprint &&
        replay.final_numeric_grade === snap.result.final_numeric_grade
      ) {
        matched += 1;
      }
    }

    setVerifyNotice(
      matched === visible.length
        ? `Verified: ${matched}/${visible.length} record(s) reproduced cleanly.`
        : `Mismatch detected: ${matched}/${visible.length} records matched.`,
    );
  };

  const handlePdfDownload = (kind: ReportKind) => {
    setErrorNotice(null);
    setVerifyNotice(null);
    if (visible.length === 0) {
      setErrorNotice('Save grades in the Gradebook first to download a report.');
      return;
    }
    try {
      downloadReportPdf({
        kind,
        settings,
        brandDomain,
        snapshots: visible,
        preparedByName: currentUser?.displayName,
        subjectFilterLabel: subjectFilter === 'all' ? undefined : subjectFilter,
      });
      setVerifyNotice('PDF report downloaded.');
    } catch {
      setErrorNotice('Could not generate PDF report. Please check the school logo format.');
    }
  };

  const handleXlsxDownload = async (kind: ReportKind) => {
    setErrorNotice(null);
    setVerifyNotice(null);
    if (visible.length === 0) {
      setErrorNotice('Save grades in the Gradebook first to download an Excel file.');
      return;
    }
    setBusyExport(kind);
    try {
      await downloadReportXlsx({
        kind,
        settings,
        brandDomain,
        snapshots: visible,
        schoolId: activeMembership?.school_id,
      });
      setVerifyNotice('Excel (.xlsx) report downloaded.');
    } catch (err) {
      setErrorNotice(
        err instanceof Error ? err.message : 'Could not download Excel workbook.',
      );
    } finally {
      setBusyExport(null);
    }
  };

  const handleExportCsv = () => {
    const header = [
      'Student No',
      'Label',
      'Subject / Section',
      'Grading Setup',
      'Version',
      'Status',
      'Raw Weighted',
      'Final Numeric',
      'Descriptor',
    ].join(',');

    const lines = visible.map((s) =>
      [
        neutralizeCsvCell(s.student_number),
        neutralizeCsvCell(s.student_label),
        neutralizeCsvCell(s.offering_label),
        neutralizeCsvCell(s.config_title),
        neutralizeCsvCell(`v${s.config_version}`),
        neutralizeCsvCell(s.result_status),
        neutralizeCsvCell(s.result.raw_weighted_score ?? ''),
        neutralizeCsvCell(s.result.final_numeric_grade ?? ''),
        neutralizeCsvCell(s.result.final_descriptor ?? ''),
      ].join(','),
    );

    downloadBlob(
      [header, ...lines].join('\n'),
      `${settings.schoolSlug}-grade-records.csv`,
      'text/csv;charset=utf-8',
    );
  };

  const handleExportJson = () => {
    downloadBlob(
      JSON.stringify(visible, null, 2),
      `${settings.schoolSlug}-grade-records.json`,
      'application/json',
    );
  };

  const exportCards: Array<{
    kind: ReportKind;
    title: string;
    subtitle: string;
    allowXlsx: boolean;
  }> = [
    {
      kind: 'initial_grading',
      title: 'Initial Grading Report',
      subtitle: settings.reportFormat.attachedTemplateName
        ? `Uses school format (${settings.reportFormat.attachedTemplateName})`
        : 'Uses header, logo & signatories from Admin Studio',
      allowXlsx: false,
    },
    {
      kind: 'grading_sheet',
      title: 'Grading Sheet',
      subtitle: 'Complete learner list with raw scores & final grades',
      allowXlsx: true,
    },
    {
      kind: 'summary',
      title: 'Summary Report',
      subtitle: 'Subject averages, highs, lows & completion counts',
      allowXlsx: true,
    },
    {
      kind: 'consolidated',
      title: 'Consolidated Report',
      subtitle: 'Cross-subject matrix with general averages',
      allowXlsx: true,
    },
  ];

  return (
    <div className="space-y-8">
      <PageHeader
        kicker={`${brandDomain} · Reports & Exports`}
        title="Download Reports & Records"
        description="Generate ready-to-share PDF and Excel files formatted with your school header, logo, and signatories."
        action={
          <div className="flex flex-wrap gap-2 print:hidden">
            <button
              type="button"
              onClick={handleVerifyReproducibility}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-md border border-line-strong bg-surface px-3.5 py-2 text-xs font-medium text-ink hover:bg-surface-muted"
            >
              <ShieldCheck className="h-4 w-4" aria-hidden="true" /> Verify Scores
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-md bg-navy px-4 py-2 text-xs font-medium text-white hover:bg-navy-hover"
            >
              <Printer className="h-4 w-4" aria-hidden="true" /> Print
            </button>
          </div>
        }
      />

      {verifyNotice && (
        <p role="status" className="inline-flex items-center gap-2 text-xs font-medium text-verified">
          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
          {verifyNotice}
        </p>
      )}
      {errorNotice && (
        <p role="alert" className="text-xs font-medium text-blocked">
          {errorNotice}
        </p>
      )}

      {/* One-Click Download Center */}
      <section aria-labelledby="export-center-heading" className="print:hidden">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 id="export-center-heading" className="text-sm font-semibold text-ink">
            Download Center ({visible.length} record{visible.length === 1 ? '' : 's'} selected)
          </h2>
          {offerings.length > 0 && (
            <select
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value)}
              aria-label="Filter by subject"
              className="min-h-[38px] rounded-md border border-line-strong bg-surface px-3 text-xs text-ink focus:border-navy focus:outline-none"
            >
              <option value="all">All subjects &amp; sections</option>
              {offerings.map((off) => (
                <option key={off} value={off}>
                  {off}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {exportCards.map((card) => (
            <div
              key={card.kind}
              className="flex flex-col justify-between gap-4 rounded-lg border border-line bg-surface p-4"
            >
              <div>
                <h3 className="text-sm font-semibold text-ink">{card.title}</h3>
                <p className="mt-1 text-xs leading-relaxed text-ink-muted">{card.subtitle}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => handlePdfDownload(card.kind)}
                  disabled={visible.length === 0}
                  className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-md bg-navy px-3 text-xs font-medium text-white transition-colors hover:bg-navy-hover disabled:opacity-45"
                >
                  <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                  PDF
                </button>
                {card.allowXlsx && (
                  <button
                    type="button"
                    onClick={() => {
                      void handleXlsxDownload(card.kind);
                    }}
                    disabled={visible.length === 0 || busyExport === card.kind}
                    className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-md border border-line-strong bg-surface px-3 text-xs font-medium text-ink transition-colors hover:bg-surface-muted disabled:opacity-45"
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
                    {busyExport === card.kind ? 'Building…' : 'Excel'}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Filter & Data Export Strip */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line pb-4 print:hidden">
        <div role="tablist" className="flex gap-1">
          {[
            { id: 'all', label: `All (${snapshots.length})` },
            {
              id: 'official',
              label: `Finalized (${snapshots.filter((s) => s.result_status !== 'draft').length})`,
            },
            {
              id: 'draft',
              label: `Drafts (${snapshots.filter((s) => s.result_status === 'draft').length})`,
            },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={filterMode === item.id}
              onClick={() => setFilterMode(item.id as 'all' | 'official' | 'draft')}
              className={`min-h-[40px] border-b-2 px-3.5 text-sm font-medium transition-colors ${
                filterMode === item.id
                  ? 'border-navy text-ink'
                  : 'border-transparent text-ink-muted hover:text-ink'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleRefresh}
            className="min-h-[40px] rounded-md border border-line-strong bg-surface px-3 text-xs font-medium text-ink hover:bg-surface-muted"
          >
            Reload
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={visible.length === 0}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-line-strong bg-surface px-3 text-xs font-medium text-ink hover:bg-surface-muted disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" /> CSV
          </button>
          <button
            type="button"
            onClick={handleExportJson}
            disabled={visible.length === 0}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-line-strong bg-surface px-3 text-xs font-medium text-ink hover:bg-surface-muted disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" /> JSON
          </button>
        </div>
      </div>

      {/* Records Table */}
      <section className="overflow-hidden rounded-lg border border-line bg-surface">
        {visible.length === 0 ? (
          <div className="px-6 py-8 text-sm text-ink-secondary">
            <p className="font-medium text-ink">No saved grade records yet.</p>
            <p className="mt-1">
              Open the <strong>Gradebook</strong>, enter scores, and click{' '}
              <strong>Save Draft</strong> or <strong>Finalize &amp; Lock</strong> to generate
              downloadable reports here.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-line bg-surface-muted/60 text-xs font-medium text-ink-muted">
                  <th className="px-5 py-3">Learner</th>
                  <th className="px-5 py-3">Subject / Section</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3">Result</th>
                  <th className="px-5 py-3">Saved</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {visible.map((snap) => (
                  <tr key={snap.id}>
                    <td className="px-5 py-3.5">
                      <div className="font-medium text-ink">{snap.student_label}</div>
                      <div className="font-mono text-xs text-ink-muted tabular-nums">
                        {snap.student_number}
                      </div>
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="text-ink">{snap.offering_label}</div>
                      <div className="text-xs text-ink-muted">
                        {snap.config_title} · v{snap.config_version}
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-xs">
                      <span
                        className={
                          snap.result_status === 'draft'
                            ? 'font-medium text-review'
                            : 'font-medium text-verified'
                        }
                      >
                        {snap.result_status === 'draft'
                          ? 'Draft'
                          : snap.result_status === 'revised'
                            ? 'Revised'
                            : 'Finalized'}
                      </span>
                    </td>
                    <td className="px-5 py-3.5">
                      {snap.result.final_numeric_grade !== null ? (
                        <span className="font-display text-base font-semibold text-ink tabular-nums">
                          {snap.result.final_numeric_grade}
                        </span>
                      ) : (
                        <span className="text-xs text-ink-secondary">
                          {snap.result.final_descriptor || snap.result.status}
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-xs text-ink-muted tabular-nums">
                      {new Date(snap.saved_at).toLocaleDateString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
