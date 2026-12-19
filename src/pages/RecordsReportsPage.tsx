import { useState } from 'react';
import { CheckCircle2, Download, Printer, ShieldCheck } from 'lucide-react';
import { PageHeader } from '../components/ui/PageHeader';
import { recomputeFromSnapshot } from '../features/grading/calculationEngine';
import {
  SNAPSHOTS_STORAGE_KEY,
  type StoredGradeSnapshot,
} from './GradebookPage';

function neutralizeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  const trimmed = str.replace(/"/g, '""');
  // Neutralize spreadsheet formula injection characters when exported to CSV.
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
  const [snapshots, setSnapshots] = useState<StoredGradeSnapshot[]>(() => {
    try {
      const raw = window.localStorage.getItem(SNAPSHOTS_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as StoredGradeSnapshot[]) : [];
    } catch {
      return [];
    }
  });
  const [filterMode, setFilterMode] = useState<'all' | 'official' | 'draft'>('all');
  const [verifyNotice, setVerifyNotice] = useState<string | null>(null);

  const visible = snapshots.filter((snap) => {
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
      setVerifyNotice('Reloaded stored report snapshots.');
    } catch {
      setVerifyNotice('Could not read stored snapshots.');
    }
  };

  const handleVerifyReproducibility = () => {
    if (visible.length === 0) {
      setVerifyNotice('No snapshots available to verify yet. Save or finalize entries in the Dynamic Gradebook first.');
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
        ? `Reproducibility verified: ${matched}/${visible.length} snapshot(s) reproduced bit-identically using their original config version.`
        : `Mismatch detected: ${matched}/${visible.length} snapshots matched.`,
    );
  };

  const handleExportCsv = () => {
    const header = [
      'Student No',
      'Label',
      'Class Offering',
      'Config Title',
      'Config Version',
      'Status',
      'Raw Weighted',
      'Final Numeric',
      'Descriptor',
      'Fingerprint',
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
        neutralizeCsvCell(s.result.snapshot_fingerprint),
      ].join(','),
    );

    downloadBlob(
      [header, ...lines].join('\n'),
      'educore-report-snapshots.csv',
      'text/csv;charset=utf-8',
    );
  };

  const handleExportJson = () => {
    downloadBlob(
      JSON.stringify(visible, null, 2),
      'educore-report-snapshots.json',
      'application/json',
    );
  };

  return (
    <div className="space-y-8">
      <PageHeader
        kicker="Records & Reports · Phase 8"
        title="Student Records & Report Snapshots"
        description="Historically reproducible class records and learner progress snapshots separated clearly between draft previews and finalized locked records. Verify any snapshot directly against its pinned configuration version."
        action={
          <div className="flex flex-wrap gap-2 print:hidden">
            <button
              type="button"
              onClick={handleVerifyReproducibility}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-md border border-line-strong bg-surface px-3.5 py-2 text-xs font-medium text-ink hover:bg-surface-muted"
            >
              <ShieldCheck className="h-4 w-4" /> Verify Reproducibility
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-md bg-navy px-4 py-2 text-xs font-medium text-white hover:bg-navy-hover"
            >
              <Printer className="h-4 w-4" /> Print Report
            </button>
          </div>
        }
      />

      {verifyNotice && (
        <p role="status" className="inline-flex items-center gap-2 text-xs font-medium text-verified">
          <CheckCircle2 className="h-4 w-4" />
          {verifyNotice}
        </p>
      )}

      {/* Filter & Export Strip */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line pb-4 print:hidden">
        <div role="tablist" className="flex gap-1">
          {[
            { id: 'all', label: `All (${snapshots.length})` },
            {
              id: 'official',
              label: `Finalized / Revised (${snapshots.filter((s) => s.result_status !== 'draft').length})`,
            },
            {
              id: 'draft',
              label: `Draft Previews (${snapshots.filter((s) => s.result_status === 'draft').length})`,
            },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={filterMode === item.id}
              onClick={() => setFilterMode(item.id as 'all' | 'official' | 'draft')}
              className={`min-h-[40px] border-b-2 px-3.5 text-sm font-medium transition-colors ${
                filterMode === item.id ? 'border-navy text-ink' : 'border-transparent text-ink-muted hover:text-ink'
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
            <Download className="h-3.5 w-3.5" /> CSV
          </button>
          <button
            type="button"
            onClick={handleExportJson}
            disabled={visible.length === 0}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-line-strong bg-surface px-3 text-xs font-medium text-ink hover:bg-surface-muted disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" /> JSON
          </button>
        </div>
      </div>

      {/* Snapshots Table */}
      <section className="overflow-hidden rounded-lg border border-line bg-surface">
        {visible.length === 0 ? (
          <div className="px-6 py-8 text-sm text-ink-secondary">
            <p className="font-medium text-ink">No report snapshots recorded yet.</p>
            <p className="mt-1">
              Open the <strong>Dynamic Gradebook</strong>, enter sample scores, and click <strong>Save Draft</strong> or <strong>Finalize &amp; Lock</strong> to generate reproducible snapshots here.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-line bg-surface-muted/60 text-xs font-medium text-ink-muted">
                  <th className="px-5 py-3">Learner</th>
                  <th className="px-5 py-3">Offering &amp; Config Version</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3">Result</th>
                  <th className="px-5 py-3">Fingerprint</th>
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
                          ? 'Draft Preview'
                          : snap.result_status === 'revised'
                            ? 'Official (Revised)'
                            : 'Official (Finalized)'}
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
                    <td className="px-5 py-3.5 font-mono text-xs text-ink-muted tabular-nums">
                      {snap.result.snapshot_fingerprint.slice(0, 12)}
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
