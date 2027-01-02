import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
} from 'lucide-react';
import { PageHeader } from '../components/ui/PageHeader';
import type { ComputedLearnerResult, ReproducibleGradeSnapshot } from '../features/grading/calculationTypes';
import { useAuth } from '../features/auth/AuthContext';
import { useSchool } from '../features/school/SchoolContext';
import type { StoredGradeSnapshot } from '../features/reports/legacyGradeSnapshot';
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

export function RecordsReportsPage() {
  const { brandDomain } = useSchool();
  const { activeMembership } = useAuth();

  const [snapshots, setSnapshots] = useState<StoredGradeSnapshot[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterMode, setFilterMode] = useState<'all' | 'numeric'>('all');
  const [subjectFilter, setSubjectFilter] = useState<string>('all');
  const [archiveNotice, setArchiveNotice] = useState<string | null>(null);
  const [errorNotice, setErrorNotice] = useState<string | null>(null);

  const offerings = useMemo(
    () => Array.from(new Set(snapshots.map((s) => s.offering_label))).sort(),
    [snapshots],
  );

  const loadSnapshots = useCallback(async () => {
    const schoolId = activeMembership?.school_id;
    if (!supabase || !schoolId) {
      setSnapshots([]);
      setErrorNotice('Sign in with an active school account to view retained historical snapshots.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setSnapshots([]);
    setSubjectFilter('all');
    setArchiveNotice(null);
    setErrorNotice(null);
    const { data, error } = await supabase.from('report_snapshots')
      .select('id, school_id, class_offering_id, payload_json, payload_checksum, created_at')
      .eq('school_id', schoolId)
      .eq('report_type', 'class_record')
      .eq('is_official', true)
      .order('created_at', { ascending: false });
    if (error) {
      setSnapshots([]);
      setErrorNotice('Could not load retained historical snapshots. Check report_snapshots access policies and migration state.');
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
    setArchiveNotice('Read-only legacy snapshots loaded. These records are retained for historical reference.');
  }, [activeMembership?.school_id]);

  useEffect(() => { void loadSnapshots(); }, [loadSnapshots]);

  const visible = snapshots.filter((snap) =>
    (subjectFilter === 'all' || snap.offering_label === subjectFilter) &&
    (filterMode === 'all' || snap.result.final_numeric_grade !== null),
  );

  const handleRefresh = () => { void loadSnapshots(); };

  return (
    <div className="space-y-8">
      <PageHeader
        kicker={`${brandDomain} · Historical records`}
        title="Legacy Grade Record Archive"
        description="Read-only access to retained historical grade snapshots. New pilot grades must follow the ECR filing and independent verification workflow."
      />

      {loading && <p className="text-xs text-ink-muted">Loading published records…</p>}
      {archiveNotice && (
        <p role="status" className="text-xs font-medium text-ink-secondary">{archiveNotice}</p>
      )}
      {errorNotice && (
        <p role="alert" className="text-xs font-medium text-blocked">
          {errorNotice}
        </p>
      )}

      <section className="rounded-xl border border-line bg-surface-muted p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-surface text-ink-secondary">
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-ink">Historical reference only</h2>
            <p className="mt-1 text-xs leading-relaxed text-ink-secondary">Legacy snapshots are preserved without recalculation or revision. PDF, CSV, JSON and browser-print exports are unavailable here while the pilot's server-authorized reporting workflow is being established.</p>
          </div>
        </div>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line pb-4">
        <div role="tablist" aria-label="Historical record filters" className="flex flex-wrap gap-1">
          {[
            { id: 'all', label: `All records (${snapshots.length})` },
            { id: 'numeric', label: `Numeric grades (${snapshots.filter((s) => s.result.final_numeric_grade !== null).length})` },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={filterMode === item.id}
              onClick={() => setFilterMode(item.id as 'all' | 'numeric')}
              className={`min-h-[44px] rounded-lg border px-3.5 text-sm font-medium transition-colors ${filterMode === item.id ? 'border-navy bg-navy-soft text-ink' : 'border-transparent text-ink-muted hover:bg-surface-muted hover:text-ink'}`}
            >
              {item.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {offerings.length > 0 && (
            <select value={subjectFilter} onChange={(event) => setSubjectFilter(event.target.value)} aria-label="Filter by subject" className="form-control min-h-[44px] min-w-[220px] text-sm">
              <option value="all">All subjects &amp; sections</option>
              {offerings.map((off) => <option key={off} value={off}>{off}</option>)}
            </select>
          )}
          <button type="button" onClick={handleRefresh} disabled={loading} className="min-h-[44px] rounded-lg border border-line-strong bg-surface px-4 text-sm font-medium text-ink hover:bg-surface-muted disabled:opacity-50">Reload archive</button>
        </div>
      </div>

      {/* Records Table */}
      <section className="overflow-hidden rounded-lg border border-line bg-surface">
        {visible.length === 0 ? (
          <div className="px-6 py-8 text-sm text-ink-secondary">
            <p className="font-medium text-ink">No historical snapshots found.</p>
            <p className="mt-1">This archive contains only retained legacy records. New ECR submissions are handled through a separate workflow.</p>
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
                  <th className="px-5 py-3">Archived date</th>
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
                        Legacy snapshot · {snap.config_title} · v{snap.config_version}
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
                            : 'Historical'}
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
