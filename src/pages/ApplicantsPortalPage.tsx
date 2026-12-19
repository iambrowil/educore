import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, FileText, LogOut, Moon, Sun, UserRound } from 'lucide-react';
import { PasswordInput } from '../components/ui/PasswordInput';
import { useSchool } from '../features/school/SchoolContext';
import type { ApplicationStatus } from '../features/school/schoolTypes';
import { useTheme } from '../features/theme/ThemeContext';

const STATUS_DISPLAY: Record<ApplicationStatus, { label: string; className: string }> = {
  draft: { label: 'Draft — Not Yet Submitted', className: 'text-ink-muted' },
  submitted: { label: 'Submitted — Pending Review', className: 'text-review' },
  under_review: { label: 'Under Admissions Review', className: 'text-navy' },
  accepted: { label: 'Accepted', className: 'text-verified' },
  waitlisted: { label: 'Waitlisted', className: 'text-review' },
};

export function ApplicantsPortalPage() {
  const {
    settings,
    brandDomain,
    currentUser,
    saveApplicantRecord,
    updateOwnProfile,
    signOutSchool,
  } = useSchool();
  const { theme, toggleTheme } = useTheme();

  const [tab, setTab] = useState<'application' | 'account'>('application');

  const existing = currentUser?.applicantRecord;
  const [gradeLevel, setGradeLevel] = useState(existing?.gradeLevelApplying ?? '');
  const [strandOrTrack, setStrandOrTrack] = useState(existing?.strandOrTrack ?? '');
  const [previousSchool, setPreviousSchool] = useState(existing?.previousSchool ?? '');
  const [contactNumber, setContactNumber] = useState(existing?.contactNumber ?? '');
  const [guardianName, setGuardianName] = useState(existing?.guardianName ?? '');
  const [notes, setNotes] = useState(existing?.notes ?? '');
  const [notice, setNotice] = useState<string | null>(null);

  // Account fields
  const [displayName, setDisplayName] = useState(currentUser?.displayName ?? '');
  const [username, setUsername] = useState(currentUser?.username ?? '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [accMsg, setAccMsg] = useState<string | null>(null);
  const [accErr, setAccErr] = useState<string | null>(null);

  useEffect(() => {
    if (currentUser?.applicantRecord) {
      setGradeLevel(currentUser.applicantRecord.gradeLevelApplying);
      setStrandOrTrack(currentUser.applicantRecord.strandOrTrack);
      setPreviousSchool(currentUser.applicantRecord.previousSchool);
      setContactNumber(currentUser.applicantRecord.contactNumber);
      setGuardianName(currentUser.applicantRecord.guardianName);
      setNotes(currentUser.applicantRecord.notes);
    }
    if (currentUser) {
      setDisplayName(currentUser.displayName);
      setUsername(currentUser.username);
    }
  }, [currentUser]);

  if (!currentUser) return null;

  const currentStatus: ApplicationStatus = currentUser.applicantRecord?.status ?? 'draft';
  const statusInfo = STATUS_DISPLAY[currentStatus];
  const isLocked = currentStatus === 'accepted';

  const handleSave = (nextStatus: ApplicationStatus) => {
    setNotice(null);
    const res = saveApplicantRecord({
      gradeLevelApplying: gradeLevel.trim(),
      strandOrTrack: strandOrTrack.trim(),
      previousSchool: previousSchool.trim(),
      contactNumber: contactNumber.trim(),
      guardianName: guardianName.trim(),
      notes: notes.trim(),
      status: nextStatus,
      submittedAt: currentUser.applicantRecord?.submittedAt,
    });
    if (res.ok) {
      setNotice(
        nextStatus === 'submitted'
          ? 'Application submitted to the school admissions office.'
          : 'Application draft saved.',
      );
    }
  };

  const handleAccountSave = async (event: FormEvent) => {
    event.preventDefault();
    setAccErr(null);
    setAccMsg(null);
    const res = await updateOwnProfile({
      displayName,
      username,
      currentPassword: newPassword ? currentPassword : undefined,
      newPassword: newPassword || undefined,
    });
    if (!res.ok) {
      setAccErr(res.error ?? 'Could not save account details.');
      return;
    }
    setCurrentPassword('');
    setNewPassword('');
    setAccMsg('Account updated.');
  };

  return (
    <div className="flex min-h-dvh w-full flex-col bg-canvas text-ink">
      <header className="sticky top-0 z-30 border-b border-line bg-surface">
        <div className="h-[3px] w-full bg-navy" aria-hidden="true" />
        <div className="mx-auto flex w-full max-w-[1000px] items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            {settings.reportFormat.logoDataUrl ? (
              <img
                src={settings.reportFormat.logoDataUrl}
                alt={settings.schoolName}
                className="h-10 w-10 shrink-0 rounded-full border border-gold/50 object-cover"
              />
            ) : (
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-gold/60 bg-navy font-display text-base font-bold text-white">
                {settings.schoolName.charAt(0).toUpperCase()}
              </span>
            )}
            <div className="min-w-0 leading-tight">
              <p className="truncate font-display text-sm font-semibold text-ink sm:text-base">
                {settings.schoolName}
              </p>
              <p className="truncate font-mono text-[11px] text-navy">
                {brandDomain}/applicants
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-line bg-canvas text-ink-secondary hover:text-ink"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={signOutSchool}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3 text-xs font-medium text-ink hover:bg-surface-muted"
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </div>
        <div className="h-px w-full bg-gold/45" aria-hidden="true" />
      </header>

      <main className="mx-auto w-full max-w-[820px] flex-1 space-y-6 px-4 py-8 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
          <div>
            <p className="font-mono text-xs text-ink-muted">
              Admissions · {settings.activeSchoolYear}
            </p>
            <h1 className="mt-1 font-display text-2xl font-semibold text-ink sm:text-3xl">
              Welcome, {currentUser.displayName}
            </h1>
          </div>
          <div className="text-left sm:text-right">
            <p className="text-[11px] uppercase tracking-wider text-ink-muted">Application Status</p>
            <p className={`mt-0.5 text-sm font-semibold ${statusInfo.className}`}>
              {statusInfo.label}
            </p>
          </div>
        </div>

        <div className="flex gap-2 border-b border-line" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'application'}
            onClick={() => setTab('application')}
            className={`inline-flex min-h-[44px] items-center gap-2 border-b-2 px-4 text-sm font-medium ${
              tab === 'application' ? 'border-navy text-ink' : 'border-transparent text-ink-muted'
            }`}
          >
            <FileText className="h-4 w-4" /> My Application
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'account'}
            onClick={() => setTab('account')}
            className={`inline-flex min-h-[44px] items-center gap-2 border-b-2 px-4 text-sm font-medium ${
              tab === 'account' ? 'border-navy text-ink' : 'border-transparent text-ink-muted'
            }`}
          >
            <UserRound className="h-4 w-4" /> Account
          </button>
        </div>

        {tab === 'application' ? (
          <section className="rounded-xl border border-line bg-surface p-6 sm:p-7">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="app-grade" className="block text-xs font-medium text-ink">
                  Grade level applying for
                </label>
                <input
                  id="app-grade"
                  type="text"
                  disabled={isLocked}
                  value={gradeLevel}
                  onChange={(e) => setGradeLevel(e.target.value)}
                  placeholder="e.g. Grade 7 or Grade 11"
                  className="mt-1 min-h-[44px] w-full rounded-lg border border-line-strong bg-surface px-3.5 text-sm text-ink disabled:opacity-60"
                />
              </div>
              <div>
                <label htmlFor="app-strand" className="block text-xs font-medium text-ink">
                  Strand / Track (if SHS)
                </label>
                <input
                  id="app-strand"
                  type="text"
                  disabled={isLocked}
                  value={strandOrTrack}
                  onChange={(e) => setStrandOrTrack(e.target.value)}
                  placeholder="STEM, ABM, HUMSS, TVL…"
                  className="mt-1 min-h-[44px] w-full rounded-lg border border-line-strong bg-surface px-3.5 text-sm text-ink disabled:opacity-60"
                />
              </div>
              <div>
                <label htmlFor="app-prev" className="block text-xs font-medium text-ink">
                  Previous school
                </label>
                <input
                  id="app-prev"
                  type="text"
                  disabled={isLocked}
                  value={previousSchool}
                  onChange={(e) => setPreviousSchool(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-lg border border-line-strong bg-surface px-3.5 text-sm text-ink disabled:opacity-60"
                />
              </div>
              <div>
                <label htmlFor="app-contact" className="block text-xs font-medium text-ink">
                  Contact number
                </label>
                <input
                  id="app-contact"
                  type="text"
                  disabled={isLocked}
                  value={contactNumber}
                  onChange={(e) => setContactNumber(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-lg border border-line-strong bg-surface px-3.5 text-sm text-ink disabled:opacity-60"
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="app-guard" className="block text-xs font-medium text-ink">
                  Parent / Guardian full name
                </label>
                <input
                  id="app-guard"
                  type="text"
                  disabled={isLocked}
                  value={guardianName}
                  onChange={(e) => setGuardianName(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-lg border border-line-strong bg-surface px-3.5 text-sm text-ink disabled:opacity-60"
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="app-notes" className="block text-xs font-medium text-ink">
                  Additional notes (optional)
                </label>
                <textarea
                  id="app-notes"
                  rows={3}
                  disabled={isLocked}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-line-strong bg-surface px-3.5 py-2.5 text-sm text-ink disabled:opacity-60"
                />
              </div>
            </div>

            {notice && (
              <p role="status" className="mt-4 inline-flex items-center gap-2 text-xs font-medium text-verified">
                <CheckCircle2 className="h-4 w-4" />
                {notice}
              </p>
            )}

            {!isLocked && (
              <div className="mt-6 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => handleSave('draft')}
                  className="min-h-[44px] rounded-lg border border-line-strong bg-surface px-4 text-sm font-medium text-ink hover:bg-surface-muted"
                >
                  Save Draft
                </button>
                <button
                  type="button"
                  onClick={() => handleSave('submitted')}
                  className="min-h-[44px] rounded-lg bg-navy px-5 text-sm font-semibold text-white hover:bg-navy-hover"
                >
                  Submit Application
                </button>
              </div>
            )}
          </section>
        ) : (
          <section className="max-w-lg rounded-xl border border-line bg-surface p-6">
            <form onSubmit={handleAccountSave} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-ink">Full name</label>
                <input
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-lg border border-line-strong bg-surface px-3.5 text-sm text-ink"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink">Username</label>
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-lg border border-line-strong bg-surface px-3.5 font-mono text-sm text-ink"
                />
              </div>
              <PasswordInput
                aria-label="Current password"
                placeholder="Current password (only if changing)"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="min-h-[42px] w-full rounded-lg border border-line-strong bg-surface px-3.5 text-sm text-ink"
              />
              <PasswordInput
                aria-label="New password"
                minLength={6}
                placeholder="New password (optional)"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="min-h-[42px] w-full rounded-lg border border-line-strong bg-surface px-3.5 text-sm text-ink"
              />
              {accErr && <p role="alert" className="text-xs font-medium text-blocked">{accErr}</p>}
              {accMsg && <p role="status" className="text-xs font-medium text-verified">{accMsg}</p>}
              <button
                type="submit"
                className="min-h-[44px] rounded-lg bg-navy px-5 text-sm font-semibold text-white hover:bg-navy-hover"
              >
                Save changes
              </button>
            </form>
          </section>
        )}
      </main>
    </div>
  );
}
