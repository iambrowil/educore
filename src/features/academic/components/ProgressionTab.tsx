import { useMemo, useState, type FormEvent } from 'react';
import { recordStudentProgression } from '../academicService';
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

export function ProgressionTab({ schoolId, canManage, isLive, schoolYears, sections, gradeLevels, students, sectionEnrollments, onRefresh }: ProgressionTabProps) {
  const [sourceYearId, setSourceYearId] = useState('');
  const [targetYearId, setTargetYearId] = useState('');
  const [enrollmentId, setEnrollmentId] = useState('');
  const [decision, setDecision] = useState<Decision>('promoted');
  const [targetSectionId, setTargetSectionId] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const sourceYear = schoolYears.find((year) => year.id === sourceYearId);
  const targetYear = schoolYears.find((year) => year.id === targetYearId);
  const eligibleTargetYears = useMemo(() => schoolYears.filter((year) => !sourceYear || year.start_date > sourceYear.start_date), [schoolYears, sourceYear]);
  const sourceEnrollments = useMemo(() => sectionEnrollments.filter((enrollment) =>
    enrollment.school_year_id === sourceYearId && ['active', 'completed'].includes(enrollment.enrollment_status)
  ), [sectionEnrollments, sourceYearId]);
  const selectedEnrollment = sourceEnrollments.find((item) => item.id === enrollmentId);
  const selectedStudent = students.find((student) => student.id === selectedEnrollment?.student_id);
  const targetSections = useMemo(() => sections.filter((section) => section.school_year_id === targetYearId && section.status === 'active'), [sections, targetYearId]);
  const chosenSection = targetSections.find((section) => section.id === targetSectionId);
  const selectedGrade = chosenSection ? gradeLevels.find((grade) => grade.id === chosenSection.grade_level_id) : null;
  const sourceSection = selectedEnrollment ? sections.find((section) => section.id === selectedEnrollment.section_id) : null;
  const sourceGrade = sourceSection ? gradeLevels.find((grade) => grade.id === sourceSection.grade_level_id) : null;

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
      setNotice(`Decision recorded for ${selectedStudent?.last_name ?? 'student'}; prior-year placement was preserved and the new-year record was processed.`);
      setEnrollmentId(''); setTargetSectionId(''); setReason('');
      await onRefresh();
    } finally { setBusy(false); }
  };

  return <div className="space-y-6">
    <section className="rounded-xl border border-line bg-surface p-5 sm:p-6">
      <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">School operations · Year-end processing</p>
      <h2 className="mt-1 text-xl font-semibold text-ink">Promotion & retention</h2>
      <p className="mt-2 max-w-3xl text-sm text-ink-secondary">Record an authorized year-end decision for each learner. EduCore keeps the source-year enrollment as history and creates the next-year placement in one database transaction.</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="text-xs font-medium text-ink">Source school year
          <select value={sourceYearId} onChange={(event) => { setSourceYearId(event.target.value); setEnrollmentId(''); setTargetYearId(''); setTargetSectionId(''); }} disabled={!canManage || busy} className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm font-normal">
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
      {sourceYearId && <p className="mt-3 text-xs text-ink-muted">{sourceEnrollments.length} eligible historical enrollment record(s) in the selected source year.</p>}
    </section>

    <form onSubmit={submit} className="rounded-xl border border-line bg-surface p-5 sm:p-6">
      <h3 className="text-base font-semibold text-ink">Process learner decision</h3>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <label className="text-xs font-medium text-ink">Learner
          <select required value={enrollmentId} onChange={(event) => setEnrollmentId(event.target.value)} disabled={!sourceYearId || !canManage || busy} className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm font-normal">
            <option value="">Select learner from source year</option>
            {sourceEnrollments.map((item) => {
              const student = students.find((entry) => entry.id === item.student_id);
              const section = sections.find((entry) => entry.id === item.section_id);
              return <option key={item.id} value={item.id}>{student ? `${student.last_name}, ${student.first_name} · ${student.student_number}` : 'Unknown learner'} — {section?.name ?? 'Section'}</option>;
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
        {decision === 'retained' && chosenSection && selectedGrade?.id !== sourceGrade?.id && <p className="mt-2 text-blocked">Retention normally uses a section at the same grade level. Review this target grade before saving.</p>}
      </div>}
      {error && <p role="alert" className="mt-3 text-sm text-blocked">{error}</p>}
      {notice && <p role="status" className="mt-3 text-sm text-verified">{notice}</p>}
      {!canManage && <p className="mt-3 text-xs text-ink-muted">Recording decisions requires academics.manage permission.</p>}
      <button type="submit" disabled={!isLive || !canManage || busy || !sourceYearId || !targetYearId || !enrollmentId} className="mt-4 min-h-[44px] rounded-md bg-navy px-5 text-sm font-medium text-white disabled:opacity-50">{busy ? 'Recording decision…' : 'Record progression decision'}</button>
    </form>
    <p className="text-xs leading-relaxed text-ink-muted">Each learner can receive only one progression decision per source school year. Decisions are audited with the acting staff account. The database validates school-year sequence, permissions, source enrollment, and target placement. This module does not calculate promotion eligibility automatically; authorized school personnel make the final decision.</p>
  </div>;
}
