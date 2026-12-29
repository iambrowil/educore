import { useMemo, useState, type FormEvent } from 'react';
import {
  extractFieldErrors,
  studentSchema,
  subjectEnrollmentSchema,
} from '../academicSchemas';
import { createSectionEnrollment, createStudentEnrollment, createSubjectEnrollment, transferStudentSection } from '../academicService';
import { RosterImportPanel } from './RosterImportPanel';
import type {
  AcademicPeriodRecord,
  ClassOfferingRecord,
  EnrollmentType,
  GradeLevelRecord,
  SchoolYearRecord,
  LearningAreaRecord,
  SectionRecord,
  StudentRecord,
  SubjectEnrollmentRecord,
  SectionEnrollmentRecord,
} from '../academicTypes';

interface StudentsTabProps {
  schoolId: string | null;
  accessToken: string | null;
  canManage: boolean;
  canReadLrn: boolean;
  canManageLrn: boolean;
  isLive: boolean;
  students: StudentRecord[];
  offerings: ClassOfferingRecord[];
  sections: SectionRecord[];
  schoolYears: SchoolYearRecord[];
  gradeLevels: GradeLevelRecord[];
  academicPeriods: AcademicPeriodRecord[];
  learningAreas: LearningAreaRecord[];
  subjectEnrollments: SubjectEnrollmentRecord[];
  sectionEnrollments: SectionEnrollmentRecord[];
  onRefresh: () => Promise<void>;
}

export function StudentsTab({
  schoolId,
  accessToken,
  canManage,
  canReadLrn,
  canManageLrn,
  isLive,
  students,
  offerings,
  sections,
  schoolYears,
  gradeLevels,
  academicPeriods,
  learningAreas,
  subjectEnrollments,
  sectionEnrollments,
  onRefresh,
}: StudentsTabProps) {
  const [studentSearch, setStudentSearch] = useState('');
  const [studentPage, setStudentPage] = useState(1);
  const [studentStatus, setStudentStatus] = useState('all');
  const [studentNumber, setStudentNumber] = useState('');
  const [firstName, setFirstName] = useState('');
  const [middleName, setMiddleName] = useState('');
  const [lastName, setLastName] = useState('');
  const [suffix, setSuffix] = useState('');
  const [depedLrn, setDepedLrn] = useState('');
  const [stuErrors, setStuErrors] = useState<Record<string, string>>({});
  const [stuNotice, setStuNotice] = useState<string | null>(null);
  const [inviteStudentId, setInviteStudentId] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteBusy, setInviteBusy] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [inviteNotice, setInviteNotice] = useState<string | null>(null);

  const [sectionStudentId, setSectionStudentId] = useState('');
  const [sectionId, setSectionId] = useState('');
  const [sectionErrors, setSectionErrors] = useState<Record<string, string>>({});
  const [sectionNotice, setSectionNotice] = useState<string | null>(null);

  const [enrStudentId, setEnrStudentId] = useState('');
  const [enrOfferingId, setEnrOfferingId] = useState('');
  const [enrType, setEnrType] = useState<EnrollmentType>('regular');
  const [enrErrors, setEnrErrors] = useState<Record<string, string>>({});
  const [enrNotice, setEnrNotice] = useState<string | null>(null);

  const activeStuId = enrStudentId || students[0]?.id || '';
  const activeSectionStudentId = sectionStudentId || students[0]?.id || '';
  const activeSectionId = sectionId || sections.find((section) => section.status === 'active')?.id || '';
  const filteredStudents = useMemo(() => students.filter((student) => {
    const query = studentSearch.trim().toLowerCase();
    const fullName = `${student.last_name}, ${student.first_name} ${student.middle_name ?? ''} ${student.suffix ?? ''}`.toLowerCase();
    const matchesQuery = !query || fullName.includes(query) || student.student_number.toLowerCase().includes(query);
    return matchesQuery && (studentStatus === 'all' || student.status === studentStatus);
  }), [students, studentSearch, studentStatus]);
  const studentPageSize = 25;
  const studentPageCount = Math.max(1, Math.ceil(filteredStudents.length / studentPageSize));
  const safeStudentPage = Math.min(studentPage, studentPageCount);
  const visibleStudents = filteredStudents.slice((safeStudentPage - 1) * studentPageSize, safeStudentPage * studentPageSize);


  const activeOffId = enrOfferingId || offerings[0]?.id || '';

  const handleCreateStudent = async (event: FormEvent) => {
    event.preventDefault();
    setStuErrors({});
    setStuNotice(null);

    const parsed = studentSchema.safeParse({
      student_number: studentNumber,
      first_name: firstName,
      middle_name: middleName,
      last_name: lastName,
      suffix,
      deped_lrn: canManageLrn || !isLive ? depedLrn : '',
    });
    if (!parsed.success) {
      setStuErrors(extractFieldErrors(parsed.error));
      return;
    }

    if (!isLive || !schoolId) {
      setStuNotice(
        'Student input validated (internal student number kept separate from optional 12-digit LRN). Connect Supabase to save.',
      );
      return;
    }

    const res = await createStudentEnrollment(schoolId, parsed.data, null);
    if (!res.ok) {
      setStuErrors({ form: res.error ?? 'Could not save student.' });
      return;
    }

    setStudentNumber('');
    setFirstName('');
    setMiddleName('');
    setLastName('');
    setSuffix('');
    setDepedLrn('');
    setStuNotice('Student record saved securely. Add the learner to a homeroom section from the enrollment workspace when ready.');
    await onRefresh();
  };

  const handleInviteStudent = async (event: FormEvent) => {
    event.preventDefault();
    setInviteError(null);
    setInviteNotice(null);
    if (!schoolId || !accessToken || !canManage || !inviteStudentId || !inviteEmail.trim()) {
      setInviteError('Choose a learner, enter an email address, and confirm you have permission.');
      return;
    }
    setInviteBusy(true);
    try {
      const response = await fetch('/api/admin/students/invite', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
          'X-EduCore-School-Id': schoolId,
        },
        body: JSON.stringify({ studentId: inviteStudentId, email: inviteEmail }),
      });
      const payload = await response.json() as { error?: string; invitationSent?: boolean };
      if (!response.ok) {
        setInviteError(payload.error ?? 'Student invitation failed.');
        return;
      }
      setInviteEmail('');
      setInviteNotice(payload.invitationSent ? 'Student account linked and invitation email sent.' : 'Student account linked.');
      await onRefresh();
    } catch {
      setInviteError('Could not reach the invitation service. Check your connection and try again.');
    } finally {
      setInviteBusy(false);
    }
  };

  const handleAssignSection = async (event: FormEvent) => {
    event.preventDefault();
    setSectionErrors({});
    setSectionNotice(null);
    const selectedSection = sections.find((section) => section.id === activeSectionId);
    if (!schoolId || !isLive) {
      setSectionNotice('Connect Supabase to assign a student to a section.');
      return;
    }
    if (!activeSectionStudentId || !selectedSection) {
      setSectionErrors({ form: 'Choose both a student and a section.' });
      return;
    }
    const alreadyAssigned = sectionEnrollments.some((enrollment) =>
      enrollment.student_id === activeSectionStudentId
      && enrollment.school_year_id === selectedSection.school_year_id
      && enrollment.enrollment_status === 'active',
    );
    if (alreadyAssigned) {
      setSectionErrors({ form: 'This student already has an active section in this school year. A section-transfer workflow is required to move them safely.' });
      return;
    }
    const result = await createSectionEnrollment(
      schoolId,
      activeSectionStudentId,
      selectedSection.id,
    );
    if (!result.ok) {
      setSectionErrors({ form: result.error ?? 'Could not assign the student to this section.' });
      return;
    }
    setSectionNotice('Student assigned to section.');
    await onRefresh();
  };

  const handleTransferSection = async () => {
    setSectionErrors({});
    setSectionNotice(null);
    const selectedSection = sections.find((section) => section.id === activeSectionId);
    if (!schoolId || !isLive) { setSectionErrors({ form: 'Connect Supabase to transfer a student between sections.' }); return; }
    if (!activeSectionStudentId || !selectedSection) { setSectionErrors({ form: 'Choose both a student and a destination section.' }); return; }
    const currentEnrollment = sectionEnrollments.find((enrollment) => enrollment.student_id === activeSectionStudentId && enrollment.school_year_id === selectedSection.school_year_id && enrollment.enrollment_status === 'active');
    if (!currentEnrollment) { setSectionErrors({ form: 'This student has no active section in the destination school year. Use Assign Homeroom Section instead.' }); return; }
    if (currentEnrollment.section_id === selectedSection.id) { setSectionErrors({ form: 'Student is already in the selected section.' }); return; }
    const result = await transferStudentSection(schoolId, activeSectionStudentId, selectedSection.id);
    if (!result.ok) { setSectionErrors({ form: result.error ?? 'Could not transfer the student.' }); return; }
    setSectionNotice('Student transferred. Previous section enrollment was preserved in the academic history.');
    await onRefresh();
  };
  const handleEnrollSubject = async (event: FormEvent) => {
    event.preventDefault();
    setEnrErrors({});
    setEnrNotice(null);

    const parsed = subjectEnrollmentSchema.safeParse({
      student_id: activeStuId || '00000000-0000-4000-8000-000000000001',
      class_offering_id: activeOffId || '00000000-0000-4000-8000-000000000002',
      enrollment_type: enrType,
    });
    if (!parsed.success) {
      setEnrErrors(extractFieldErrors(parsed.error));
      return;
    }

    if (!isLive || !schoolId) {
      setEnrNotice('Subject enrollment validated. Connect Supabase to enroll regular or irregular/SHS learners.');
      return;
    }

    const res = await createSubjectEnrollment(schoolId, parsed.data);
    if (!res.ok) {
      setEnrErrors({ form: res.error ?? 'Could not enroll learner.' });
      return;
    }

    setEnrNotice('Subject enrollment recorded.');
    await onRefresh();
  };

  const describeOffering = (off: ClassOfferingRecord) => {
    const sec = sections.find((s) => s.id === off.section_id)?.name ?? 'Section';
    const sub = learningAreas.find((l) => l.id === off.learning_area_id)?.title ?? 'Subject';
    const per = academicPeriods.find((p) => p.id === off.academic_period_id)?.code ?? 'Period';
    return `${per} · ${sec} · ${sub}`;
  };

  return (
    <div className="space-y-8">
      <RosterImportPanel
        schoolId={schoolId}
        isLive={isLive}
        canManage={canManage}
        students={students}
        schoolYears={schoolYears}
        gradeLevels={gradeLevels}
        sections={sections}
        onRefresh={onRefresh}
      />
      {isLive && canManage && (
        <section className="rounded-lg border border-line bg-surface p-5">
          <h2 className="text-sm font-semibold text-ink">Invite a student to the portal</h2>
          <p className="mt-1 text-xs leading-relaxed text-ink-muted">
            Select an existing active learner record and send an invitation. EduCore links the account to that record; students do not receive staff membership or access to other learners.
          </p>
          <form onSubmit={handleInviteStudent} className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
            <label className="block text-xs font-medium text-ink">Learner record
              <select value={inviteStudentId || students.find((student) => student.status === 'active')?.id || ''} onChange={(event) => setInviteStudentId(event.target.value)} disabled={inviteBusy || students.filter((student) => student.status === 'active').length === 0} className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm font-normal text-ink">
                {students.filter((student) => student.status === 'active').map((student) => (
                  <option key={student.id} value={student.id}>{student.last_name}, {student.first_name} ({student.student_number})</option>
                ))}
              </select>
            </label>
            <label className="block text-xs font-medium text-ink">Student email
              <input type="email" required maxLength={254} value={inviteEmail} onChange={(event) => setInviteEmail(event.target.value)} disabled={inviteBusy} placeholder="student@example.com" className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm font-normal text-ink" />
            </label>
            <div className="flex items-end">
              <button type="submit" disabled={inviteBusy || !accessToken || students.filter((student) => student.status === 'active').length === 0} className="min-h-[44px] w-full rounded-md bg-navy px-4 text-sm font-medium text-white hover:bg-navy-hover disabled:opacity-60">{inviteBusy ? 'Sending…' : 'Send invitation'}</button>
            </div>
            {inviteError && <p role="alert" className="text-xs text-blocked sm:col-span-3">{inviteError}</p>}
            {inviteNotice && <p role="status" className="text-xs text-verified sm:col-span-3">{inviteNotice}</p>}
            {students.filter((student) => student.status === 'active').length === 0 && <p className="text-xs text-ink-muted sm:col-span-3">Create an active student record before sending an invitation.</p>}
          </form>
        </section>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Student Form */}
        <section className="rounded-lg border border-line bg-surface p-6">
          <h2 className="text-base font-semibold text-ink">Add Student Record</h2>
          <p className="mt-1 text-xs text-ink-muted">
            Internal school student number stays independent from the optional 12-digit DepEd LRN (stored in an isolated RLS table). Use synthetic data during testing.
          </p>

          <form onSubmit={handleCreateStudent} noValidate className="mt-4 space-y-3.5">
            <div className="grid gap-3.5 sm:grid-cols-2">
              <div>
                <label htmlFor="stu-no" className="block text-xs font-medium text-ink">
                  Internal student number
                </label>
                <input
                  id="stu-no"
                  type="text"
                  value={studentNumber}
                  onChange={(e) => setStudentNumber(e.target.value)}
                  placeholder="SYN-2026-0001"
                  disabled={isLive && !canManage}
                  className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink focus:border-navy focus:outline-none disabled:bg-surface-muted"
                />
                {stuErrors.student_number && (
                  <p className="mt-1 text-xs text-blocked">{stuErrors.student_number}</p>
                )}
              </div>

              {(canManageLrn || !isLive) && (
                <div>
                  <label htmlFor="stu-lrn" className="block text-xs font-medium text-ink">
                    Optional DepEd LRN (12 digits)
                  </label>
                  <input
                    id="stu-lrn"
                    type="text"
                    inputMode="numeric"
                    maxLength={12}
                    value={depedLrn}
                    onChange={(e) => setDepedLrn(e.target.value.replace(/\D/g, ''))}
                    placeholder="000000000001"
                    disabled={isLive && !canManageLrn}
                    className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 py-2 font-mono text-sm text-ink tabular-nums focus:border-navy focus:outline-none disabled:bg-surface-muted"
                  />
                  {stuErrors.deped_lrn && (
                    <p className="mt-1 text-xs text-blocked">{stuErrors.deped_lrn}</p>
                  )}
                </div>
              )}
            </div>

            <div className="grid gap-3.5 sm:grid-cols-2">
              <div>
                <label htmlFor="stu-first" className="block text-xs font-medium text-ink">First name</label>
                <input
                  id="stu-first"
                  type="text"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  placeholder="First name"
                  disabled={isLive && !canManage}
                  className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink focus:border-navy focus:outline-none disabled:bg-surface-muted"
                />
                {stuErrors.first_name && (
                  <p className="mt-1 text-xs text-blocked">{stuErrors.first_name}</p>
                )}
              </div>
              <div>
                <label htmlFor="stu-last" className="block text-xs font-medium text-ink">Last name</label>
                <input
                  id="stu-last"
                  type="text"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  placeholder="Last name"
                  disabled={isLive && !canManage}
                  className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink focus:border-navy focus:outline-none disabled:bg-surface-muted"
                />
                {stuErrors.last_name && (
                  <p className="mt-1 text-xs text-blocked">{stuErrors.last_name}</p>
                )}
              </div>
            </div>

            <div className="grid gap-3.5 sm:grid-cols-[1.4fr_0.6fr]">
              <div>
                <label htmlFor="stu-mid" className="block text-xs font-medium text-ink">Middle name (optional)</label>
                <input
                  id="stu-mid"
                  type="text"
                  value={middleName}
                  onChange={(e) => setMiddleName(e.target.value)}
                  disabled={isLive && !canManage}
                  className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink focus:border-navy focus:outline-none disabled:bg-surface-muted"
                />
              </div>
              <div>
                <label htmlFor="stu-suf" className="block text-xs font-medium text-ink">Suffix</label>
                <input
                  id="stu-suf"
                  type="text"
                  value={suffix}
                  onChange={(e) => setSuffix(e.target.value)}
                  placeholder="Jr."
                  disabled={isLive && !canManage}
                  className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink focus:border-navy focus:outline-none disabled:bg-surface-muted"
                />
              </div>
            </div>

            {stuErrors.form && <p role="alert" className="text-xs text-blocked">{stuErrors.form}</p>}
            {stuNotice && <p role="status" className="text-xs text-verified">{stuNotice}</p>}
            <button
              type="submit"
              disabled={isLive && !canManage}
              className="min-h-[44px] rounded-md bg-navy px-4 py-2 text-sm font-medium text-white hover:bg-navy-hover disabled:opacity-60"
            >
              {isLive ? 'Save student record' : 'Validate student input'}
            </button>
          </form>
        </section>

        {/* Subject-Level Enrollment */}
        <section className="rounded-lg border border-line bg-surface p-6">
          <h2 className="text-base font-semibold text-ink">Subject-Level Enrollment</h2>
          <p className="mt-1 text-xs text-ink-muted">
            Supports regular schedules plus irregular SHS learners and back subjects across sections.
          </p>

          <form onSubmit={handleEnrollSubject} noValidate className="mt-4 space-y-3.5">
            <div>
              <label htmlFor="enr-stu" className="block text-xs font-medium text-ink">Student</label>
              <select
                id="enr-stu"
                value={activeStuId}
                onChange={(e) => setEnrStudentId(e.target.value)}
                disabled={!isLive || !canManage || students.length === 0}
                className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink focus:border-navy focus:outline-none disabled:bg-surface-muted"
              >
                {students.length === 0 ? (
                  <option value="">No students yet</option>
                ) : (
                  students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.last_name}, {s.first_name} ({s.student_number})
                    </option>
                  ))
                )}
              </select>
            </div>

            <div>
              <label htmlFor="enr-off" className="block text-xs font-medium text-ink">Class offering</label>
              <select
                id="enr-off"
                value={activeOffId}
                onChange={(e) => setEnrOfferingId(e.target.value)}
                disabled={!isLive || !canManage || offerings.length === 0}
                className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink focus:border-navy focus:outline-none disabled:bg-surface-muted"
              >
                {offerings.length === 0 ? (
                  <option value="">No class offerings yet</option>
                ) : (
                  offerings.map((o) => (
                    <option key={o.id} value={o.id}>{describeOffering(o)}</option>
                  ))
                )}
              </select>
            </div>

            <div>
              <label htmlFor="enr-type" className="block text-xs font-medium text-ink">Enrollment type</label>
              <select
                id="enr-type"
                value={enrType}
                onChange={(e) => setEnrType(e.target.value as EnrollmentType)}
                disabled={isLive && !canManage}
                className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink focus:border-navy focus:outline-none disabled:bg-surface-muted"
              >
                <option value="regular">Regular</option>
                <option value="irregular">Irregular (cross-section / SHS)</option>
                <option value="back_subject">Back Subject</option>
                <option value="remedial">Remedial</option>
                <option value="audit">Audit</option>
              </select>
            </div>

            {enrErrors.form && <p role="alert" className="text-xs text-blocked">{enrErrors.form}</p>}
            {enrNotice && <p role="status" className="text-xs text-verified">{enrNotice}</p>}
            <button
              type="submit"
              disabled={isLive && !canManage}
              className="min-h-[44px] rounded-md bg-navy px-4 py-2 text-sm font-medium text-white hover:bg-navy-hover disabled:opacity-60"
            >
              {isLive ? 'Enroll student' : 'Validate enrollment'}
            </button>
          </form>
        </section>
        <section className="rounded-lg border border-line bg-surface p-6">
          <h2 className="text-base font-semibold text-ink">Assign Homeroom Section</h2>
          <p className="mt-1 text-xs text-ink-muted">Place each learner in one active homeroom section per school year. Subject-level enrollment remains separate for SHS and irregular learners.</p>
          <form onSubmit={handleAssignSection} noValidate className="mt-4 space-y-3.5">
            <div>
              <label htmlFor="section-student" className="block text-xs font-medium text-ink">Student</label>
              <select id="section-student" value={activeSectionStudentId} onChange={(event) => setSectionStudentId(event.target.value)} disabled={!isLive || !canManage || students.length === 0} className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink focus:border-navy focus:outline-none disabled:bg-surface-muted">
                {students.length === 0 ? <option value="">No students yet</option> : students.map((student) => <option key={student.id} value={student.id}>{student.last_name}, {student.first_name} ({student.student_number})</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="section-target" className="block text-xs font-medium text-ink">Homeroom section</label>
              <select id="section-target" value={activeSectionId} onChange={(event) => setSectionId(event.target.value)} disabled={!isLive || !canManage || sections.filter((section) => section.status === 'active').length === 0} className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink focus:border-navy focus:outline-none disabled:bg-surface-muted">
                {sections.filter((section) => section.status === 'active').length === 0 ? <option value="">No active sections yet</option> : sections.filter((section) => section.status === 'active').map((section) => <option key={section.id} value={section.id}>{section.name}</option>)}
              </select>
            </div>
            {sectionErrors.form && <p role="alert" className="text-xs text-blocked">{sectionErrors.form}</p>}
            {sectionNotice && <p role="status" className="text-xs text-verified">{sectionNotice}</p>}
            <div className="flex flex-wrap gap-2">
  <button type="submit" disabled={!isLive || !canManage || students.length === 0 || sections.length === 0} className="min-h-[44px] flex-1 rounded-md bg-navy px-4 py-2 text-sm font-medium text-white hover:bg-navy-hover disabled:opacity-60">Assign to section</button>
  <button type="button" onClick={handleTransferSection} disabled={!isLive || !canManage || students.length === 0 || sections.length === 0} className="min-h-[44px] flex-1 rounded-md border border-line-strong bg-surface px-4 py-2 text-sm font-medium text-ink hover:bg-surface-muted disabled:opacity-60">Transfer student</button>
</div>
          </form>
        </section>
      </div>

      {/* Student Roster */}
      <section className="overflow-hidden rounded-lg border border-line bg-surface">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line px-5 py-4">
          <h2 className="text-sm font-semibold text-ink">Student Roster ({students.length})</h2>
          <span className="text-xs text-ink-muted tabular-nums">
            {subjectEnrollments.length} subject enrollment(s) · {canReadLrn ? 'LRN access authorized' : 'LRN protected'}
          </span>
        </div>

        <div className="grid gap-3 border-b border-line p-4 sm:grid-cols-[minmax(0,1fr)_180px]">
          <label className="block">
            <span className="sr-only">Search students</span>
            <input value={studentSearch} onChange={(e) => { setStudentSearch(e.target.value); setStudentPage(1); }} placeholder="Search by name or student number…" className="min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink focus:border-navy focus:outline-none" />
          </label>
          <label className="block">
            <span className="sr-only">Filter by student status</span>
            <select value={studentStatus} onChange={(e) => { setStudentStatus(e.target.value); setStudentPage(1); }} className="min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink focus:border-navy focus:outline-none">
              <option value="all">All statuses</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
              <option value="transferred_out">Transferred out</option>
              <option value="graduated">Graduated</option>
              <option value="archived">Archived</option>
            </select>
          </label>
        </div>

        {students.length === 0 ? (
          <p className="px-5 py-6 text-sm text-ink-secondary">
            {isLive
              ? 'No student records added yet.'
              : 'Zero fake student records displayed. Connect Supabase to load authorized learner records.'}
          </p>
        ) : filteredStudents.length === 0 ? (
          <p className="px-5 py-6 text-sm text-ink-secondary">No students match these filters. Try another name, number, or status.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-line bg-surface-muted/60 text-xs font-medium text-ink-muted">
                  <th className="px-5 py-3">Student No.</th>
                  <th className="px-5 py-3">Full Name</th>
                  <th className="px-5 py-3">Homeroom Section</th>
                  {canReadLrn && <th className="px-5 py-3">DepEd LRN</th>}
                  <th className="px-5 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {visibleStudents.map((stu) => (
                  <tr key={stu.id}>
                    <td className="px-5 py-3 font-mono text-xs text-ink tabular-nums">
                      {stu.student_number}
                    </td>
                    <td className="px-5 py-3 font-medium text-ink">
                      {stu.last_name}, {stu.first_name}
                      {stu.middle_name ? ` ${stu.middle_name}` : ''}
                      {stu.suffix ? ` ${stu.suffix}` : ''}
                    </td>
                    <td className="px-5 py-3 text-xs text-ink-secondary">{sections.find((section) => section.id === sectionEnrollments.filter((enrollment) => enrollment.student_id === stu.id && enrollment.enrollment_status === 'active').sort((left, right) => right.effective_from.localeCompare(left.effective_from))[0]?.section_id)?.name ?? 'Not assigned'}</td>
                    {canReadLrn && (
                      <td className="px-5 py-3 font-mono text-xs text-ink-secondary tabular-nums">
                        {stu.deped_lrn || 'Not recorded'}
                      </td>
                    )}
                    <td className="px-5 py-3 text-xs text-ink-secondary capitalize">
                      {stu.status.replace('_', ' ')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {filteredStudents.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-3">
            <p className="text-xs text-ink-muted">Showing {(safeStudentPage - 1) * studentPageSize + 1}–{Math.min(safeStudentPage * studentPageSize, filteredStudents.length)} of {filteredStudents.length} matching students</p>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setStudentPage((page) => Math.max(1, page - 1))} disabled={safeStudentPage <= 1} className="min-h-[36px] rounded-md border border-line-strong px-3 text-xs font-medium text-ink disabled:opacity-40">Previous</button>
              <span className="text-xs tabular-nums text-ink-muted">Page {safeStudentPage} of {studentPageCount}</span>
              <button type="button" onClick={() => setStudentPage((page) => Math.min(studentPageCount, page + 1))} disabled={safeStudentPage >= studentPageCount} className="min-h-[36px] rounded-md border border-line-strong px-3 text-xs font-medium text-ink disabled:opacity-40">Next</button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
