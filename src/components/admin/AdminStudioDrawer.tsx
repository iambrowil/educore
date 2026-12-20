import { useState, type ChangeEvent, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  Check,
  Copy,
  FileText,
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
import { MasterControlTab } from './MasterControlTab';
import { PasswordInput } from '../ui/PasswordInput';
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

export function AdminStudioDrawer() {
  const {
    settings,
    brandDomain,
    users,
    currentUser,
    isAdmin,
    updateSettings,
    updateReportFormat,
    adminCreateUser,
    adminUpdateUserSubjects,
    adminUpdateUserRole,
    adminToggleUserActive,
  } = useSchool();
  const { theme, setTheme } = useTheme();

  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'master' | 'school' | 'users' | 'report'>('master');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedPortal, setCopiedPortal] = useState(false);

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

  // Create user form
  const [newName, setNewName] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [newRole, setNewRole] = useState<SchoolRole>('teacher');
  const [newPassword, setNewPassword] = useState('');

  // Add subject state per userId
  const [subjectDrafts, setSubjectDrafts] = useState<
    Record<string, { subjectName: string; gradeLevel: string; sectionName: string }>
  >({});

  // Strictly role-gated: non-admins never render or access the Admin Studio button.
  if (!isAdmin) return null;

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
    setFeedback('Account created. The user can update their username and password after login.');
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
        setFeedback('School logo updated for header, login screen, and PDF reports.');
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
    <>
      {/* Lower-right Master Admin Studio trigger (strictly visible to signed-in admins) */}
      <button
        type="button"
        onClick={() => {
          setFeedback(null);
          setErrorMsg(null);
          setOpen(true);
        }}
        aria-label="Open Master Admin Studio"
        title="Master Admin Studio"
        className="fixed bottom-5 right-5 z-40 inline-flex h-12 items-center gap-2 rounded-full border border-navy/40 bg-surface px-4 text-xs font-semibold text-navy shadow-md backdrop-blur-sm transition-all duration-150 hover:border-navy hover:bg-navy hover:text-white focus-visible:opacity-100 print:hidden"
      >
        <ShieldCheck className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
        <span className="hidden sm:inline">Master Admin</span>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex justify-end print:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Master Admin Studio"
        >
          <div
            className="fixed inset-0 bg-ink/35 backdrop-blur-[1px]"
            onClick={() => setOpen(false)}
            aria-hidden="true"
          />

          <div className="relative z-10 flex h-full w-full max-w-[580px] flex-col border-l border-line bg-surface shadow-xl">
            {/* Header */}
            <div className="flex h-16 shrink-0 items-center justify-between border-b border-line px-5">
              <div>
                <p className="font-mono text-[11px] font-medium text-navy">{brandDomain}</p>
                <h2 className="font-display text-base font-semibold text-ink">
                  Master Admin Studio
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close Master Admin Studio"
                className="inline-flex h-10 w-10 items-center justify-center rounded-md text-ink-secondary hover:bg-surface-muted hover:text-ink"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            {/* Tabs */}
            <div className="flex shrink-0 overflow-x-auto border-b border-line px-5">
              {[
                { id: 'master', label: 'Master Control', icon: ShieldCheck },
                { id: 'school', label: 'School & Theme', icon: Settings2 },
                { id: 'users', label: 'Users & Subjects', icon: Users },
                { id: 'report', label: 'Report Format', icon: FileText },
              ].map((t) => {
                const Icon = t.icon;
                const active = tab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setTab(t.id as 'master' | 'school' | 'users' | 'report');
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

              {tab === 'master' && (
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

              {tab === 'school' && (
                <div className="space-y-5">
                  <div className="rounded-lg border border-navy/20 bg-navy-soft/50 p-3.5">
                    <p className="text-[11px] font-medium uppercase tracking-wider text-navy">
                      Dedicated School Portal Page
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
                        onClick={() => {
                          void handleCopyPortalUrl();
                        }}
                        className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md border border-line-strong bg-surface px-3 text-xs font-medium text-ink transition-colors hover:bg-surface-muted"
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
                      <Link
                        to="/admin"
                        onClick={() => setOpen(false)}
                        className="inline-flex min-h-[34px] items-center rounded-md bg-navy px-3 text-xs font-medium text-white transition-colors hover:bg-navy-hover"
                      >
                        Open /admin console
                      </Link>
                    </div>
                  </div>

                  <div>
                    <label htmlFor="adm-slug" className="block text-xs font-medium text-ink">
                      School handle (educore.school)
                    </label>
                    <div className="mt-1 flex min-h-[44px] items-center rounded-md border border-line-strong bg-surface px-3 focus-within:border-navy">
                      <span className="select-none font-mono text-xs text-ink-muted">
                        educore.
                      </span>
                      <input
                        id="adm-slug"
                        type="text"
                        value={settings.schoolSlug}
                        onChange={(e) => updateSettings({ schoolSlug: e.target.value })}
                        className="w-full bg-transparent font-mono text-sm text-ink focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="adm-name" className="block text-xs font-medium text-ink">
                      School display name
                    </label>
                    <input
                      id="adm-name"
                      type="text"
                      value={settings.schoolName}
                      onChange={(e) => updateSettings({ schoolName: e.target.value })}
                      className="mt-1 block min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink focus:border-navy focus:outline-none"
                    />
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label htmlFor="adm-sy" className="block text-xs font-medium text-ink">
                        Active school year
                      </label>
                      <input
                        id="adm-sy"
                        type="text"
                        value={settings.activeSchoolYear}
                        onChange={(e) => updateSettings({ activeSchoolYear: e.target.value })}
                        className="mt-1 block min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink focus:border-navy focus:outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="adm-period" className="block text-xs font-medium text-ink">
                        Active grading period
                      </label>
                      <input
                        id="adm-period"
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

                  <div className="space-y-2.5 border-t border-line pt-4">
                    <p className="text-xs font-medium text-ink-muted">Visible Modules</p>
                    <label className="flex min-h-[40px] cursor-pointer items-center justify-between rounded-md border border-line px-3 text-sm text-ink">
                      <span>Enable School Chat</span>
                      <input
                        type="checkbox"
                        checked={settings.enableChat}
                        onChange={(e) => updateSettings({ enableChat: e.target.checked })}
                        className="h-4 w-4 accent-navy"
                      />
                    </label>
                    <label className="flex min-h-[40px] cursor-pointer items-center justify-between rounded-md border border-line px-3 text-sm text-ink">
                      <span>Show Excel Templates in sidebar</span>
                      <input
                        type="checkbox"
                        checked={settings.enableTemplates}
                        onChange={(e) => updateSettings({ enableTemplates: e.target.checked })}
                        className="h-4 w-4 accent-navy"
                      />
                    </label>
                  </div>

                  <div className="space-y-2 border-t border-line pt-4">
                    <p className="text-xs font-medium text-ink-muted">Advanced School Setup</p>
                    <div className="flex flex-wrap gap-2">
                      <Link
                        to="/academic"
                        onClick={() => setOpen(false)}
                        className="rounded-md border border-line-strong px-3 py-2 text-xs font-medium text-ink hover:bg-surface-muted"
                      >
                        Academic Structure
                      </Link>
                      <Link
                        to="/policies"
                        onClick={() => setOpen(false)}
                        className="rounded-md border border-line-strong px-3 py-2 text-xs font-medium text-ink hover:bg-surface-muted"
                      >
                        Policies &amp; Approvals
                      </Link>
                      <Link
                        to="/readiness"
                        onClick={() => setOpen(false)}
                        className="rounded-md border border-line-strong px-3 py-2 text-xs font-medium text-ink hover:bg-surface-muted"
                      >
                        Launch Readiness
                      </Link>
                    </div>
                  </div>
                </div>
              )}

              {tab === 'users' && (
                <div className="space-y-6">
                  {/* Add User */}
                  <form
                    onSubmit={handleCreateUser}
                    className="space-y-3 rounded-lg border border-line bg-surface-muted/30 p-4"
                  >
                    <p className="flex items-center gap-1.5 text-xs font-semibold text-ink">
                      <UserPlus className="h-4 w-4 text-navy" aria-hidden="true" />
                      Add teacher or staff account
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

                  {/* User list & subject assignments */}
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
                          </div>

                          {/* Subjects handled */}
                          {u.role !== 'student' && u.role !== 'applicant' && (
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

              {tab === 'report' && (
                <div className="space-y-4">
                  <p className="text-xs leading-relaxed text-ink-secondary">
                    Customize the official header, logo, signatories, and footer used whenever
                    teachers download the <strong>Initial Grading Report (PDF)</strong>, grading
                    sheets, summaries, or consolidated Excel/PDF reports.
                  </p>

                  {/* Logo upload */}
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

                  {/* Direct link to full ECR Templates manager */}
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-navy/30 bg-navy-soft/55 px-3.5 py-3 text-xs">
                    <div className="min-w-0">
                      <p className="font-semibold text-navy">
                        DepEd E-Class Record (.xlsx) per Subject &amp; Level
                      </p>
                      <p className="mt-0.5 text-ink-secondary">
                        Upload ECR Excel sheets, adjust WW / PT / Exam weights, and publish to Faculty &amp; Students.
                      </p>
                    </div>
                    <Link
                      to="/admin?tab=ecr"
                      onClick={() => setOpen(false)}
                      className="inline-flex min-h-[36px] shrink-0 items-center rounded-md bg-navy px-3 font-medium text-white hover:bg-navy-hover"
                    >
                      Attach ECR Excel
                    </Link>
                  </div>

                  {/* Attach reference template filename */}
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
                    <div>
                      <label htmlFor="rf-h1" className="block text-xs font-medium text-ink">
                        Header line 1
                      </label>
                      <input
                        id="rf-h1"
                        type="text"
                        value={settings.reportFormat.headerLine1}
                        onChange={(e) => updateReportFormat({ headerLine1: e.target.value })}
                        className="mt-1 min-h-[40px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink"
                      />
                    </div>
                    <div>
                      <label htmlFor="rf-h2" className="block text-xs font-medium text-ink">
                        Header line 2
                      </label>
                      <input
                        id="rf-h2"
                        type="text"
                        value={settings.reportFormat.headerLine2}
                        onChange={(e) => updateReportFormat({ headerLine2: e.target.value })}
                        className="mt-1 min-h-[40px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink"
                      />
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label htmlFor="rf-div" className="block text-xs font-medium text-ink">
                          Division / District
                        </label>
                        <input
                          id="rf-div"
                          type="text"
                          value={settings.reportFormat.divisionLine}
                          onChange={(e) => updateReportFormat({ divisionLine: e.target.value })}
                          className="mt-1 min-h-[40px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink"
                        />
                      </div>
                      <div>
                        <label htmlFor="rf-id" className="block text-xs font-medium text-ink">
                          School ID code
                        </label>
                        <input
                          id="rf-id"
                          type="text"
                          value={settings.reportFormat.schoolIdCode}
                          onChange={(e) => updateReportFormat({ schoolIdCode: e.target.value })}
                          className="mt-1 min-h-[40px] w-full rounded-md border border-line-strong bg-surface px-3 font-mono text-sm text-ink"
                        />
                      </div>
                    </div>
                    <div>
                      <label htmlFor="rf-title" className="block text-xs font-medium text-ink">
                        Initial report title
                      </label>
                      <input
                        id="rf-title"
                        type="text"
                        value={settings.reportFormat.reportTitle}
                        onChange={(e) => updateReportFormat({ reportTitle: e.target.value })}
                        className="mt-1 min-h-[40px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink"
                      />
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label htmlFor="rf-s1n" className="block text-xs font-medium text-ink">
                          Signatory 1 name
                        </label>
                        <input
                          id="rf-s1n"
                          type="text"
                          value={settings.reportFormat.signatory1Name}
                          onChange={(e) => updateReportFormat({ signatory1Name: e.target.value })}
                          className="mt-1 min-h-[40px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink"
                        />
                      </div>
                      <div>
                        <label htmlFor="rf-s1t" className="block text-xs font-medium text-ink">
                          Signatory 1 title
                        </label>
                        <input
                          id="rf-s1t"
                          type="text"
                          value={settings.reportFormat.signatory1Title}
                          onChange={(e) => updateReportFormat({ signatory1Title: e.target.value })}
                          className="mt-1 min-h-[40px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink"
                        />
                      </div>
                      <div>
                        <label htmlFor="rf-s2n" className="block text-xs font-medium text-ink">
                          Signatory 2 name
                        </label>
                        <input
                          id="rf-s2n"
                          type="text"
                          value={settings.reportFormat.signatory2Name}
                          onChange={(e) => updateReportFormat({ signatory2Name: e.target.value })}
                          className="mt-1 min-h-[40px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink"
                        />
                      </div>
                      <div>
                        <label htmlFor="rf-s2t" className="block text-xs font-medium text-ink">
                          Signatory 2 title
                        </label>
                        <input
                          id="rf-s2t"
                          type="text"
                          value={settings.reportFormat.signatory2Title}
                          onChange={(e) => updateReportFormat({ signatory2Title: e.target.value })}
                          className="mt-1 min-h-[40px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink"
                        />
                      </div>
                    </div>
                    <div>
                      <label htmlFor="rf-foot" className="block text-xs font-medium text-ink">
                        Footer note
                      </label>
                      <input
                        id="rf-foot"
                        type="text"
                        value={settings.reportFormat.footerNote}
                        onChange={(e) => updateReportFormat({ footerNote: e.target.value })}
                        className="mt-1 min-h-[40px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
