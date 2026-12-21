import { useCallback, useEffect, useMemo, useState } from 'react';
import { BookOpen, Lock, RefreshCw } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../features/auth/AuthContext';

export interface LinkedStudentProfile {
  id: string;
  school_id: string;
  student_number: string;
  first_name: string;
  middle_name: string | null;
  last_name: string;
  suffix: string | null;
}

interface StudentReportSnapshot {
  id: string;
  school_id: string;
  academic_period_id: string | null;
  class_offering_id: string | null;
  payload_json: {
    student_name?: string;
    student_number?: string;
    offering_label?: string;
    subject_name?: string;
    section_name?: string;
    academic_period_label?: string;
    final_numeric_grade?: number | null;
    final_descriptor?: string | null;
    raw_weighted_score?: number | null;
    competency_summary?: unknown;
    published_at?: string;
  };
  payload_checksum: string;
  created_at: string;
}

export function StudentAcademicRecordsPage({ profiles }: { profiles: LinkedStudentProfile[] }) {
  const { signOut } = useAuth();
  const [records, setRecords] = useState<StudentReportSnapshot[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const studentIds = useMemo(() => profiles.map((profile) => profile.id), [profiles]);
  const studentName = profiles.length === 1
    ? [profiles[0].first_name, profiles[0].middle_name, profiles[0].last_name, profiles[0].suffix].filter(Boolean).join(' ')
    : 'Student';

  const loadRecords = useCallback(async () => {
    if (!supabase || studentIds.length === 0) {
      setRecords([]);
      setError('Your student account is not connected to an academic record.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    const { data, error: queryError } = await supabase.from('report_snapshots')
      .select('id, school_id, academic_period_id, class_offering_id, payload_json, payload_checksum, created_at, student_id')
      .eq('report_type', 'student_progress')
      .eq('is_official', true)
      .in('student_id', studentIds)
      .order('created_at', { ascending: false });
    if (queryError) {
      setRecords([]);
      setError('We could not load your published academic records. Please try again or contact your school administrator.');
      setLoading(false);
      return;
    }
    setRecords((data ?? []) as unknown as StudentReportSnapshot[]);
    setLoading(false);
  }, [studentIds]);

  useEffect(() => { void loadRecords(); }, [loadRecords]);

  const graded = records.filter((record) => typeof record.payload_json.final_numeric_grade === 'number');
  const average = graded.length > 0
    ? (graded.reduce((sum, record) => sum + (record.payload_json.final_numeric_grade ?? 0), 0) / graded.length).toFixed(2)
    : '—';

  return (
    <main className="min-h-dvh bg-canvas px-4 py-8 text-ink sm:px-6">
      <div className="mx-auto max-w-5xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b-[3px] border-navy pb-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-ink-muted">EduCore · Student Portal</p>
            <h1 className="mt-1 font-display text-2xl font-semibold">My Academic Records</h1>
            <p className="mt-1 text-sm text-ink-secondary">Welcome, {studentName}. These are official records published by your school.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void loadRecords()} disabled={loading} className="inline-flex min-h-[42px] items-center gap-2 rounded-md border border-line-strong bg-surface px-3 text-sm font-medium disabled:opacity-50">
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </button>
            <button type="button" onClick={() => void signOut()} className="min-h-[42px] rounded-md border border-line-strong bg-surface px-3 text-sm font-medium">Sign out</button>
          </div>
        </header>

        <div className="flex items-center gap-2 rounded-md border border-line bg-surface px-4 py-3 text-xs text-ink-secondary">
          <Lock className="h-4 w-4 shrink-0" />
          Read-only access. EduCore retrieves records linked to your authenticated student profile; it does not match by name or student number alone.
        </div>

        {error && <p role="alert" className="rounded-md border border-blocked/30 bg-surface px-4 py-3 text-sm text-blocked">{error}</p>}
        {loading && <p className="text-sm text-ink-muted">Loading your official records…</p>}

        {!loading && !error && (
          <>
            <section className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-lg border border-line bg-surface p-4">
                <p className="text-xs text-ink-muted">Published subject records</p>
                <p className="mt-1 font-display text-2xl font-semibold tabular-nums">{records.length}</p>
              </div>
              <div className="rounded-lg border border-line bg-surface p-4">
                <p className="text-xs text-ink-muted">Numeric grades posted</p>
                <p className="mt-1 font-display text-2xl font-semibold tabular-nums">{graded.length}</p>
              </div>
              <div className="rounded-lg border border-line bg-surface p-4">
                <p className="text-xs text-ink-muted">Mean of posted numeric grades</p>
                <p className="mt-1 text-[10px] text-ink-muted">Informational only; not an official general average.</p>
                <p className="mt-1 font-display text-2xl font-semibold tabular-nums">{average}</p>
              </div>
            </section>

            <section className="overflow-hidden rounded-lg border border-line bg-surface">
              <div className="flex items-center gap-2 border-b border-line px-5 py-4">
                <BookOpen className="h-4 w-4 text-ink-muted" />
                <div>
                  <h2 className="text-sm font-semibold">Published Grades</h2>
                  <p className="text-xs text-ink-muted">Only approved and officially published records are shown.</p>
                </div>
              </div>
              {records.length === 0 ? (
                <div className="px-6 py-12 text-center">
                  <p className="text-sm font-medium">No published grades yet</p>
                  <p className="mt-1 text-xs text-ink-muted">Your grades will appear after your teacher submits them and an authorized school reviewer publishes the official report.</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[640px] text-left text-sm">
                    <thead className="bg-surface-muted/60 text-xs text-ink-muted">
                      <tr>
                        <th className="px-5 py-3">Subject / Section</th>
                        <th className="px-5 py-3">Academic Period</th>
                        <th className="px-5 py-3">Final Grade</th>
                        <th className="px-5 py-3">Remarks</th>
                        <th className="px-5 py-3">Published</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {records.map((record) => (
                        <tr key={record.id}>
                          <td className="px-5 py-3.5">
                            <p className="font-medium">{record.payload_json.offering_label || record.payload_json.subject_name || 'Academic record'}</p>
                            <p className="text-xs text-ink-muted">{record.payload_json.section_name || ''}</p>
                          </td>
                          <td className="px-5 py-3.5 text-xs text-ink-secondary">{record.payload_json.academic_period_label || '—'}</td>
                          <td className="px-5 py-3.5 font-display text-base font-semibold tabular-nums">{record.payload_json.final_numeric_grade ?? '—'}</td>
                          <td className="px-5 py-3.5 text-xs text-ink-secondary">{record.payload_json.final_descriptor || '—'}</td>
                          <td className="px-5 py-3.5 text-xs text-ink-muted">{new Date(record.created_at).toLocaleDateString()}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
            <p className="text-[11px] text-ink-muted">Official records are read-only and retained as immutable school snapshots. For corrections, contact your teacher or school administrator.</p>
          </>
        )}
      </div>
    </main>
  );
}
