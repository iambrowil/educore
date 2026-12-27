import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Flag, RefreshCw, Users } from 'lucide-react';
import { PageHeader } from '../components/ui/PageHeader';
import { useAuth } from '../features/auth/AuthContext';
import { supabase } from '../lib/supabase';

interface GradeRow {
  id: string;
  student_id: string;
  class_offering_id: string;
  quarterly_grades: Record<string, unknown>;
  final_grade: unknown;
  remark: string | null;
  record_status: 'verified' | 'corrected' | 'superseded';
  verified_at: string;
  student: {
    id: string;
    student_number: string;
    first_name: string;
    middle_name: string | null;
    last_name: string;
    suffix: string | null;
  };
  offering: {
    id: string;
    section_id: string;
    academic_period_id: string;
    section: { id: string; name: string };
    subject: { id: string; title: string };
    period: { id: string; label: string };
  };
}

function displayGrade(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'object') {
    const item = value as Record<string, unknown>;
    const candidate = item.value ?? item.grade ?? item.descriptor ?? item.label;
    return candidate === null || candidate === undefined ? '—' : String(candidate);
  }
  return String(value);
}

function learnerName(student: GradeRow['student']): string {
  return `${student.last_name}, ${student.first_name} ${student.middle_name ?? ''} ${student.suffix ?? ''}`.replace(/\\s+/g, ' ').trim();
}

export function AdviserConsolidationPage() {
  const { activeMembership, hasPermission } = useAuth();
  const schoolId = activeMembership?.school_id ?? null;
  const canRead = hasPermission('results.read_advisory')
    || hasPermission('results.read_school')
    || hasPermission('results.finalize');
  const [rows, setRows] = useState<GradeRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sectionId, setSectionId] = useState('');
  const [periodId, setPeriodId] = useState('');
  const [correctionTarget, setCorrectionTarget] = useState<GradeRow | null>(null);
  const [correctionReason, setCorrectionReason] = useState('');
  const [requestBusy, setRequestBusy] = useState(false);
  const [requestNotice, setRequestNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!supabase || !schoolId || !canRead) {
      setRows([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    const { data, error: queryError } = await supabase
      .from('ecr_subject_grade_records')
      .select(`
        id, student_id, class_offering_id, quarterly_grades, final_grade,
        remark, record_status, verified_at,
        student:student_profiles!inner(
          id, student_number, first_name, middle_name, last_name, suffix
        ),
        offering:class_offerings!inner(
          id, section_id, academic_period_id,
          section:sections!inner(id, name),
          subject:learning_areas!inner(id, title),
          period:academic_periods!inner(id, label)
        )
      `)
      .eq('school_id', schoolId)
      .in('record_status', ['verified', 'corrected'])
      .order('verified_at', { ascending: false });

    if (queryError) {
      setRows([]);
      setError('Could not load consolidated subject grades. Confirm migration 0032 is installed and your advisory access is active.');
    } else {
      setRows((data ?? []) as unknown as GradeRow[]);
    }
    setLoading(false);
  }, [schoolId, canRead]);

  useEffect(() => { void load(); }, [load]);

  const sections = useMemo(() => {
    const map = new Map<string, string>();
    rows.forEach((row) => map.set(row.offering.section_id, row.offering.section.name));
    return [...map.entries()].map(([id, label]) => ({ id, label }));
  }, [rows]);

  const periods = useMemo(() => {
    const map = new Map<string, string>();
    rows.forEach((row) => map.set(row.offering.academic_period_id, row.offering.period.label));
    return [...map.entries()].map(([id, label]) => ({ id, label }));
  }, [rows]);

  useEffect(() => {
    if (!sectionId && sections.length) setSectionId(sections[0].id);
    if (!periodId && periods.length) setPeriodId(periods[0].id);
  }, [sections, periods, sectionId, periodId]);

  const visibleRows = useMemo(() => rows.filter((row) =>
    (!sectionId || row.offering.section_id === sectionId)
    && (!periodId || row.offering.academic_period_id === periodId)
  ), [rows, sectionId, periodId]);

  const subjects = useMemo(() => {
    const map = new Map<string, string>();
    visibleRows.forEach((row) => map.set(row.class_offering_id, row.offering.subject.title));
    return [...map.entries()];
  }, [visibleRows]);

  const students = useMemo(() => {
    const map = new Map<string, GradeRow['student']>();
    visibleRows.forEach((row) => map.set(row.student_id, row.student));
    return [...map.values()].sort((a, b) =>
      a.last_name.localeCompare(b.last_name) || a.first_name.localeCompare(b.first_name)
    );
  }, [visibleRows]);

  const submitCorrectionRequest = async () => {
    if (!supabase || !correctionTarget || correctionReason.trim().length < 5) return;
    setRequestBusy(true);
    setRequestNotice(null);
    const { error: requestError } = await supabase.rpc('request_ecr_grade_correction', {
      p_grade_record_id: correctionTarget.id,
      p_reason: correctionReason.trim(),
    });
    setRequestBusy(false);
    if (requestError) {
      setRequestNotice('The correction request could not be submitted. Refresh the record and confirm your advisory access.');
      return;
    }
    setRequestNotice('Correction request sent to the responsible subject teacher and school administrators.');
    setCorrectionTarget(null);
    setCorrectionReason('');
  };

  const rowByStudentOffering = useMemo(() => {
    const map = new Map<string, GradeRow>();
    visibleRows.forEach((row) => map.set(`${row.student_id}:${row.class_offering_id}`, row));
    return map;
  }, [visibleRows]);

  if (!canRead) {
    return <main className="p-6 text-sm text-ink-secondary">Your account does not have permission to view advisory consolidation.</main>;
  }

  return (
    <main className="space-y-5 p-4 text-ink sm:p-6">
      <PageHeader
        kicker="Adviser workspace"
        title="Live Summary of Grades"
        description="Verified subject grades appear here automatically. This workspace is read-only for subject grades."
        action={(
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-line bg-surface px-3 text-sm font-medium disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        )}
      />

      {error && (
        <div role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <div className="flex items-start gap-2"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />{error}</div>
        </div>
      )}

      <section className="grid gap-3 rounded-xl border border-line bg-surface p-4 sm:grid-cols-3">
        <label className="text-xs font-semibold text-ink-secondary">
          Advisory section
          <select value={sectionId} onChange={(event) => setSectionId(event.target.value)} className="mt-1 min-h-[44px] w-full rounded-md border border-line bg-canvas px-3 text-sm text-ink">
            {sections.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        </label>
        <label className="text-xs font-semibold text-ink-secondary">
          Grading period
          <select value={periodId} onChange={(event) => setPeriodId(event.target.value)} className="mt-1 min-h-[44px] w-full rounded-md border border-line bg-canvas px-3 text-sm text-ink">
            {periods.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        </label>
        <div className="flex items-end gap-2 text-sm text-ink-secondary">
          <Users className="h-4 w-4" />
          <span>{students.length} learners · {subjects.length} subject offerings received</span>
        </div>
      </section>

      <section className="overflow-hidden rounded-xl border border-line bg-surface">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line p-4">
          <div>
            <h2 className="font-semibold">Consolidated subject grades</h2>
            <p className="mt-1 text-xs text-ink-secondary">Only verified or corrected subject records are included.</p>
          </div>
          <span className="rounded-full border border-line bg-canvas px-3 py-1 text-xs text-ink-secondary">Live data</span>
        </div>
        {loading ? (
          <p className="p-6 text-sm text-ink-secondary">Loading consolidated grades…</p>
        ) : students.length === 0 ? (
          <p className="p-6 text-sm text-ink-secondary">No verified ECR grades are available for this section and period yet. Subject records will appear after verification.</p>
        ) : (
          <div className="max-w-full overflow-x-auto">
            <table className="w-full min-w-[760px] border-collapse text-left text-sm">
              <thead className="bg-canvas text-xs text-ink-secondary">
                <tr>
                  <th className="sticky left-0 bg-canvas px-3 py-3 font-semibold">Learner</th>
                  {subjects.map(([id, label]) => <th key={id} className="px-3 py-3 font-semibold">{label}</th>)}
                </tr>
              </thead>
              <tbody>
                {students.map((student) => (
                  <tr key={student.id} className="border-t border-line">
                    <th scope="row" className="sticky left-0 bg-surface px-3 py-3 font-medium">
                      <span className="block">{learnerName(student)}</span>
                      <span className="mt-0.5 block text-xs font-normal text-ink-muted">{student.student_number}</span>
                    </th>
                    {subjects.map(([offeringId]) => {
                      const grade = rowByStudentOffering.get(`${student.id}:${offeringId}`);
                      return (
                        <td key={offeringId} className="px-3 py-3 tabular-nums">
                          {grade ? (
                            <span className="inline-flex items-center gap-2">
                              <span>{displayGrade(grade.final_grade)}</span>
                              <button type="button" title="Request grade correction" aria-label={`Request correction for ${learnerName(student)}`} onClick={() => { setCorrectionTarget(grade); setCorrectionReason(''); setRequestNotice(null); }} className="rounded p-1 text-ink-muted hover:bg-canvas hover:text-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy">
                                <Flag className="h-3.5 w-3.5" />
                              </button>
                            </span>
                          ) : <span className="text-ink-muted">—</span>}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {correctionTarget && (
        <section className="space-y-3 rounded-xl border border-line bg-surface p-4" aria-label="Request grade correction">
          <div className="flex items-center gap-2 text-sm font-semibold"><Flag className="h-4 w-4" /> Request a subject-grade correction</div>
          <p className="text-sm text-ink-secondary">{learnerName(correctionTarget.student)} · {correctionTarget.offering.subject.title} · Current final grade: {displayGrade(correctionTarget.final_grade)}</p>
          <label className="block text-xs font-semibold text-ink-secondary">Reason for review
            <textarea value={correctionReason} onChange={(event) => setCorrectionReason(event.target.value)} rows={3} minLength={5} maxLength={1000} className="mt-1 w-full rounded-md border border-line bg-canvas p-3 text-sm font-normal text-ink" placeholder="Describe the discrepancy you noticed…" />
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={requestBusy || correctionReason.trim().length < 5} onClick={() => void submitCorrectionRequest()} className="inline-flex min-h-[42px] items-center gap-2 rounded-md bg-navy px-4 text-sm font-semibold text-white disabled:opacity-50">
              <CheckCircle2 className="h-4 w-4" /> {requestBusy ? 'Sending…' : 'Send correction request'}
            </button>
            <button type="button" onClick={() => setCorrectionTarget(null)} className="min-h-[42px] rounded-md border border-line px-4 text-sm">Cancel</button>
          </div>
        </section>
      )}
      {requestNotice && <p role="status" className="rounded-md border border-line bg-surface p-3 text-sm text-ink-secondary">{requestNotice}</p>}

      <p className="text-xs leading-relaxed text-ink-muted">
        This screen does not provide grade-edit controls. To correct a subject grade, submit a correction request to the responsible subject teacher or an authorized administrator. Official final consolidation and release remain administrator-controlled.
      </p>
    </main>
  );
}
