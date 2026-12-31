import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  Check,
  Copy,
  FileSpreadsheet,
  FileText,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Moon,
  Pin,
  PinOff,
  Plus,
  Settings2,
  Sun,
  Trash2,
  Upload,
  UserPlus,
  Users,
} from 'lucide-react';
import { EcrTemplatesPanel } from '../components/admin/EcrTemplatesPanel';
import { SchoolPageDesignCard } from '../components/admin/SchoolPageDesignCard';
import { PasswordInput } from '../components/ui/PasswordInput';
import { useDeveloper } from '../features/school/DeveloperContext';
import {
  downloadReportPdf,
  downloadReportXlsx,
} from '../features/reports/reportExportService';
import { loadSchoolEcrTemplates } from '../features/school/ecrTemplateStorage';
import { useSchool } from '../features/school/SchoolContext';
import {
  formatRoleLabel,
  type ApplicationStatus,
  type SchoolRole,
  type TeacherSubjectAssignment,
} from '../features/school/schoolTypes';
import { useTheme } from '../features/theme/ThemeContext';
import { SNAPSHOTS_STORAGE_KEY, type StoredGradeSnapshot } from './GradebookPage';

type AdminTab = 'monitor' | 'ecr' | 'people' | 'grades' | 'announcements' | 'format';
const VALID_ADMIN_TABS = new Set<AdminTab>([
  'monitor',
  'ecr',
  'people',
  'grades',
  'announcements',
  'format',
]);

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
];

const APPLICANT_STATUS_OPTIONS: Array<{ value: ApplicationStatus; label: string }> = [
  { value: 'draft', label: 'Draft' },
  { value: 'submitted', label: 'Submitted' },
  { value: 'under_review', label: 'Under Review' },
  { value: 'accepted', label: 'Accepted' },
  { value: 'waitlisted', label: 'Waitlisted' },
];

export function AdminPortalPage() {
  const {
    settings,
    brandDomain,
    users,
    currentUser,
    isAdmin,
    announcements,
    chatMessages,
    updateSettings,
    updateReportFormat,
    adminCreateUser,
    adminUpdateUserSubjects,
    adminUpdateUserRole,
    adminToggleUserActive,
    adminUpdateApplicantStatus,
    postAnnouncement,
    togglePinAnnouncement,
    deleteAnnouncement,
    signOutSchool,
  } = useSchool();
  const { theme, toggleTheme } = useTheme();

  const [searchParams, setSearchParams] = useSearchParams();
  const initialTabParam = searchParams.get('tab') as AdminTab | null;
  const [tab, setTab] = useState<AdminTab>(
    initialTabParam && VALID_ADMIN_TABS.has(initialTabParam) ? initialTabParam : 'monitor',
  );
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const requested = searchParams.get('tab') as AdminTab | null;
    if (requested && VALID_ADMIN_TABS.has(requested) && requested !== tab) {
      setTab(requested);
    }
  }, [searchParams, tab]);

  const [activeEcrCount, setActiveEcrCount] = useState<number>(
    () => loadSchoolEcrTemplates(settings.schoolSlug).filter((t) => t.status === 'active').length,
  );

  useEffect(() => {
    setActiveEcrCount(
      loadSchoolEcrTemplates(settings.schoolSlug).filter((t) => t.status === 'active').length,
    );
  }, [settings.schoolSlug]);

  // Add user state
  const [newName, setNewName] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [newRole, setNewRole] = useState<SchoolRole>('teacher');
  const [newStudentNo, setNewStudentNo] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [roleFilter, setRoleFilter] = useState<
    'all' | 'faculty' | 'admin' | 'student' | 'applicant'
  >('all');

  // Subject draft per user
  const [subjectDrafts, setSubjectDrafts] = useState<
    Record<string, { subjectName: string; gradeLevel: string; sectionName: string }>
  >({});

  // Announcement composer
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [annPinned, setAnnPinned] = useState(true);

  // Export state
  const [busyXlsx, setBusyXlsx] = useState(false);

  const snapshots = useMemo<StoredGradeSnapshot[]>(() => {
    try {
      const raw = window.localStorage.getItem(SNAPSHOTS_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as StoredGradeSnapshot[]) : [];
    } catch {
      return [];
    }
  }, [tab]);

  // Strict role protection
  if (!currentUser || !isAdmin) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-canvas px-4 text-ink">
        <div className="w-full max-w-md rounded-lg border border-line bg-surface p-6 text-center">
          <h1 className="font-display text-lg font-semibold text-ink">
            Admin &amp; Academic Coordinator Access Only
          </h1>
          <p className="mt-2 text-sm text-ink-secondary">
            Your current role ({currentUser ? formatRoleLabel(currentUser.role) : 'signed out'})
            does not have permission to open the monitoring console.
          </p>
          <Link
            to={currentUser?.role === 'student' ? '/student' : '/'}
            className="mt-5 inline-flex min-h-[42px] items-center justify-center rounded-md bg-navy px-4 text-sm font-medium text-white hover:bg-navy-hover"
          >
            Go back to your portal
          </Link>
        </div>
      </div>
    );
  }

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const portalLinks = [
    {
      key: 'student',
      label: 'Student Access',
      domain: `${brandDomain}/student`,
      url: `${origin}/s/${settings.schoolSlug}/student`,
      hint: 'View posted grades, memos & private chat with faculty',
    },
    {
      key: 'faculty',
      label: 'Faculty & Admin Access',
      domain: `${brandDomain}/faculty`,
      url: `${origin}/s/${settings.schoolSlug}/faculty`,
      hint: 'Unified sign-in — admins & coordinators land straight on /admin',
    },
    {
      key: 'applicants',
      label: 'Applicant Access',
      domain: `${brandDomain}/applicants`,
      url: `${origin}/s/${settings.schoolSlug}/applicants`,
      hint: 'Online admission applications and review status tracking',
    },
  ];

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      setFeedback(`Link: ${text}`);
    }
  };

  const studentCount = users.filter((u) => u.role === 'student').length;
  const applicantCount = users.filter((u) => u.role === 'applicant').length;
  const facultyCount = users.filter(
    (u) => u.role === 'teacher' || u.role === 'adviser' || u.role === 'staff',
  ).length;
  const adminCount = users.filter(
    (u) => u.role === 'admin' || u.role === 'principal' || u.role === 'coordinator',
  ).length;
  const finalizedCount = snapshots.filter((s) => s.result_status !== 'draft').length;
  const draftCount = snapshots.length - finalizedCount;

  const filteredUsers = users.filter((u) => {
    if (roleFilter === 'student') return u.role === 'student';
    if (roleFilter === 'applicant') return u.role === 'applicant';
    if (roleFilter === 'faculty')
      return u.role === 'teacher' || u.role === 'adviser' || u.role === 'staff';
    if (roleFilter === 'admin')
      return u.role === 'admin' || u.role === 'principal' || u.role === 'coordinator';
    return true;
  });

  const handleCreateUser = async (event: FormEvent) => {
    event.preventDefault();
    setFeedback(null);
    setErrorMsg(null);
    const res = await adminCreateUser({
      displayName: newName,
      username: newUsername,
      role: newRole,
      studentNumber: newRole === 'student' ? newStudentNo : undefined,
      password: newPassword,
      subjectsHandled: [],
    });
    if (!res.ok) {
      setErrorMsg(res.error ?? 'Could not create user.');
      return;
    }
    setNewName('');
    setNewUsername('');
    setNewStudentNo('');
    setNewPassword('');
    setFeedback('Account created cleanly.');
  };

  const handleAddSubject = (userId: string, existing: TeacherSubjectAssignment[]) => {
    const draft = subjectDrafts[userId] ?? { subjectName: '', gradeLevel: '', sectionName: '' };
    if (!draft.subjectName.trim()) return;
    adminUpdateUserSubjects(userId, [
      ...existing,
      {
        id: crypto.randomUUID(),
        subjectName: draft.subjectName.trim(),
        gradeLevel: draft.gradeLevel.trim() || 'Grade 7',
        sectionName: draft.sectionName.trim() || 'Section A',
      },
    ]);
    setSubjectDrafts((prev) => ({
      ...prev,
      [userId]: { subjectName: '', gradeLevel: '', sectionName: '' },
    }));
  };

  const handlePostAnnouncement = (event: FormEvent) => {
    event.preventDefault();
    setErrorMsg(null);
    setFeedback(null);
    const res = postAnnouncement({ title: annTitle, body: annBody, isPinned: annPinned });
    if (!res.ok) {
      setErrorMsg(res.error ?? 'Could not post announcement.');
      return;
    }
    setAnnTitle('');
    setAnnBody('');
    setFeedback('Announcement published.');
  };

  const handleLogoUpload = (event: ChangeEvent<HTMLInputElement>) => {
    setErrorMsg(null);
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

  return (
    <div className="flex min-h-dvh w-full flex-col bg-canvas text-ink">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b-[3px] border-navy bg-surface">
        <div className="mx-auto flex w-full max-w-[1200px] items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            {settings.reportFormat.logoDataUrl ? (
              <img
                src={settings.reportFormat.logoDataUrl}
                alt={settings.schoolName}
                className="h-10 w-10 shrink-0 rounded-full border border-line object-cover"
              />
            ) : (
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-navy font-display text-base font-bold text-white">
                {settings.schoolName.charAt(0).toUpperCase()}
              </span>
            )}
            <div className="min-w-0 leading-tight">
              <p className="truncate font-display text-sm font-bold text-ink sm:text-base">
                {settings.schoolName}
              </p>
              <p className="truncate font-mono text-[11px] text-navy">
                {brandDomain}/admin
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <Link
              to="/roster"
              className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-md bg-navy px-3 text-xs font-semibold text-white transition-colors hover:bg-navy-hover"
            >
              <Users className="h-4 w-4" aria-hidden="true" />
              <span>Roster Intake</span>
            </Link>
            <Link
              to="/"
              className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-md border border-navy/35 bg-navy-soft/70 px-3 text-xs font-semibold text-navy transition-colors hover:border-navy hover:bg-navy hover:text-white"
            >
              <span className="hidden sm:inline">Switch to Faculty</span>
              <span className="sm:hidden">Faculty</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-line bg-surface text-ink-secondary hover:bg-surface-muted"
            >
              {theme === 'dark' ? (
                <Sun className="h-[18px] w-[18px]" aria-hidden="true" />
              ) : (
                <Moon className="h-[18px] w-[18px]" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              onClick={signOutSchool}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-line-strong bg-surface px-3 text-xs font-medium text-ink hover:bg-surface-muted"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1200px] flex-1 space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        <div>
          <p className="font-mono text-xs text-ink-muted">
            {formatRoleLabel(currentUser.role)} · {settings.activeSchoolYear} ·{' '}
            {settings.activePeriod}
          </p>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight text-ink">
            School Monitoring Console
          </h1>
        </div>

        {/* Tabs */}
        <div
          className="flex gap-1 overflow-x-auto border-b border-line"
          role="tablist"
          aria-label="Admin Console sections"
        >
          {[
            { id: 'monitor', label: 'Monitor & Links', icon: LayoutDashboard },
            { id: 'ecr', label: `ECR Templates (${activeEcrCount})`, icon: Upload },
            { id: 'people', label: `People & Subjects (${users.length})`, icon: Users },
            { id: 'grades', label: `All Grades (${snapshots.length})`, icon: FileSpreadsheet },
            { id: 'announcements', label: 'Announcements', icon: Megaphone },
            { id: 'format', label: 'School & Format', icon: Settings2 },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  const next = item.id as AdminTab;
                  setTab(next);
                  setSearchParams(next === 'monitor' ? {} : { tab: next }, { replace: true });
                  setFeedback(null);
                  setErrorMsg(null);
                }}
                className={`inline-flex min-h-[44px] shrink-0 items-center gap-2 border-b-2 px-4 text-sm font-medium transition-colors ${
                  active
                    ? 'border-navy text-ink'
                    : 'border-transparent text-ink-muted hover:text-ink'
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                {item.label}
              </button>
            );
          })}
        </div>

        {errorMsg && (
          <p role="alert" className="rounded-md border border-blocked/25 bg-blocked-soft px-3.5 py-2.5 text-xs font-medium text-blocked">
            {errorMsg}
          </p>
        )}
        {feedback && (
          <p role="status" className="rounded-md border border-verified/25 bg-verified-soft px-3.5 py-2.5 text-xs font-medium text-verified">
            {feedback}
          </p>
        )}

        {/* TAB 1: Monitor & Shareable Domain Portal Links */}
        {tab === 'monitor' && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface sm:grid-cols-6 sm:divide-x sm:divide-y-0">
              <div className="p-4">
                <p className="text-xs text-ink-muted">Students</p>
                <p className="mt-1 font-display text-2xl font-semibold tabular-nums">{studentCount}</p>
              </div>
              <div className="p-4">
                <p className="text-xs text-ink-muted">Applicants</p>
                <p className="mt-1 font-display text-2xl font-semibold tabular-nums">{applicantCount}</p>
              </div>
              <div className="p-4">
                <p className="text-xs text-ink-muted">Faculty</p>
                <p className="mt-1 font-display text-2xl font-semibold tabular-nums">{facultyCount}</p>
              </div>
              <div className="p-4">
                <p className="text-xs text-ink-muted">Admins / Coors</p>
                <p className="mt-1 font-display text-2xl font-semibold tabular-nums">{adminCount}</p>
              </div>
              <div className="p-4">
                <p className="text-xs text-ink-muted">Finalized Grades</p>
                <p className="mt-1 font-display text-2xl font-semibold tabular-nums">{finalizedCount}</p>
              </div>
              <div className="p-4">
                <p className="text-xs text-ink-muted">Drafts / Memos</p>
                <p className="mt-1 font-display text-2xl font-semibold tabular-nums">
                  {draftCount} / {announcements.length}
                </p>
              </div>
            </div>

            <section className="space-y-3">
              <h2 className="text-sm font-semibold text-ink">
                Your School Portal Domains ({brandDomain})
              </h2>
              <div className="grid gap-4 md:grid-cols-3">
                {portalLinks.map((pl) => (
                  <div
                    key={pl.key}
                    className="flex flex-col justify-between gap-3 rounded-lg border border-line bg-surface p-5"
                  >
                    <div>
                      <p className="text-xs font-medium text-ink-muted">{pl.label}</p>
                      <p className="mt-1 truncate font-mono text-sm font-semibold text-navy">
                        {pl.domain}
                      </p>
                      <p className="mt-1.5 text-xs leading-relaxed text-ink-secondary">{pl.hint}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        void handleCopy(pl.key, pl.url);
                      }}
                      className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-md border border-line-strong bg-surface px-3 text-xs font-medium text-ink hover:bg-surface-muted"
                    >
                      {copiedKey === pl.key ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-verified" aria-hidden="true" />
                          Copied link
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          Copy URL
                        </>
                      )}
                    </button>
                  </div>
                ))}
              </div>
              <p className="text-xs text-ink-muted">
                Faculty chat messages logged: <span className="font-mono">{chatMessages.length}</span>.
                Private student-to-faculty messages remain confidential to participants.
              </p>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-navy/30 bg-navy-soft/55 px-5 py-4">
                <div>
                  <p className="text-sm font-semibold text-navy">
                    DepEd E-Class Record Templates ({activeEcrCount} active)
                  </p>
                  <p className="mt-0.5 text-xs text-ink-secondary">
                    Attach macro-free <span className="font-mono">.xlsx</span> grading sheets per subject &amp; grade level (SY 2026–2027 3-Term ready).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setTab('ecr');
                    setSearchParams({ tab: 'ecr' }, { replace: true });
                  }}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md bg-navy px-4 text-xs font-medium text-white hover:bg-navy-hover"
                >
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  Attach ECR Excel
                </button>
              </div>
            </section>
          </div>
        )}

        {/* TAB: DepEd ECR Templates per Subject & Grade Level */}
        {tab === 'ecr' && (
          <EcrTemplatesPanel
            schoolSlug={settings.schoolSlug}
            activeSchoolYear={settings.activeSchoolYear}
            actorName={currentUser.displayName}
            onActiveCountChange={setActiveEcrCount}
          />
        )}

        {/* TAB 2: People & Subjects */}
        {tab === 'people' && (
          <div className="space-y-6">
            <form
              onSubmit={handleCreateUser}
              className="space-y-3 rounded-lg border border-line bg-surface p-5"
            >
              <p className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                <UserPlus className="h-4 w-4 text-navy" aria-hidden="true" />
                Add student, faculty, academic coordinator, or admin
              </p>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <input
                  type="text"
                  required
                  placeholder="Full name"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="min-h-[42px] rounded-md border border-line-strong bg-surface px-3 text-sm text-ink"
                />
                <input
                  type="text"
                  required
                  placeholder="Unique username"
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value)}
                  className="min-h-[42px] rounded-md border border-line-strong bg-surface px-3 font-mono text-sm text-ink"
                />
                <select
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as SchoolRole)}
                  aria-label="Account role"
                  className="min-h-[42px] rounded-md border border-line-strong bg-surface px-3 text-sm text-ink"
                >
                  {ROLE_OPTIONS.map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.label}
                    </option>
                  ))}
                </select>
                {newRole === 'student' ? (
                  <input
                    type="text"
                    placeholder="Student No. (opt.)"
                    value={newStudentNo}
                    onChange={(e) => setNewStudentNo(e.target.value)}
                    className="min-h-[42px] rounded-md border border-line-strong bg-surface px-3 font-mono text-sm text-ink"
                  />
                ) : (
                  <div className="hidden lg:block" />
                )}
                <PasswordInput
                  required
                  minLength={6}
                  aria-label="Temporary password"
                  placeholder="Password (6+ chars)"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="min-h-[42px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink"
                />
              </div>
              <button
                type="submit"
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md bg-navy px-4 text-xs font-medium text-white hover:bg-navy-hover"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Create account
              </button>
            </form>

            <div className="flex flex-wrap gap-2">
              {(['all', 'admin', 'faculty', 'student', 'applicant'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setRoleFilter(f)}
                  className={`min-h-[34px] rounded-md border px-3 text-xs font-medium capitalize ${
                    roleFilter === f
                      ? 'border-navy bg-navy text-white'
                      : 'border-line-strong bg-surface text-ink-secondary hover:bg-surface-muted'
                  }`}
                >
                  {f === 'applicant' ? `Applicants (${applicantCount})` : f}
                </button>
              ))}
            </div>

            <div className="space-y-3">
              {filteredUsers.map((u) => {
                const draft = subjectDrafts[u.id] ?? {
                  subjectName: '',
                  gradeLevel: '',
                  sectionName: '',
                };
                const isSelf = u.id === currentUser.id;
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
                        <p className="font-mono text-xs text-ink-muted">
                          @{u.username}
                          {u.studentNumber ? ` · ID: ${u.studentNumber}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        {u.role === 'applicant' ? (
                          <select
                            aria-label={`Application status for ${u.displayName}`}
                            value={u.applicantRecord?.status ?? 'draft'}
                            onChange={(e) =>
                              adminUpdateApplicantStatus(
                                u.id,
                                e.target.value as ApplicationStatus,
                              )
                            }
                            className="min-h-[34px] rounded-md border border-navy/40 bg-navy-soft/60 px-2.5 text-xs font-medium text-navy"
                          >
                            {APPLICANT_STATUS_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <select
                            value={u.role}
                            disabled={isSelf}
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
                        )}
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

                    {u.role === 'applicant' && u.applicantRecord && (
                      <div className="grid gap-2 border-t border-line pt-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
                        <div>
                          <p className="text-ink-muted">Applying for</p>
                          <p className="font-medium text-ink">
                            {u.applicantRecord.gradeLevelApplying || '—'}
                            {u.applicantRecord.strandOrTrack
                              ? ` · ${u.applicantRecord.strandOrTrack}`
                              : ''}
                          </p>
                        </div>
                        <div>
                          <p className="text-ink-muted">Previous school</p>
                          <p className="font-medium text-ink">
                            {u.applicantRecord.previousSchool || '—'}
                          </p>
                        </div>
                        <div>
                          <p className="text-ink-muted">Contact number</p>
                          <p className="font-mono text-ink">
                            {u.applicantRecord.contactNumber || '—'}
                          </p>
                        </div>
                        <div>
                          <p className="text-ink-muted">Guardian</p>
                          <p className="font-medium text-ink">
                            {u.applicantRecord.guardianName || '—'}
                          </p>
                        </div>
                      </div>
                    )}

                    {u.role !== 'student' && u.role !== 'applicant' && (
                      <div className="border-t border-line pt-3">
                        <p className="text-[11px] font-medium text-ink-muted">
                          Subjects handled ({u.subjectsHandled.length})
                        </p>
                        {u.subjectsHandled.length > 0 && (
                          <ul className="mt-2 flex flex-wrap gap-2">
                            {u.subjectsHandled.map((sub) => (
                              <li
                                key={sub.id}
                                className="inline-flex items-center gap-2 rounded-md bg-surface-muted px-2.5 py-1 text-xs text-ink"
                              >
                                <span>
                                  <strong>{sub.subjectName}</strong> · {sub.gradeLevel} {sub.sectionName}
                                </span>
                                <button
                                  type="button"
                                  aria-label={`Remove ${sub.subjectName}`}
                                  onClick={() =>
                                    adminUpdateUserSubjects(
                                      u.id,
                                      u.subjectsHandled.filter((s) => s.id !== sub.id),
                                    )
                                  }
                                  className="text-ink-muted hover:text-blocked"
                                >
                                  <Trash2 className="h-3 w-3" aria-hidden="true" />
                                </button>
                              </li>
                            ))}
                          </ul>
                        )}
                        <div className="mt-2.5 grid gap-2 sm:grid-cols-[1.2fr_0.8fr_0.8fr_auto]">
                          <input
                            type="text"
                            placeholder="Subject"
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
                            className="min-h-[36px] rounded-md bg-navy px-3 text-xs font-medium text-white hover:bg-navy-hover"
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

        {/* TAB 3: All Grades Monitoring & Export */}
        {tab === 'grades' && (
          <section className="overflow-hidden rounded-lg border border-line bg-surface">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
              <div>
                <h2 className="text-sm font-semibold text-ink">School-Wide Grade Records</h2>
                <p className="text-xs text-ink-muted">
                  Monitor drafts and finalized submissions across all subjects.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={snapshots.length === 0}
                  onClick={() =>
                    downloadReportPdf({
                      kind: 'consolidated',
                      settings,
                      brandDomain,
                      snapshots,
                      preparedByName: currentUser.displayName,
                    })
                  }
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md bg-navy px-3 text-xs font-medium text-white disabled:opacity-45"
                >
                  <FileText className="h-3.5 w-3.5" aria-hidden="true" /> Consolidated PDF
                </button>
                <button
                  type="button"
                  disabled={snapshots.length === 0 || busyXlsx}
                  onClick={() => {
                    setBusyXlsx(true);
                    void downloadReportXlsx({
                      kind: 'consolidated',
                      settings,
                      brandDomain,
                      snapshots,
                    })
                      .catch((e: unknown) =>
                        setErrorMsg(e instanceof Error ? e.message : 'Export failed.'),
                      )
                      .finally(() => setBusyXlsx(false));
                  }}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-line-strong bg-surface px-3 text-xs font-medium text-ink disabled:opacity-45"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />{' '}
                  {busyXlsx ? 'Building…' : 'Consolidated Excel'}
                </button>
              </div>
            </div>

            {snapshots.length === 0 ? (
              <p className="px-6 py-10 text-center text-sm text-ink-muted">
                No grades saved yet. Faculty records will appear here for monitoring.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[700px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-line bg-surface-muted/60 text-xs font-medium text-ink-muted">
                      <th className="px-5 py-3">Learner</th>
                      <th className="px-5 py-3">Subject / Section</th>
                      <th className="px-5 py-3">Status</th>
                      <th className="px-5 py-3">Final Grade</th>
                      <th className="px-5 py-3">Saved</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {snapshots.map((s) => (
                      <tr key={s.id}>
                        <td className="px-5 py-3">
                          <p className="font-medium text-ink">{s.student_label}</p>
                          <p className="font-mono text-xs text-ink-muted">{s.student_number}</p>
                        </td>
                        <td className="px-5 py-3 text-xs text-ink">{s.offering_label}</td>
                        <td className="px-5 py-3 text-xs capitalize">
                          <span className={s.result_status === 'draft' ? 'text-review' : 'text-verified'}>
                            {s.result_status}
                          </span>
                        </td>
                        <td className="px-5 py-3 font-display font-semibold tabular-nums">
                          {s.result.final_numeric_grade ?? '—'}
                        </td>
                        <td className="px-5 py-3 text-xs text-ink-muted">
                          {new Date(s.saved_at).toLocaleDateString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {/* TAB 4: Announcements Moderation */}
        {tab === 'announcements' && (
          <div className="grid gap-6 lg:grid-cols-[0.9fr_1.3fr]">
            <form
              onSubmit={handlePostAnnouncement}
              className="space-y-3 rounded-lg border border-line bg-surface p-5"
            >
              <h2 className="text-sm font-semibold text-ink">Post official announcement</h2>
              <input
                type="text"
                required
                placeholder="Headline"
                value={annTitle}
                onChange={(e) => setAnnTitle(e.target.value)}
                className="min-h-[42px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink"
              />
              <textarea
                rows={4}
                required
                placeholder="Write announcement details…"
                value={annBody}
                onChange={(e) => setAnnBody(e.target.value)}
                className="w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink"
              />
              <label className="flex items-center gap-2 text-xs text-ink-secondary">
                <input
                  type="checkbox"
                  checked={annPinned}
                  onChange={(e) => setAnnPinned(e.target.checked)}
                  className="h-4 w-4 accent-navy"
                />
                Pin to top for students &amp; faculty
              </label>
              <button
                type="submit"
                className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-md bg-navy px-4 text-sm font-medium text-white hover:bg-navy-hover"
              >
                Publish
              </button>
            </form>

            <div className="space-y-3">
              {announcements.length === 0 ? (
                <p className="rounded-lg border border-line bg-surface px-5 py-8 text-center text-sm text-ink-muted">
                  No announcements yet.
                </p>
              ) : (
                announcements.map((a) => (
                  <div key={a.id} className="rounded-lg border border-line bg-surface p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-ink">
                          {a.isPinned && <span className="mr-1.5 font-mono text-[11px] text-navy">[PINNED]</span>}
                          {a.title}
                        </p>
                        <p className="text-xs text-ink-muted">{a.authorName}</p>
                      </div>
                      <div className="flex gap-1">
                        <button
                          type="button"
                          aria-label={a.isPinned ? 'Unpin' : 'Pin'}
                          onClick={() => togglePinAnnouncement(a.id)}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-md text-ink-muted hover:bg-surface-muted hover:text-ink"
                        >
                          {a.isPinned ? <PinOff className="h-4 w-4" /> : <Pin className="h-4 w-4" />}
                        </button>
                        <button
                          type="button"
                          aria-label="Delete"
                          onClick={() => deleteAnnouncement(a.id)}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-md text-ink-muted hover:bg-blocked-soft hover:text-blocked"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                    <p className="mt-2 whitespace-pre-line text-sm text-ink-secondary">{a.body}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* TAB 5: School Page, Domain & PDF/Excel Format */}
        {tab === 'format' && (
          <div className="grid gap-6 lg:grid-cols-2">
            <SchoolPageDesignCard
              onFeedback={(msg) => {
                setErrorMsg(null);
                setFeedback(msg);
              }}
              onError={(msg) => {
                setFeedback(null);
                setErrorMsg(msg);
              }}
            />
            <section className="space-y-4 rounded-lg border border-line bg-surface p-5">
              <h2 className="text-sm font-semibold text-ink">School Domain &amp; Calendar</h2>
              <div>
                <label className="block text-xs font-medium text-ink">School handle</label>
                <div className="mt-1 flex min-h-[42px] items-center rounded-md border border-line-strong bg-surface px-3">
                  <span className="font-mono text-xs text-ink-muted">educore.</span>
                  <input
                    type="text"
                    value={settings.schoolSlug}
                    onChange={(e) => updateSettings({ schoolSlug: e.target.value })}
                    className="w-full bg-transparent font-mono text-sm text-ink focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-ink">School name</label>
                <input
                  type="text"
                  value={settings.schoolName}
                  onChange={(e) => updateSettings({ schoolName: e.target.value })}
                  className="mt-1 min-h-[42px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink"
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-ink">School year</label>
                  <input
                    type="text"
                    value={settings.activeSchoolYear}
                    onChange={(e) => updateSettings({ activeSchoolYear: e.target.value })}
                    className="mt-1 min-h-[42px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-ink">Active period</label>
                  <input
                    type="text"
                    value={settings.activePeriod}
                    onChange={(e) => updateSettings({ activePeriod: e.target.value })}
                    className="mt-1 min-h-[42px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink"
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
                {settings.reportFormat.logoDataUrl && (
                  <img
                    src={settings.reportFormat.logoDataUrl}
                    alt="School logo"
                    className="h-12 w-12 rounded-md border border-line object-cover"
                  />
                )}
                <label className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-md border border-line-strong px-3 text-xs font-medium text-ink hover:bg-surface-muted">
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" /> Upload logo
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleLogoUpload}
                    className="sr-only"
                  />
                </label>
              </div>
            </section>

            <section className="space-y-3 rounded-lg border border-line bg-surface p-5">
              <h2 className="text-sm font-semibold text-ink">Official Report Format (PDF/Excel)</h2>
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
                  placeholder="Division"
                  value={settings.reportFormat.divisionLine}
                  onChange={(e) => updateReportFormat({ divisionLine: e.target.value })}
                  className="min-h-[40px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink"
                />
                <input
                  type="text"
                  placeholder="School ID"
                  value={settings.reportFormat.schoolIdCode}
                  onChange={(e) => updateReportFormat({ schoolIdCode: e.target.value })}
                  className="min-h-[40px] w-full rounded-md border border-line-strong bg-surface px-3 font-mono text-sm text-ink"
                />
                <input
                  type="text"
                  placeholder="Signatory 1 name"
                  value={settings.reportFormat.signatory1Name}
                  onChange={(e) => updateReportFormat({ signatory1Name: e.target.value })}
                  className="min-h-[40px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink"
                />
                <input
                  type="text"
                  placeholder="Signatory 1 title"
                  value={settings.reportFormat.signatory1Title}
                  onChange={(e) => updateReportFormat({ signatory1Title: e.target.value })}
                  className="min-h-[40px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink"
                />
                <input
                  type="text"
                  placeholder="Signatory 2 name"
                  value={settings.reportFormat.signatory2Name}
                  onChange={(e) => updateReportFormat({ signatory2Name: e.target.value })}
                  className="min-h-[40px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink"
                />
                <input
                  type="text"
                  placeholder="Signatory 2 title"
                  value={settings.reportFormat.signatory2Title}
                  onChange={(e) => updateReportFormat({ signatory2Title: e.target.value })}
                  className="min-h-[40px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink"
                />
              </div>
              <input
                type="text"
                placeholder="Footer note"
                value={settings.reportFormat.footerNote}
                onChange={(e) => updateReportFormat({ footerNote: e.target.value })}
                className="min-h-[40px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink"
              />
            </section>
          </div>
        )}
      </main>
      <footer className="mt-auto border-t border-line bg-surface px-4 py-4 sm:px-6 lg:px-10 print:hidden">
        <div className="mx-auto flex w-full max-w-[1200px] items-center justify-between text-xs text-ink-muted">
          <DeveloperFooterMark label={`${brandDomain} · ${settings.schoolName}`} />
          <span>{settings.activeSchoolYear}</span>
        </div>
      </footer>
    </div>
  );
}

function DeveloperFooterMark({ label }: { label: string }) {
  const { registerHiddenClick } = useDeveloper();
  return (
    <span onClick={registerHiddenClick} className="select-none">
      {label}
    </span>
  );
}
