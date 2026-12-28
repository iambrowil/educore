import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Printer,
  ShieldCheck,
} from 'lucide-react';
import { PageHeader } from '../components/ui/PageHeader';
import type { ComputedLearnerResult, ReproducibleGradeSnapshot } from '../features/grading/calculationTypes';
import {
  downloadReportPdf,
  downloadReportXlsx,
  type ReportKind,
} from '../features/reports/reportExportService';
import { useAuth } from '../features/auth/AuthContext';
import { useSchool } from '../features/school/SchoolContext';
import type { StoredGradeSnapshot } from './GradebookPage';
import { supabase } from '../lib/supabase';

interface PublishedReportSnapshot {
  id: string;
  school_id: string;
  class_offering_id: string | null;
  payload_json: Record<string, unknown>;
  payload_checksum: string;
  created_at: string;
}

interface PublishedLearnerResult {
  student_id: string;
  student_number: string;
  student_name: string;
  final_numeric_grade: number | null;
  final_descriptor: string | null;
  raw_weighted_score: number | null;
  input_snapshot_json: ReproducibleGradeSnapshot;
  snapshot_checksum: string;
  engine_version: string;
}

function toStoredReportRows(
  rows: PublishedReportSnapshot[],
  offeringLabels: Record<string, string>,
): StoredGradeSnapshot[] {
  const records: StoredGradeSnapshot[] = [];
  for (const snapshot of rows) {
    const payload = snapshot.payload_json;
    const results = Array.isArray(payload.results) ? payload.results as PublishedLearnerResult[] : [];
    for (const learner of results) {
      const input = learner.input_snapshot_json;
      const config = input?.config;
      if (!learner.student_id || !learner.input_snapshot_json || !config) continue;
      const result: ComputedLearnerResult = {
        engine_version: learner.engine_version || input.engine_version,
        config_id: config.config_id,
        config_version: config.config_version,
        status: 'complete',
        raw_weighted_score: learner.raw_weighted_score ?? null,
        converted_score: null,
        final_numeric_grade: learner.final_numeric_grade ?? null,
        final_descriptor: learner.final_descriptor ?? null,
        passed: null,
        validation_errors: [],
        warnings: [],
        component_details: [],
        input_snapshot: input,
        snapshot_fingerprint: learner.snapshot_checksum || '',
      };
      const offeringId = snapshot.class_offering_id ?? String(payload.class_offering_id ?? '');
      records.push({
        id: snapshot.id + ':' + learner.student_id,
        offering_label: offeringLabels[offeringId] || String(payload.offering_label || 'Published class record'),
        student_number: learner.student_number || '',
        student_label: learner.student_name || 'Learner',
        config_title: config.title || 'Published grading configuration',
        config_version: config.config_version,
        is_synthetic: false,
        result_status: 'finalized',
        saved_at: snapshot.created_at,
        result,
      });
    }
  }
  return records;
}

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
  const { settings, brandDomain } = useSchool();
  const { activeMembership, profile } = useAuth();

  const [snapshots, setSnapshots] = useState<StoredGradeSnapshot[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterMode, setFilterMode] = useState<'all' | 'numeric'>('all');
  const [subjectFilter, setSubjectFilter] = useState<string>('all');
  const [verifyNotice, setVerifyNotice] = useState<string | null>(null);
  const [errorNotice, setErrorNotice] = useState<string | null>(null);
  const [busyExport, setBusyExport] = useState<string | null>(null);

  const offerings = useMemo(
    () => Array.from(new Set(snapshots.map((s) => s.offering_label))).sort(),
    [snapshots],
  );

  const loadSnapshots = useCallback(async () => {
    const schoolId = activeMembership?.school_id;
    if (!supabase || !schoolId) {
      setSnapshots([]);
      setErrorNotice('Sign in with an active school account to view published academic records.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setSnapshots([]);
    setSubjectFilter('all');
    setVerifyNotice(null);
    setErrorNotice(null);
    const { data, error } = await supabase.from('report_snapshots')
      .select('id, school_id, class_offering_id, payload_json, payload_checksum, created_at')
      .eq('school_id', schoolId)
      .eq('report_type', 'class_record')
      .eq('is_official', true)
      .order('created_at', { ascending: false });
    if (error) {
      setSnapshots([]);
      setErrorNotice('Could not load official report snapshots. Check report_snapshots RLS and migrations 0010–0014.');
      setLoading(false);
      return;
    }
    const snapshotRows = (data ?? []) as unknown as PublishedReportSnapshot[];
    const offeringIds = [...new Set(snapshotRows.map((row) => row.class_offering_id).filter((id): id is string => Boolean(id)))];
    const labelMap: Record<string, string> = {};
    if (offeringIds.length > 0) {
      const offeringRes = await supabase.from('class_offerings')
        .select('id, sections(name), learning_areas(title), academic_periods(label)')
        .eq('school_id', schoolId)
        .in('id', offeringIds);
      if (!offeringRes.error) {
        for (const row of (offeringRes.data ?? []) as unknown as Array<{
          id: string;
          sections: { name: string } | { name: string }[] | null;
          learning_areas: { title: string } | { title: string }[] | null;
          academic_periods: { label: string } | { label: string }[] | null;
        }>) {
          const section = Array.isArray(row.sections) ? row.sections[0] : row.sections;
          const subject = Array.isArray(row.learning_areas) ? row.learning_areas[0] : row.learning_areas;
          const period = Array.isArray(row.academic_periods) ? row.academic_periods[0] : row.academic_periods;
          labelMap[row.id] = [subject?.title, section?.name, period?.label].filter(Boolean).join(' · ') || row.id;
        }
      }
    }
    setSnapshots(toStoredReportRows(snapshotRows, labelMap));
    setLoading(false);
    setVerifyNotice('Loaded immutable, administrator-published class-record snapshots.');
  }, [activeMembership?.school_id]);

  useEffect(() => { void loadSnapshots(); }, [loadSnapshots]);

  const visible = snapshots.filter((snap) =>
    (subjectFilter === 'all' || snap.offering_label === subjectFilter) &&
    (filterMode === 'all' || snap.result.final_numeric_grade !== null),
  );

  const handleRefresh = () => { void loadSnapshots(); };

  const handleVerifyReproducibility = () => {
    setVerifyNotice('These are immutable official snapshots. Their SHA-256 checksums are generated by the database at publication time.');
  };

  const handlePdfDownload = (kind: ReportKind) => {
    setErrorNotice(null);
    setVerifyNotice(null);
    if (visible.length === 0) {
      setErrorNotice('No administrator-published records are available for this selection.');
      return;
    }
    try {
      downloadReportPdf({
        kind,
        settings,
        brandDomain,
        snapshots: visible,
        preparedByName: profile?.display_name ?? undefined,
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
      setErrorNotice('No administrator-published records are available for this selection.');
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
        title="Official Reports & Records"
        description="View and export administrator-published, immutable class records. Draft and browser-local sandbox grades are excluded."
        action={
          <div className="flex flex-wrap gap-2 print:hidden">
            <button
              type="button"
              onClick={handleVerifyReproducibility}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-md border border-line-strong bg-surface px-3.5 py-2 text-xs font-medium text-ink hover:bg-surface-muted"
            >
              <ShieldCheck className="h-4 w-4" aria-hidden="true" /> Integrity details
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

      {loading && <p className="text-xs text-ink-muted">Loading published records…</p>}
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
                  disabled={loading || visible.length === 0}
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
            { id: 'all', label: `All published (${snapshots.length})` },
            { id: 'numeric', label: `Numeric grades (${snapshots.filter((s) => s.result.final_numeric_grade !== null).length})` },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={filterMode === item.id}
              onClick={() => setFilterMode(item.id as 'all' | 'numeric')}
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
            <p className="font-medium text-ink">No published grade records yet.</p>
            <p className="mt-1">
              Official records appear here only after a teacher submits grades and an authorized administrator approves and publishes them.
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
                  <th className="px-5 py-3">Published</th>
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
                            : 'Published'}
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
