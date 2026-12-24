import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { fetchStudentProgressionDecisions, recordStudentProgression, type StudentProgressionDecisionSummary } from '../academicService';
import type { SchoolYearRecord, SectionRecord, SectionEnrollmentRecord, StudentRecord, GradeLevelRecord } from '../academicTypes';

interface ProgressionTabProps {
  schoolId: string | null;
  canManage: boolean;
  isLive: boolean;
  schoolYears: SchoolYearRecord[];
  sections: SectionRecord[];
  gradeLevels: GradeLevelRecord[];
  students: StudentRecord[];
  sectionEnrollments: SectionEnrollmentRecord[];
  onRefresh: () => Promise<void>;
}

type Decision = 'promoted' | 'retained' | 'graduated' | 'transferred_out';

const decisionLabel: Record<Decision, string> = {
  promoted: 'Promoted',
  retained: 'Retained',
  graduated: 'Graduated',
  transferred_out: 'Transferred out',
};

export function ProgressionTab({ schoolId, canManage, isLive, schoolYears, sections, gradeLevels, students, sectionEnrollments, onRefresh }: ProgressionTabProps) {
  const [sourceYearId, setSourceYearId] = useState('');
  const [targetYearId, setTargetYearId] = useState('');
  const [enrollmentId, setEnrollmentId] = useState('');
  const [decision, setDecision] = useState<Decision>('promoted');
  const [targetSectionId, setTargetSectionId] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const [decisions, setDecisions] = useState<StudentProgressionDecisionSummary[]>([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let cancelled = false;
    if (!schoolId || !isLive) { setDecisions([]); return; }
    setHistoryLoading(true);
    setHistoryError('');
    void fetchStudentProgressionDecisions(schoolId).then((result) => {
      if (cancelled) return;
      if (result.ok) setDecisions(result.data ?? []);
      else setHistoryError(result.error ?? 'Could not load progression history.');
      setHistoryLoading(false);
    });
    return () => { cancelled = true; };
  }, [schoolId, isLive]);

  const sourceYear = schoolYears.find((year) => year.id === sourceYearId);
  const targetYear = schoolYears.find((year) => year.id === targetYearId);
  const eligibleTargetYears = useMemo(() => schoolYears.filter((year) => !sourceYear || year.start_date > sourceYear.start_date), [schoolYears, sourceYear]);
  const processedEnrollmentIds = useMemo(() => new Set(decisions.filter((item) => item.source_school_year_id === sourceYearId).map((item) => item.source_section_enrollment_id)), [decisions, sourceYearId]);
  const sourceEnrollments = useMemo(() => sectionEnrollments.filter((enrollment) =>
    enrollment.school_year_id === sourceYearId
    && ['active', 'completed'].includes(enrollment.enrollment_status)
    && !processedEnrollmentIds.has(enrollment.id)
    && students.some((student) => student.id === enrollment.student_id && student.status === 'active')
  ), [sectionEnrollments, sourceYearId, processedEnrollmentIds, students]);
  const selectedEnrollment = sourceEnrollments.find((item) => item.id === enrollmentId);
  const selectedStudent = students.find((student) => student.id === selectedEnrollment?.student_id);
  const targetSections = useMemo(() => sections.filter((section) => section.school_year_id === targetYearId && section.status === 'active'), [sections, targetYearId]);
  const chosenSection = targetSections.find((section) => section.id === targetSectionId);
  const selectedGrade = chosenSection ? gradeLevels.find((grade) => grade.id === chosenSection.grade_level_id) : null;
  const sourceSection = selectedEnrollment ? sections.find((section) => section.id === selectedEnrollment.section_id) : null;
  const sourceGrade = sourceSection ? gradeLevels.find((grade) => grade.id === sourceSection.grade_level_id) : null;
  const targetSectionOccupancy = chosenSection ? sectionEnrollments.filter((item) => item.section_id === chosenSection.id && item.enrollment_status === 'active').length : 0;
  const gradeRuleError = chosenSection && sourceGrade && selectedGrade
    ? decision === 'promoted' && selectedGrade.sort_order <= sourceGrade.sort_order
      ? 'Promotion requires a target grade with a higher sort order than the source grade.'
      : decision === 'retained' && selectedGrade.sort_order !== sourceGrade.sort_order
        ? 'Retention requires a target section at the same grade level.'
        : ''
    : '';
  const capacityWarning = chosenSection?.capacity != null && targetSectionOccupancy >= chosenSection.capacity
    ? 'This section appears full. The database will make the final capacity check when you save.'
    : '';

  const sourceHistory = decisions.filter((item) => item.source_school_year_id === sourceYearId);
  const pendingCount = sourceEnrollments.length;
  const processedCount = sourceHistory.length;

  const submit = async (event: FormEvent) => {
    event.preventDefault(); setError(''); setNotice('');
    if (!schoolId || !sourceYear || !targetYear || !selectedEnrollment || !canManage || !isLive) {
      setError('Choose a source year, later target year, and learner with an authorized school account.');
      return;
    }
    if (['promoted', 'retained'].includes(decision) && !chosenSection) {
      setError('Choose an active section in the target school year.');
      return;
    }
    if (gradeRuleError) { setError(gradeRuleError); return; }
    if (capacityWarning) { setError(capacityWarning); return; }
    if (decision === 'retained' && !reason.trim()) {
      setError('Add a reason for retention. This will be part of the permanent decision record.');
      return;
    }
    setBusy(true);
    try {
      const result = await recordStudentProgression(schoolId, {
        studentId: selectedEnrollment.student_id,
        sourceEnrollmentId: selectedEnrollment.id,
        targetSchoolYearId: targetYear.id,
        decision,
        targetSectionId: chosenSection?.id ?? null,
        reason: reason.trim(),
      });
      if (!result.ok) { setError(result.error ?? 'Could not record progression decision.'); return; }
      setNotice(`Decision recorded for ${selectedStudent?.last_name ?? 'student'}; source-year history was preserved.`);
      setEnrollmentId(''); setTargetSectionId(''); setReason('');
      const refreshed = await fetchStudentProgressionDecisions(schoolId);
      if (refreshed.ok) setDecisions(refreshed.data ?? []);
      await onRefresh();
    } finally { setBusy(false); }
  };

  const formatDate = (value: string) => new Date(value).toLocaleDateString();

  return <div className="space-y-6">
    <section className="rounded-xl border border-line bg-surface p-5 sm:p-6">
      <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">School operations · Year-end processing</p>
      <h2 className="mt-1 text-xl font-semibold text-ink">Promotion & retention</h2>
      <p className="mt-2 max-w-3xl text-sm text-ink-secondary">Review unprocessed learners, record a decision, and place promoted or retained learners into a target-year section. Every decision is committed separately in a database transaction; source-year enrollment history is preserved.</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="text-xs font-medium text-ink">Source school year
          <select value={sourceYearId} onChange={(event) => { setSourceYearId(event.target.value); setEnrollmentId(''); setTargetYearId(''); setTargetSectionId(''); setNotice(''); }} disabled={!canManage || busy} className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm font-normal">
            <option value="">Choose completed school year</option>
            {schoolYears.map((year) => <option key={year.id} value={year.id}>{year.label}</option>)}
          </select>
        </label>
        <label className="text-xs font-medium text-ink">Next school year
          <select value={targetYearId} onChange={(event) => { setTargetYearId(event.target.value); setTargetSectionId(''); }} disabled={!sourceYear || !canManage || busy} className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm font-normal">
            <option value="">Choose a later school year</option>
            {eligibleTargetYears.map((year) => <option key={year.id} value={year.id}>{year.label}</option>)}
          </select>
        </label>
      </div>
      {sourceYearId && <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="rounded-lg bg-surface-muted p-3"><p className="text-xs text-ink-muted">Pending review</p><p className="mt-1 text-2xl font-semibold tabular-nums text-ink">{pendingCount}</p></div>
        <div className="rounded-lg bg-surface-muted p-3"><p className="text-xs text-ink-muted">Already processed</p><p className="mt-1 text-2xl font-semibold tabular-nums text-ink">{processedCount}</p></div>
        <div className="col-span-2 rounded-lg bg-surface-muted p-3 sm:col-span-1"><p className="text-xs text-ink-muted">Source-year records</p><p className="mt-1 text-2xl font-semibold tabular-nums text-ink">{pendingCount + processedCount}</p></div>
      </div>}
      {historyLoading && <p className="mt-3 text-xs text-ink-muted">Loading decision history…</p>}
      {historyError && <p role="alert" className="mt-3 text-xs text-blocked">{historyError}</p>}
      {sourceYearId && pendingCount === 0 && !historyLoading && <p className="mt-3 text-sm text-ink-secondary">No unprocessed active learners were found for this source year. Check the year selection or review the decision history below.</p>}
    </section>

    <form onSubmit={submit} className="rounded-xl border border-line bg-surface p-5 sm:p-6">
      <h3 className="text-base font-semibold text-ink">Process learner decision</h3>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <label className="text-xs font-medium text-ink">Learner · {pendingCount} pending
          <select required value={enrollmentId} onChange={(event) => setEnrollmentId(event.target.value)} disabled={!sourceYearId || !canManage || busy} className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm font-normal">
            <option value="">Select learner from source year</option>
            {sourceEnrollments.map((item) => {
              const student = students.find((entry) => entry.id === item.student_id);
              const section = sections.find((entry) => entry.id === item.section_id);
              return <option key={item.id} value={item.id}>{student ? `${student.last_name}, ${student.first_name} · ${student.student_number}` : 'Unknown learner'} — ${section?.name ?? 'Section'}</option>;
            })}
          </select>
        </label>
        <label className="text-xs font-medium text-ink">Decision
          <select value={decision} onChange={(event) => { setDecision(event.target.value as Decision); setTargetSectionId(''); }} disabled={!canManage || busy} className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm font-normal">
            <option value="promoted">Promoted</option>
            <option value="retained">Retained</option>
            <option value="graduated">Graduated</option>
            <option value="transferred_out">Transferred out</option>
          </select>
        </label>
        {['promoted', 'retained'].includes(decision) && <label className="text-xs font-medium text-ink sm:col-span-2">Target section · {targetYear?.label ?? 'choose target year'}
          <select required value={targetSectionId} onChange={(event) => setTargetSectionId(event.target.value)} disabled={!targetYearId || !canManage || busy} className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm font-normal">
            <option value="">Choose section in target year</option>
            {targetSections.map((section) => <option key={section.id} value={section.id}>{gradeLevels.find((grade) => grade.id === section.grade_level_id)?.label ?? 'Grade'} · {section.name}</option>)}
          </select>
        </label>}
        <label className="text-xs font-medium text-ink sm:col-span-2">Decision reason / remarks {decision === 'retained' ? '(required)' : '(optional)'}
          <textarea value={reason} onChange={(event) => setReason(event.target.value)} maxLength={1000} rows={3} disabled={!canManage || busy} placeholder={decision === 'retained' ? 'Document the approved basis for retention…' : 'Add supporting notes or reference…'} className="mt-1 w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm font-normal" />
        </label>
      </div>
      {selectedEnrollment && <div className="mt-4 rounded-lg bg-surface-muted p-3 text-xs text-ink-secondary">
        Current placement: <strong>{sourceGrade?.label ?? 'Grade not set'} · {sourceSection?.name ?? 'Section'}</strong>
        {chosenSection && <> → New placement: <strong>{selectedGrade?.label} · {chosenSection.name}</strong></>}
        {chosenSection && <p className="mt-2">Destination occupancy: {targetSectionOccupancy}{chosenSection.capacity == null ? ' · no capacity limit configured' : ` / ${chosenSection.capacity}`}</p>}
        {gradeRuleError && <p className="mt-2 text-blocked">{gradeRuleError}</p>}
        {capacityWarning && <p className="mt-2 text-blocked">{capacityWarning}</p>}
      </div>}
      {error && <p role="alert" className="mt-3 text-sm text-blocked">{error}</p>}
      {notice && <p role="status" className="mt-3 text-sm text-verified">{notice}</p>}
      {!canManage && <p className="mt-3 text-xs text-ink-muted">Recording decisions requires academics.manage permission.</p>}
      <button type="submit" disabled={!isLive || !canManage || busy || !sourceYearId || !targetYearId || !enrollmentId || Boolean(gradeRuleError) || Boolean(capacityWarning)} className="mt-4 min-h-[44px] rounded-md bg-navy px-5 text-sm font-medium text-white disabled:opacity-50">{busy ? 'Recording decision…' : 'Record progression decision'}</button>
    </form>

    <section className="overflow-hidden rounded-xl border border-line bg-surface">
      <div className="border-b border-line px-5 py-4"><h3 className="text-base font-semibold text-ink">Decision history</h3><p className="mt-1 text-xs text-ink-muted">Previously recorded decisions are excluded from the pending queue and cannot be submitted twice.</p></div>
      {decisions.length === 0 ? <p className="px-5 py-6 text-sm text-ink-secondary">No progression decisions recorded yet.</p> : <div className="overflow-x-auto">
        <table className="w-full min-w-[680px] text-left text-sm">
          <thead><tr className="border-b border-line bg-surface-muted/60 text-xs text-ink-muted"><th className="px-5 py-3">Learner</th><th className="px-5 py-3">Source → Target year</th><th className="px-5 py-3">Decision</th><th className="px-5 py-3">Recorded</th></tr></thead>
          <tbody className="divide-y divide-line">{decisions.map((item) => {
            const student = students.find((entry) => entry.id === item.student_id);
            const fromYear = schoolYears.find((entry) => entry.id === item.source_school_year_id);
            const toYear = schoolYears.find((entry) => entry.id === item.target_school_year_id);
            return <tr key={item.id}><td className="px-5 py-3"><p className="font-medium text-ink">{student ? `${student.last_name}, ${student.first_name}` : 'Learner record'}</p><p className="text-xs text-ink-muted">{student?.student_number ?? item.student_id}</p></td><td className="px-5 py-3 text-xs text-ink-secondary">{fromYear?.label ?? 'Source year'} → {toYear?.label ?? 'Target year'}</td><td className="px-5 py-3 text-xs font-medium text-ink">{decisionLabel[item.decision]}</td><td className="px-5 py-3 text-xs text-ink-secondary">{formatDate(item.decided_at)}</td></tr>;
          })}</tbody>
        </table>
      </div>}
    </section>
    <p className="text-xs leading-relaxed text-ink-muted">This is a decision-review workflow, not an automatic promotion engine. EduCore enforces higher-grade placement for promotion, same-grade placement for retention, target-year capacity, school-year sequence, and one decision per learner per source year in the database. Decisions are processed individually; bulk approval is intentionally not offered until a separately tested all-or-nothing batch operation exists.</p>
  </div>;
}
