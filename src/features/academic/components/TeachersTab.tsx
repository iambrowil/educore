import { useMemo, useState } from 'react';
import { useState, type FormEvent } from 'react';
import type {
  AcademicPeriodRecord,
  ClassOfferingRecord,
  LearningAreaRecord,
  SectionRecord,
  TeacherSummaryRecord,
} from '../academicTypes';

interface TeachersTabProps {
  schoolId: string | null;
  accessToken: string | null;
  canInviteTeachers: boolean;
  onRefresh: () => Promise<void>;
  teachers: TeacherSummaryRecord[];
  sections: SectionRecord[];
  offerings: ClassOfferingRecord[];
  learningAreas: LearningAreaRecord[];
  academicPeriods: AcademicPeriodRecord[];
}

export function TeachersTab({
  schoolId,
  accessToken,
  canInviteTeachers,
  onRefresh,
  teachers,
  sections,
  offerings,
  learningAreas,
  academicPeriods,
}: TeachersTabProps) {
  const [inviteName, setInviteName] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [employeeNumber, setEmployeeNumber] = useState('');
  const [positionTitle, setPositionTitle] = useState('Teacher');
  const [inviteBusy, setInviteBusy] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [inviteNotice, setInviteNotice] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('active');

  const rows = useMemo(() => teachers
    .filter((teacher) => status === 'all' || teacher.employment_status === status)
    .filter((teacher) => {
      const text = `${teacher.display_name ?? ''} ${teacher.email ?? ''} ${teacher.employee_number ?? ''} ${teacher.position_title}`.toLowerCase();
      return !query.trim() || text.includes(query.trim().toLowerCase());
    })
    .map((teacher) => ({
      ...teacher,
      assignments: offerings.filter((offering) => offering.primary_teacher_id === teacher.id),
    })), [teachers, offerings, query, status]);

  const handleInviteTeacher = async (event: FormEvent) => {
    event.preventDefault();
    setInviteError(null);
    setInviteNotice(null);
    if (!schoolId || !accessToken || !canInviteTeachers) {
      setInviteError('Your account does not have permission to invite teachers.');
      return;
    }
    setInviteBusy(true);
    try {
      const response = await fetch('/api/admin/teachers/invite', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
          'X-EduCore-School-Id': schoolId,
        },
        body: JSON.stringify({
          displayName: inviteName,
          email: inviteEmail,
          employeeNumber,
          positionTitle,
        }),
      });
      const payload = await response.json() as { error?: string; invitationSent?: boolean };
      if (!response.ok) {
        setInviteError(payload.error ?? 'Teacher invitation failed.');
        return;
      }
      setInviteName('');
      setInviteEmail('');
      setEmployeeNumber('');
      setPositionTitle('Teacher');
      setInviteNotice(payload.invitationSent ? 'Teacher account created and invitation email sent.' : 'Teacher account created.');
      await onRefresh();
    } catch {
      setInviteError('Could not reach the invitation service. Check your connection and try again.');
    } finally {
      setInviteBusy(false);
    }
  };

  const labelForOffering = (offering: ClassOfferingRecord) => {
    const section = sections.find((item) => item.id === offering.section_id);
    const subject = learningAreas.find((item) => item.id === offering.learning_area_id);
    const period = academicPeriods.find((item) => item.id === offering.academic_period_id);
    return [section?.name, subject?.title, period?.label].filter(Boolean).join(' · ');
  };

  return (
    <div className="space-y-5">
      {canInviteTeachers && (
        <section className="rounded-lg border border-line bg-surface p-5">
          <div>
            <h2 className="text-sm font-semibold text-ink">Add a teacher account</h2>
            <p className="mt-1 text-xs text-ink-muted">EduCore creates the staff account, links it to this school, assigns the Teacher role, and sends an invitation email. No password is stored or shared by the school.</p>
          </div>
          <form onSubmit={handleInviteTeacher} className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="block text-xs font-medium text-ink">Full name
              <input required minLength={2} maxLength={120} value={inviteName} onChange={(event) => setInviteName(event.target.value)} className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm font-normal text-ink focus:border-navy focus:outline-none" />
            </label>
            <label className="block text-xs font-medium text-ink">Email address
              <input required type="email" maxLength={254} value={inviteEmail} onChange={(event) => setInviteEmail(event.target.value)} className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm font-normal text-ink focus:border-navy focus:outline-none" />
            </label>
            <label className="block text-xs font-medium text-ink">Employee number (optional)
              <input maxLength={40} value={employeeNumber} onChange={(event) => setEmployeeNumber(event.target.value)} className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm font-normal text-ink focus:border-navy focus:outline-none" />
            </label>
            <label className="block text-xs font-medium text-ink">Position
              <input maxLength={120} value={positionTitle} onChange={(event) => setPositionTitle(event.target.value)} className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm font-normal text-ink focus:border-navy focus:outline-none" />
            </label>
            <div className="sm:col-span-2 flex flex-wrap items-center gap-3">
              <button type="submit" disabled={inviteBusy || !schoolId || !accessToken} className="min-h-[44px] rounded-md bg-navy px-4 py-2 text-sm font-medium text-white hover:bg-navy-hover disabled:opacity-60">{inviteBusy ? 'Sending invitation…' : 'Create teacher & send invite'}</button>
              {inviteError && <p role="alert" className="text-xs text-blocked">{inviteError}</p>}
              {inviteNotice && <p role="status" className="text-xs text-verified">{inviteNotice}</p>}
            </div>
          </form>
        </section>
      )}

      <section className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-lg border border-line bg-surface p-4">
          <p className="text-xs text-ink-muted">Teacher records</p>
          <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-ink">{teachers.length}</p>
        </div>
        <div className="rounded-lg border border-line bg-surface p-4">
          <p className="text-xs text-ink-muted">Assigned class offerings</p>
          <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-ink">{offerings.filter((offering) => offering.primary_teacher_id).length}</p>
        </div>
        <div className="rounded-lg border border-line bg-surface p-4">
          <p className="text-xs text-ink-muted">Unassigned offerings</p>
          <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-ink">{offerings.filter((offering) => !offering.primary_teacher_id).length}</p>
        </div>
      </section>

      <section className="overflow-hidden rounded-lg border border-line bg-surface">
        <div className="space-y-3 border-b border-line p-4">
          <div>
            <h2 className="text-sm font-semibold text-ink">Teacher directory & teaching load</h2>
            <p className="mt-1 text-xs text-ink-muted">Assignments are linked to the actual class offering, not just a subject label. This keeps the same subject in different sections independently assignable.</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_180px]">
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search teacher, email, or employee no…" className="min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink focus:border-navy focus:outline-none" />
            <select value={status} onChange={(event) => setStatus(event.target.value)} className="min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink focus:border-navy focus:outline-none">
              <option value="active">Active teachers</option>
              <option value="on_leave">On leave</option>
              <option value="separated">Separated</option>
              <option value="archived">Archived</option>
              <option value="all">All statuses</option>
            </select>
          </div>
        </div>

        {rows.length === 0 ? (
          <div className="px-5 py-8 text-center">
            <p className="text-sm font-medium text-ink">No teacher records match this view.</p>
            <p className="mt-1 text-xs text-ink-muted">Teacher accounts and profiles must be provisioned by an authorized school administrator before they appear here.</p>
          </div>
        ) : (
          <div className="divide-y divide-line">
            {rows.map((teacher) => (
              <article key={teacher.id} className="space-y-3 p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="truncate text-sm font-semibold text-ink">{teacher.display_name || teacher.employee_number || 'Teacher profile'}</h3>
                    <p className="mt-0.5 text-xs text-ink-muted">{teacher.position_title || 'Teaching staff'}{teacher.employee_number ? ` · ${teacher.employee_number}` : ''}{teacher.email ? ` · ${teacher.email}` : ''}</p>
                  </div>
                  <span className="rounded-full border border-line px-2.5 py-1 text-[11px] capitalize text-ink-secondary">{teacher.employment_status.replace('_', ' ')}</span>
                </div>
                {teacher.assignments.length ? (
                  <div className="flex flex-wrap gap-2">
                    {teacher.assignments.map((offering) => (
                      <span key={offering.id} className="rounded-md bg-surface-muted px-2.5 py-1.5 text-xs text-ink-secondary">{labelForOffering(offering)}</span>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-ink-muted">No class offerings assigned.</p>
                )}
              </article>
            ))}
          </div>
        )}
      </section>

      <aside className="rounded-lg border border-line bg-surface-muted/50 p-4 text-xs leading-relaxed text-ink-secondary">
        <strong className="text-ink">Account provisioning note:</strong> creating a teacher login is intentionally separate from assigning a teacher profile. It requires a trusted server-side invitation flow so the school never exposes Supabase service credentials in the browser. Once an account is invited and linked to a school membership, the teacher can be assigned to sections and subjects here.
      </aside>
    </div>
  );
}
