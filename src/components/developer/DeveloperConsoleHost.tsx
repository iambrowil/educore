import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  Check,
  Copy,
  FileText,
  KeyRound,
  Lock,
  Moon,
  Plus,
  Settings2,
  ShieldCheck,
  Sun,
  Trash2,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { MasterControlTab } from '../admin/MasterControlTab';
import { PasswordInput } from '../ui/PasswordInput';
import { useDeveloper } from '../../features/school/DeveloperContext';
import { useSchool } from '../../features/school/SchoolContext';
import type {
  SchoolRole,
  TeacherSubjectAssignment,
} from '../../features/school/schoolTypes';
import { useTheme } from '../../features/theme/ThemeContext';

const ALLOWED_LOGO_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const MAX_LOGO_BYTES = 1.5 * 1024 * 1024;

const ROLE_OPTIONS: Array<{ value: SchoolRole; label: string }> = [
  { value: 'admin', label: 'School Admin' },
  { value: 'principal', label: 'Principal' },
  { value: 'coordinator', label: 'Academic Coordinator' },
  { value: 'adviser', label: 'Class Adviser' },
  { value: 'teacher', label: 'Teacher' },
  { value: 'staff', label: 'Staff' },
  { value: 'student', label: 'Student' },
  { value: 'applicant', label: 'Applicant' },
];

/**
 * Hidden Original Owner / Developer Console.
 * Renders zero visible buttons anywhere in the application UI.
 * Opens strictly via Ctrl+Shift+Alt+D, 5 rapid clicks on the muted footer text, or /dev.
 */
export function DeveloperConsoleHost() {
  const {
    isOpen,
    isUnlocked,
    status,
    loadingStatus,
    closeDeveloper,
    setupInitialPasscode,
    unlockWithPasscode,
    lockDeveloper,
  } = useDeveloper();

  const {
    settings,
    brandDomain,
    users,
    currentUser,
    activeSchool,
    updateSettings,
    updateReportFormat,
    adminCreateUser,
    adminUpdateUserSubjects,
    adminUpdateUserRole,
    adminToggleUserActive,
  } = useSchool();
  const { theme, setTheme } = useTheme();

  // Passcode gate state
  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [submittingAuth, setSubmittingAuth] = useState(false);

  // Console tabs & forms
  const [tab, setTab] = useState<'overview' | 'school' | 'users' | 'report'>('overview');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedPortal, setCopiedPortal] = useState(false);

  const [newName, setNewName] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [newRole, setNewRole] = useState<SchoolRole>('teacher');
  const [newPassword, setNewPassword] = useState('');
  const [subjectDrafts, setSubjectDrafts] = useState<
    Record<string, { subjectName: string; gradeLevel: string; sectionName: string }>
  >({});

  useEffect(() => {
    if (!isOpen) {
      setPasscode('');
      setConfirmPasscode('');
      setAuthError(null);
      setFeedback(null);
      setErrorMsg(null);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    function onEsc(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        closeDeveloper();
      }
    }
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [isOpen, closeDeveloper]);

  if (!isOpen) return null;

  const isFirstRunSetup = !status.configured && !status.claimed;

  const handleAuthSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setAuthError(null);

    if (isFirstRunSetup) {
      if (passcode.trim().length < 8) {
        setAuthError('Choose a developer passcode of at least 8 characters.');
        return;
      }
      if (passcode !== confirmPasscode) {
        setAuthError('Passcodes do not match.');
        return;
      }
      setSubmittingAuth(true);
      const res = await setupInitialPasscode(passcode);
      setSubmittingAuth(false);
      if (!res.ok) {
        setAuthError(res.error ?? 'Could not initialize developer passcode.');
        return;
      }
      setPasscode('');
      setConfirmPasscode('');
      return;
    }

    setSubmittingAuth(true);
    const res = await unlockWithPasscode(passcode);
    setSubmittingAuth(false);
    if (!res.ok) {
      setAuthError(res.error ?? 'Incorrect developer passcode.');
      return;
    }
    setPasscode('');
  };

  // Locked state: sleek crimson/parchment Developer Passcode Gate
  if (!isUnlocked) {
    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center p-4 print:hidden"
        role="dialog"
        aria-modal="true"
        aria-label="Developer Verification"
      >
        <div
          className="fixed inset-0 bg-ink/45 backdrop-blur-[2px]"
          onClick={closeDeveloper}
          aria-hidden="true"
        />

        <div className="relative z-10 w-full max-w-md overflow-hidden rounded-xl border border-line bg-surface shadow-2xl">
          <div className="h-[3px] w-full bg-navy" aria-hidden="true" />
          <div className="flex items-center justify-between border-b border-line px-6 py-4">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-navy-soft text-navy">
                <KeyRound className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <h2 className="font-display text-base font-semibold text-ink">
                  Developer Access
                </h2>
                <p className="font-mono text-[11px] text-ink-muted">
                  Original owner verification
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={closeDeveloper}
              aria-label="Close developer dialog"
              className="inline-flex h-9 w-9 items-center justify-center rounded-md text-ink-muted hover:bg-surface-muted hover:text-ink"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <form onSubmit={handleAuthSubmit} className="space-y-4 px-6 py-5">
            {loadingStatus ? (
              <p className="text-xs text-ink-muted">Checking server verification status…</p>
            ) : isFirstRunSetup ? (
              <p className="text-xs leading-relaxed text-ink-secondary">
                No server passcode is configured yet. Create a one-time developer passcode for this
                running session, and set <span className="font-mono font-medium">DEVELOPER_PASSCODE</span>{' '}
                in your environment secrets before deploying publicly.
              </p>
            ) : (
              <p className="text-xs leading-relaxed text-ink-secondary">
                Enter the owner developer passcode to unlock cross-school inspection, edits, cleanup,
                and backups.
              </p>
            )}

            {authError && (
              <p
                role="alert"
                className="rounded-md border border-blocked/25 bg-blocked-soft px-3 py-2 text-xs font-medium text-blocked"
              >
                {authError}
              </p>
            )}

            <div>
              <label htmlFor="dev-passcode" className="block text-xs font-medium text-ink">
                {isFirstRunSetup ? 'Create developer passcode (8+ chars)' : 'Developer passcode'}
              </label>
              <div className="mt-1">
                <PasswordInput
                  id="dev-passcode"
                  required
                  autoFocus
                  autoComplete={isFirstRunSetup ? 'new-password' : 'current-password'}
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  placeholder="Enter passcode"
                  className="min-h-[42px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink focus:border-navy focus:outline-none"
                />
              </div>
            </div>

            {isFirstRunSetup && (
              <div>
                <label htmlFor="dev-passcode-confirm" className="block text-xs font-medium text-ink">
                  Confirm passcode
                </label>
                <div className="mt-1">
                  <PasswordInput
                    id="dev-passcode-confirm"
                    required
                    autoComplete="new-password"
                    value={confirmPasscode}
                    onChange={(e) => setConfirmPasscode(e.target.value)}
                    placeholder="Re-enter passcode"
                    className="min-h-[42px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink focus:border-navy focus:outline-none"
                  />
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={closeDeveloper}
                className="min-h-[40px] rounded-md border border-line-strong px-4 text-xs font-medium text-ink-secondary hover:bg-surface-muted"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submittingAuth || loadingStatus}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md bg-navy px-4 text-xs font-medium text-white hover:bg-navy-hover disabled:opacity-60"
              >
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                {submittingAuth
                  ? 'Verifying…'
                  : isFirstRunSetup
                    ? 'Set & Unlock'
                    : 'Unlock Console'}
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  // Unlocked Developer Console drawer
  const portalPath = `/s/${settings.schoolSlug}`;
  const fullPortalUrl =
    typeof window !== 'undefined' ? `${window.location.origin}${portalPath}` : portalPath;

  const handleCopyPortalUrl = async () => {
    try {
      await navigator.clipboard.writeText(fullPortalUrl);
      setCopiedPortal(true);
      setTimeout(() => setCopiedPortal(false), 2000);
    } catch {
      setFeedback(`Portal link: ${fullPortalUrl}`);
    }
  };

  const handleCreateUser = async (event: FormEvent) => {
    event.preventDefault();
    setFeedback(null);
    setErrorMsg(null);
    const res = await adminCreateUser({
      displayName: newName,
      username: newUsername,
      role: newRole,
      password: newPassword,
      subjectsHandled: [],
    });
    if (!res.ok) {
      setErrorMsg(res.error ?? 'Could not create user.');
      return;
    }
    setNewName('');
    setNewUsername('');
    setNewPassword('');
    setFeedback('Account created.');
  };

  const handleAddSubject = (userId: string, existing: TeacherSubjectAssignment[]) => {
    const draft = subjectDrafts[userId] ?? { subjectName: '', gradeLevel: '', sectionName: '' };
    if (!draft.subjectName.trim()) return;
    const next: TeacherSubjectAssignment[] = [
      ...existing,
      {
        id: crypto.randomUUID(),
        subjectName: draft.subjectName.trim(),
        gradeLevel: draft.gradeLevel.trim() || 'Grade 7',
        sectionName: draft.sectionName.trim() || 'Section A',
      },
    ];
    adminUpdateUserSubjects(userId, next);
    setSubjectDrafts((prev) => ({
      ...prev,
      [userId]: { subjectName: '', gradeLevel: '', sectionName: '' },
    }));
    setFeedback('Subject assigned.');
  };

  const handleRemoveSubject = (
    userId: string,
    existing: TeacherSubjectAssignment[],
    subjectId: string,
  ) => {
    adminUpdateUserSubjects(
      userId,
      existing.filter((s) => s.id !== subjectId),
    );
  };

  const handleLogoUpload = (event: ChangeEvent<HTMLInputElement>) => {
    setErrorMsg(null);
    setFeedback(null);
    const file = event.target.files?.[0];
    if (!file) return;
    if (!ALLOWED_LOGO_TYPES.includes(file.type)) {
      setErrorMsg('Please choose a PNG, JPEG, or WebP logo image.');
      return;
    }
    if (file.size > MAX_LOGO_BYTES) {
      setErrorMsg('Logo image must be 1.5 MB or smaller.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        updateReportFormat({ logoDataUrl: reader.result });
        setFeedback('School logo updated.');
      }
    };
    reader.readAsDataURL(file);
    event.target.value = '';
  };

  const handleReferenceTemplate = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    updateReportFormat({ attachedTemplateName: file.name });
    setFeedback(`Attached format reference: ${file.name}`);
    event.target.value = '';
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end print:hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Developer Console"
    >
      <div
        className="fixed inset-0 bg-ink/40 backdrop-blur-[1px]"
        onClick={closeDeveloper}
        aria-hidden="true"
      />

      <div className="relative z-10 flex h-full w-full max-w-[580px] flex-col border-l border-line bg-surface shadow-xl">
        {/* Header */}
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-line px-5">
          <div className="min-w-0">
            <p className="truncate font-mono text-[11px] font-medium text-navy">
              {brandDomain} · owner mode
            </p>
            <h2 className="font-display text-base font-semibold text-ink">
              Developer Console
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void lockDeveloper()}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md border border-line-strong bg-canvas px-2.5 text-xs font-medium text-ink-secondary hover:border-navy hover:text-navy"
            >
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              Lock
            </button>
            <button
              type="button"
              onClick={closeDeveloper}
              aria-label="Close Developer Console"
              className="inline-flex h-10 w-10 items-center justify-center rounded-md text-ink-secondary hover:bg-surface-muted hover:text-ink"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex shrink-0 overflow-x-auto border-b border-line px-5">
          {[
            { id: 'overview', label: 'All Data', icon: ShieldCheck },
            ...(activeSchool
              ? [
                  { id: 'school', label: 'School & Theme', icon: Settings2 },
                  { id: 'users', label: 'Users & Subjects', icon: Users },
                  { id: 'report', label: 'Report Format', icon: FileText },
                ]
              : []),
          ].map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setTab(t.id as 'overview' | 'school' | 'users' | 'report');
                  setFeedback(null);
                  setErrorMsg(null);
                }}
                className={`inline-flex min-h-[44px] shrink-0 items-center gap-1.5 border-b-2 px-3 text-xs font-medium transition-colors sm:text-sm ${
                  active
                    ? 'border-navy text-ink'
                    : 'border-transparent text-ink-muted hover:text-ink'
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Scrollable body */}
        <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5">
          {!status.configured && (
            <p className="rounded-md border border-gold/40 bg-surface-muted px-3 py-2 text-[11px] leading-relaxed text-ink-secondary">
              Session passcode is stored in server memory only. Add{' '}
              <span className="font-mono font-semibold">DEVELOPER_PASSCODE</span> in your hosting
              secrets before public deployment.
            </p>
          )}
          {errorMsg && (
            <p
              role="alert"
              className="rounded-md border border-blocked/25 bg-blocked-soft px-3 py-2 text-xs font-medium text-blocked"
            >
              {errorMsg}
            </p>
          )}
          {feedback && (
            <p
              role="status"
              className="rounded-md border border-verified/25 bg-verified-soft px-3 py-2 text-xs font-medium text-verified"
            >
              {feedback}
            </p>
          )}

          {tab === 'overview' && (
            <MasterControlTab
              onFeedback={(msg) => {
                setErrorMsg(null);
                setFeedback(msg);
              }}
              onError={(msg) => {
                setFeedback(null);
                setErrorMsg(msg || null);
              }}
            />
          )}

          {tab === 'school' && activeSchool && (
            <div className="space-y-5">
              <div className="rounded-lg border border-navy/20 bg-navy-soft/50 p-3.5">
                <p className="text-[11px] font-medium uppercase tracking-wider text-navy">
                  Active School Portal
                </p>
                <p className="mt-1 truncate font-mono text-sm font-semibold text-ink">
                  {brandDomain}
                </p>
                <p className="mt-1 truncate font-mono text-xs text-ink-muted">
                  {brandDomain}/student · /faculty · /applicants
                </p>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopyPortalUrl()}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md border border-line-strong bg-surface px-3 text-xs font-medium text-ink hover:bg-surface-muted"
                  >
                    {copiedPortal ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-verified" aria-hidden="true" />
                        Copied link
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        Copy portal link
                      </>
                    )}
                  </button>
                  {currentUser && (
                    <Link
                      to="/admin"
                      onClick={closeDeveloper}
                      className="inline-flex min-h-[34px] items-center rounded-md bg-navy px-3 text-xs font-medium text-white hover:bg-navy-hover"
                    >
                      Open /admin console
                    </Link>
                  )}
                </div>
              </div>

              <div>
                <label htmlFor="dev-adm-slug" className="block text-xs font-medium text-ink">
                  School handle (educore.school)
                </label>
                <div className="mt-1 flex min-h-[44px] items-center rounded-md border border-line-strong bg-surface px-3 focus-within:border-navy">
                  <span className="select-none font-mono text-xs text-ink-muted">educore.</span>
                  <input
                    id="dev-adm-slug"
                    type="text"
                    value={settings.schoolSlug}
                    onChange={(e) => updateSettings({ schoolSlug: e.target.value })}
                    className="w-full bg-transparent font-mono text-sm text-ink focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="dev-adm-name" className="block text-xs font-medium text-ink">
                  School display name
                </label>
                <input
                  id="dev-adm-name"
                  type="text"
                  value={settings.schoolName}
                  onChange={(e) => updateSettings({ schoolName: e.target.value })}
                  className="mt-1 block min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink focus:border-navy focus:outline-none"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="dev-adm-sy" className="block text-xs font-medium text-ink">
                    Active school year
                  </label>
                  <input
                    id="dev-adm-sy"
                    type="text"
                    value={settings.activeSchoolYear}
                    onChange={(e) => updateSettings({ activeSchoolYear: e.target.value })}
                    className="mt-1 block min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink focus:border-navy focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="dev-adm-period" className="block text-xs font-medium text-ink">
                    Active grading period
                  </label>
                  <input
                    id="dev-adm-period"
                    type="text"
                    value={settings.activePeriod}
                    onChange={(e) => updateSettings({ activePeriod: e.target.value })}
                    className="mt-1 block min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink focus:border-navy focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-3 border-t border-line pt-4">
                <p className="text-xs font-medium text-ink-muted">Appearance</p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setTheme('light')}
                    className={`inline-flex min-h-[42px] items-center justify-center gap-2 rounded-md border text-xs font-medium transition-colors ${
                      theme === 'light'
                        ? 'border-navy bg-navy text-white'
                        : 'border-line-strong bg-surface text-ink-secondary hover:bg-surface-muted'
                    }`}
                  >
                    <Sun className="h-4 w-4" aria-hidden="true" /> Light mode
                  </button>
                  <button
                    type="button"
                    onClick={() => setTheme('dark')}
                    className={`inline-flex min-h-[42px] items-center justify-center gap-2 rounded-md border text-xs font-medium transition-colors ${
                      theme === 'dark'
                        ? 'border-navy bg-navy text-white'
                        : 'border-line-strong bg-surface text-ink-secondary hover:bg-surface-muted'
                    }`}
                  >
                    <Moon className="h-4 w-4" aria-hidden="true" /> Dark mode
                  </button>
                </div>
              </div>
            </div>
          )}

          {tab === 'users' && activeSchool && (
            <div className="space-y-6">
              {!currentUser && (
                <p className="rounded-md border border-line bg-surface-muted/40 px-3 py-2 text-xs text-ink-secondary">
                  Sign into the school workspace to run school-scoped user creation, or use the{' '}
                  <strong>All Data</strong> tab above to edit or remove any existing account.
                </p>
              )}
              {currentUser && (
                <form
                  onSubmit={handleCreateUser}
                  className="space-y-3 rounded-lg border border-line bg-surface-muted/30 p-4"
                >
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-ink">
                    <UserPlus className="h-4 w-4 text-navy" aria-hidden="true" />
                    Add account in {brandDomain}
                  </p>
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <input
                      type="text"
                      required
                      placeholder="Full name"
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      className="min-h-[40px] rounded-md border border-line-strong bg-surface px-3 text-sm text-ink focus:border-navy focus:outline-none"
                    />
                    <input
                      type="text"
                      required
                      placeholder="Unique username"
                      value={newUsername}
                      onChange={(e) => setNewUsername(e.target.value)}
                      className="min-h-[40px] rounded-md border border-line-strong bg-surface px-3 font-mono text-sm text-ink focus:border-navy focus:outline-none"
                    />
                    <select
                      value={newRole}
                      onChange={(e) => setNewRole(e.target.value as SchoolRole)}
                      aria-label="Account role"
                      className="min-h-[40px] rounded-md border border-line-strong bg-surface px-3 text-sm text-ink focus:border-navy focus:outline-none"
                    >
                      {ROLE_OPTIONS.map((r) => (
                        <option key={r.value} value={r.value}>
                          {r.label}
                        </option>
                      ))}
                    </select>
                    <PasswordInput
                      required
                      minLength={6}
                      aria-label="Temporary password"
                      placeholder="Temp password (6+ chars)"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className="min-h-[40px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink focus:border-navy focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md bg-navy px-4 text-xs font-medium text-white hover:bg-navy-hover"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Create account
                  </button>
                </form>
              )}

              <div className="space-y-4">
                {users.map((u) => {
                  const draft = subjectDrafts[u.id] ?? {
                    subjectName: '',
                    gradeLevel: '',
                    sectionName: '',
                  };
                  const isSelf = u.id === currentUser?.id;
                  return (
                    <div
                      key={u.id}
                      className="space-y-3 rounded-lg border border-line bg-surface p-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-sm font-semibold text-ink">
                            {u.displayName}{' '}
                            {!u.isActive && (
                              <span className="font-mono text-[11px] font-normal text-blocked">
                                (inactive)
                              </span>
                            )}
                          </p>
                          <p className="font-mono text-xs text-ink-muted">@{u.username}</p>
                        </div>
                        {currentUser && (
                          <div className="flex items-center gap-2">
                            <select
                              value={u.role}
                              disabled={isSelf}
                              aria-label={`Role for ${u.displayName}`}
                              onChange={(e) =>
                                adminUpdateUserRole(u.id, e.target.value as SchoolRole)
                              }
                              className="min-h-[34px] rounded-md border border-line-strong bg-surface px-2 text-xs text-ink disabled:opacity-60"
                            >
                              {ROLE_OPTIONS.map((r) => (
                                <option key={r.value} value={r.value}>
                                  {r.label}
                                </option>
                              ))}
                            </select>
                            {!isSelf && (
                              <button
                                type="button"
                                onClick={() => adminToggleUserActive(u.id)}
                                className="min-h-[34px] rounded-md border border-line-strong px-2.5 text-xs font-medium text-ink-secondary hover:bg-surface-muted"
                              >
                                {u.isActive ? 'Disable' : 'Enable'}
                              </button>
                            )}
                          </div>
                        )}
                      </div>

                      {currentUser && u.role !== 'student' && u.role !== 'applicant' && (
                        <div className="border-t border-line pt-3">
                          <p className="text-[11px] font-medium text-ink-muted">
                            Subjects handled ({u.subjectsHandled.length})
                          </p>
                          {u.subjectsHandled.length > 0 && (
                            <ul className="mt-2 space-y-1.5">
                              {u.subjectsHandled.map((sub) => (
                                <li
                                  key={sub.id}
                                  className="flex items-center justify-between gap-2 rounded-md bg-surface-muted/70 px-3 py-1.5 text-xs"
                                >
                                  <span className="truncate text-ink">
                                    <strong>{sub.subjectName}</strong> · {sub.gradeLevel} —{' '}
                                    {sub.sectionName}
                                  </span>
                                  <button
                                    type="button"
                                    aria-label={`Remove ${sub.subjectName}`}
                                    onClick={() =>
                                      handleRemoveSubject(u.id, u.subjectsHandled, sub.id)
                                    }
                                    className="text-ink-muted hover:text-blocked"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                  </button>
                                </li>
                              ))}
                            </ul>
                          )}
                          <div className="mt-2.5 grid gap-2 sm:grid-cols-[1.2fr_0.8fr_0.8fr_auto]">
                            <input
                              type="text"
                              placeholder="Subject (e.g. Math)"
                              value={draft.subjectName}
                              onChange={(e) =>
                                setSubjectDrafts((prev) => ({
                                  ...prev,
                                  [u.id]: { ...draft, subjectName: e.target.value },
                                }))
                              }
                              className="min-h-[36px] rounded-md border border-line-strong bg-surface px-2.5 text-xs text-ink"
                            />
                            <input
                              type="text"
                              placeholder="Grade 7"
                              value={draft.gradeLevel}
                              onChange={(e) =>
                                setSubjectDrafts((prev) => ({
                                  ...prev,
                                  [u.id]: { ...draft, gradeLevel: e.target.value },
                                }))
                              }
                              className="min-h-[36px] rounded-md border border-line-strong bg-surface px-2.5 text-xs text-ink"
                            />
                            <input
                              type="text"
                              placeholder="Section"
                              value={draft.sectionName}
                              onChange={(e) =>
                                setSubjectDrafts((prev) => ({
                                  ...prev,
                                  [u.id]: { ...draft, sectionName: e.target.value },
                                }))
                              }
                              className="min-h-[36px] rounded-md border border-line-strong bg-surface px-2.5 text-xs text-ink"
                            />
                            <button
                              type="button"
                              onClick={() => handleAddSubject(u.id, u.subjectsHandled)}
                              className="inline-flex min-h-[36px] items-center justify-center rounded-md bg-navy px-3 text-xs font-medium text-white hover:bg-navy-hover"
                            >
                              Add
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'report' && activeSchool && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-4 rounded-lg border border-line bg-surface-muted/30 p-4">
                {settings.reportFormat.logoDataUrl ? (
                  <img
                    src={settings.reportFormat.logoDataUrl}
                    alt="School logo preview"
                    className="h-14 w-14 rounded-md border border-line object-cover"
                  />
                ) : (
                  <div className="flex h-14 w-14 items-center justify-center rounded-md border border-dashed border-line-strong text-xs text-ink-muted">
                    Logo
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-md border border-line-strong bg-surface px-3 text-xs font-medium text-ink hover:bg-surface-muted">
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    Upload logo
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleLogoUpload}
                      className="sr-only"
                    />
                  </label>
                  {settings.reportFormat.logoDataUrl && (
                    <button
                      type="button"
                      onClick={() => updateReportFormat({ logoDataUrl: null })}
                      className="min-h-[40px] rounded-md border border-line-strong px-3 text-xs text-ink-secondary hover:bg-surface-muted"
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-line px-3.5 py-2.5 text-xs">
                <div className="min-w-0">
                  <p className="font-medium text-ink">Attached school format reference</p>
                  <p className="truncate text-ink-muted">
                    {settings.reportFormat.attachedTemplateName ?? 'None attached yet'}
                  </p>
                </div>
                <label className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-md border border-line-strong bg-surface px-3 font-medium text-ink hover:bg-surface-muted">
                  Attach PDF/XLSX
                  <input
                    type="file"
                    accept=".pdf,.xlsx,.docx,.png,.jpg,.jpeg"
                    onChange={handleReferenceTemplate}
                    className="sr-only"
                  />
                </label>
              </div>

              <div className="grid gap-3">
                <input
                  type="text"
                  placeholder="Header line 1"
                  value={settings.reportFormat.headerLine1}
                  onChange={(e) => updateReportFormat({ headerLine1: e.target.value })}
                  className="min-h-[40px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink"
                />
                <input
                  type="text"
                  placeholder="Header line 2"
                  value={settings.reportFormat.headerLine2}
                  onChange={(e) => updateReportFormat({ headerLine2: e.target.value })}
                  className="min-h-[40px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink"
                />
                <div className="grid gap-3 sm:grid-cols-2">
                  <input
                    type="text"
                    placeholder="Division / District"
                    value={settings.reportFormat.divisionLine}
                    onChange={(e) => updateReportFormat({ divisionLine: e.target.value })}
                    className="min-h-[40px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink"
                  />
                  <input
                    type="text"
                    placeholder="School ID code"
                    value={settings.reportFormat.schoolIdCode}
                    onChange={(e) => updateReportFormat({ schoolIdCode: e.target.value })}
                    className="min-h-[40px] w-full rounded-md border border-line-strong bg-surface px-3 font-mono text-sm text-ink"
                  />
                </div>
                <input
                  type="text"
                  placeholder="Footer note"
                  value={settings.reportFormat.footerNote}
                  onChange={(e) => updateReportFormat({ footerNote: e.target.value })}
                  className="min-h-[40px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink"
                />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
