import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Building2, LockKeyhole, Moon, Sun, UserPlus } from 'lucide-react';
import { PasswordInput } from '../components/ui/PasswordInput';
import { sanitizeSchoolSlug, useSchool } from '../features/school/SchoolContext';
import { getDefaultPortalPath, type PortalArea } from '../features/school/schoolTypes';
import { useTheme } from '../features/theme/ThemeContext';

type AuthView = 'login' | 'register_user' | 'register_school';

interface LandingAuthPageProps {
  portalMode: PortalArea;
  startInSchoolRegister?: boolean;
}

const PORTAL_META: Record<
  PortalArea,
  { heading: string; description: string; registerCta: string; suffix: string }
> = {
  student: {
    heading: 'Student Access',
    description: 'Sign in to view your posted grades, announcements, and private faculty messages.',
    registerCta: 'Create student account',
    suffix: '/student',
  },
  faculty: {
    heading: 'Faculty Access',
    description: 'Sign in for teachers, advisers, academic coordinators, and school administrators.',
    registerCta: 'Create faculty account',
    suffix: '/faculty',
  },
  applicants: {
    heading: 'Applicant Access',
    description: 'Sign in or create an account to submit your admission application and track status.',
    registerCta: 'New applicant? Apply now',
    suffix: '/applicants',
  },
};

export function LandingAuthPage({
  portalMode,
  startInSchoolRegister = false,
}: LandingAuthPageProps) {
  const { schoolSlug: routeSlug } = useParams<{ schoolSlug?: string }>();
  const navigate = useNavigate();
  const {
    schools,
    activeSchool,
    hasAnySchools,
    getSchoolBySlug,
    selectSchool,
    signInWithUsername,
    registerSchool,
    registerAccount,
  } = useSchool();
  const { theme, toggleTheme } = useTheme();

  const normalizedRouteSlug = routeSlug ? sanitizeSchoolSlug(routeSlug) : null;
  const routeSchool = normalizedRouteSlug ? getSchoolBySlug(normalizedRouteSlug) : null;
  const isUnknownRouteSchool = Boolean(normalizedRouteSlug && !routeSchool);

  const [view, setView] = useState<AuthView>(() => {
    if (startInSchoolRegister || isUnknownRouteSchool || !hasAnySchools) {
      return 'register_school';
    }
    return 'login';
  });

  const [selectedSlug, setSelectedSlug] = useState<string>(
    routeSchool?.schoolSlug ?? activeSchool?.schoolSlug ?? schools[0]?.schoolSlug ?? '',
  );

  useEffect(() => {
    if (startInSchoolRegister) {
      setView((prev) => (prev === 'register_school' ? prev : 'register_school'));
    } else if (normalizedRouteSlug && routeSchool) {
      selectSchool(routeSchool.schoolSlug);
      setSelectedSlug((prev) => (prev === routeSchool.schoolSlug ? prev : routeSchool.schoolSlug));
      setView((prev) => (prev === 'login' ? prev : 'login'));
    } else if (isUnknownRouteSchool) {
      setView((prev) => (prev === 'register_school' ? prev : 'register_school'));
      setNewSchoolSlug((prev) =>
        prev === (normalizedRouteSlug ?? '') ? prev : (normalizedRouteSlug ?? ''),
      );
    } else if (!hasAnySchools) {
      setView((prev) => (prev === 'register_school' ? prev : 'register_school'));
    } else {
      setView((prev) => (prev === 'login' ? prev : 'login'));
      if (!selectedSlug && schools[0]) {
        setSelectedSlug(schools[0].schoolSlug);
      }
    }
    setError((prev) => (prev === null ? prev : null));
  }, [
    startInSchoolRegister,
    normalizedRouteSlug,
    routeSchool?.schoolSlug,
    isUnknownRouteSchool,
    hasAnySchools,
    schools.length,
    selectSchool,
  ]);

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [studentNumber, setStudentNumber] = useState('');

  // School registration fields
  const [newSchoolSlug, setNewSchoolSlug] = useState(normalizedRouteSlug ?? '');
  const [newSchoolName, setNewSchoolName] = useState('');
  const [newDivision, setNewDivision] = useState('');
  const [newSchoolId, setNewSchoolId] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const headerSchool =
    routeSchool ?? (selectedSlug ? getSchoolBySlug(selectedSlug) : null) ?? null;

  const baseDomain = headerSchool
    ? `educore.${headerSchool.schoolSlug}`
    : isUnknownRouteSchool && normalizedRouteSlug
      ? `educore.${normalizedRouteSlug}`
      : 'educore.school';

  const portalInfo = PORTAL_META[portalMode];
  const fullDomainLabel = startInSchoolRegister
    ? 'educore.school'
    : `${baseDomain}${portalInfo.suffix}`;
  const headerTitle = headerSchool ? headerSchool.schoolName : 'EduCore School Portal';
  const headerSubtitle = headerSchool
    ? [headerSchool.reportFormat.headerLine2, headerSchool.reportFormat.divisionLine]
        .filter(Boolean)
        .join(' · ')
    : portalInfo.heading;

  const homeHref = headerSchool ? `/s/${headerSchool.schoolSlug}` : '/';

  const handleLoginSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    const targetSlug = routeSchool?.schoolSlug ?? selectedSlug;
    if (!targetSlug) {
      setError('Please select or register a school portal first.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await signInWithUsername(username, password, targetSlug);
      if (!result.ok) {
        setError(result.error ?? 'Invalid username or password.');
        return;
      }
      // Admins & academic coordinators signing in at /faculty automatically proceed to /admin.
      navigate(getDefaultPortalPath(result.role ?? 'teacher'), { replace: true });
    } finally {
      setSubmitting(false);
    }
  };

  const handleUserRegisterSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    const targetSlug = routeSchool?.schoolSlug ?? selectedSlug;
    if (!targetSlug) {
      setError('Please select a registered school portal first.');
      return;
    }

    setSubmitting(true);
    try {
      const accountType =
        portalMode === 'student'
          ? 'student'
          : portalMode === 'applicants'
            ? 'applicant'
            : 'teacher';
      const result = await registerAccount({
        schoolSlug: targetSlug,
        displayName,
        username,
        password,
        accountType,
        studentNumber: accountType === 'student' ? studentNumber : undefined,
      });
      if (!result.ok) {
        setError(result.error ?? 'Could not create account.');
        return;
      }
      navigate(getDefaultPortalPath(result.role ?? accountType), { replace: true });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSchoolRegisterSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const result = await registerSchool({
        schoolSlug: newSchoolSlug,
        schoolName: newSchoolName,
        divisionLine: newDivision,
        schoolIdCode: newSchoolId,
        adminDisplayName: displayName,
        adminUsername: username,
        adminPassword: password,
      });
      if (!result.ok) {
        setError(result.error ?? 'Could not register school portal.');
        return;
      }
      navigate('/admin', { replace: true });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-dvh w-full flex-col bg-canvas text-ink">
      {/* Official Institutional School Header */}
      <header className="w-full border-b border-line bg-surface">
        <div className="h-[3px] w-full bg-navy" aria-hidden="true" />
        <div className="mx-auto flex w-full max-w-[1080px] items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <Link to={homeHref} className="flex min-w-0 items-center gap-3.5 text-ink">
            {headerSchool?.reportFormat.logoDataUrl ? (
              <img
                src={headerSchool.reportFormat.logoDataUrl}
                alt={headerTitle}
                className="h-12 w-12 shrink-0 rounded-full border border-gold/50 object-cover sm:h-14 sm:w-14"
              />
            ) : (
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-gold/60 bg-navy font-display text-lg font-bold text-white sm:h-14 sm:w-14 sm:text-xl">
                {headerSchool ? headerSchool.schoolName.charAt(0).toUpperCase() : 'E'}
              </span>
            )}

            <div className="min-w-0">
              {headerSchool?.reportFormat.headerLine1 && (
                <p className="hidden truncate text-[10px] font-medium uppercase tracking-[0.16em] text-ink-muted sm:block">
                  {headerSchool.reportFormat.headerLine1}
                </p>
              )}
              <h1 className="truncate font-display text-base font-semibold leading-tight text-ink sm:text-[22px]">
                {headerTitle}
              </h1>
              <p className="truncate text-xs text-ink-secondary">
                {headerSubtitle}
                <span className="mx-1.5 text-gold">•</span>
                <span className="font-mono text-[11px] font-medium text-navy">
                  {fullDomainLabel}
                </span>
              </p>
            </div>
          </Link>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-line bg-canvas text-ink-secondary transition-colors hover:border-navy/40 hover:text-ink"
          >
            {theme === 'dark' ? (
              <Sun className="h-[18px] w-[18px]" aria-hidden="true" />
            ) : (
              <Moon className="h-[18px] w-[18px]" aria-hidden="true" />
            )}
          </button>
        </div>
        <div className="h-px w-full bg-gold/45" aria-hidden="true" />
      </header>

      {/* Single Focused Login Card (NO multi-tabs!) */}
      <main className="mx-auto flex w-full max-w-[440px] flex-1 flex-col items-center justify-center px-4 py-10 sm:py-14">
        <div className="mb-4 w-full">
          <Link
            to={homeHref}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted transition-colors hover:text-navy"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to portal home
          </Link>
        </div>

        {view === 'login' && (
          <section className="w-full overflow-hidden rounded-xl border border-line bg-surface shadow-sm">
            <div className="h-[3px] w-full bg-navy" aria-hidden="true" />
            <div className="p-6 sm:p-8">
              <div className="border-b border-line pb-5">
                <p className="font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-navy">
                  {fullDomainLabel}
                </p>
                <h2 className="mt-1.5 font-display text-2xl font-semibold text-ink">
                  {portalInfo.heading}
                </h2>
                <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
                  {portalInfo.description}
                </p>
              </div>

              <form onSubmit={handleLoginSubmit} className="mt-6 space-y-4">
                {!routeSchool && schools.length > 1 && (
                  <div>
                    <label htmlFor="login-school" className="block text-xs font-medium text-ink">
                      School
                    </label>
                    <select
                      id="login-school"
                      value={selectedSlug}
                      onChange={(e) => {
                        const slug = e.target.value;
                        setSelectedSlug(slug);
                        selectSchool(slug);
                        setError(null);
                      }}
                      className="mt-1.5 block min-h-[44px] w-full rounded-lg border border-line-strong bg-surface px-3 text-sm text-ink focus:border-navy focus:outline-none"
                    >
                      {schools.map((s) => (
                        <option key={s.id} value={s.schoolSlug}>
                          {s.schoolName} — educore.{s.schoolSlug}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label htmlFor="login-username" className="block text-xs font-medium text-ink">
                    Username
                  </label>
                  <input
                    id="login-username"
                    type="text"
                    autoComplete="username"
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Enter your username"
                    className="mt-1.5 block min-h-[46px] w-full rounded-lg border border-line-strong bg-surface px-3.5 font-mono text-sm text-ink placeholder:font-sans placeholder:text-ink-muted/60 focus:border-navy focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="login-password" className="block text-xs font-medium text-ink">
                    Password
                  </label>
                  <PasswordInput
                    id="login-password"
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    wrapperClassName="mt-1.5"
                    className="block min-h-[46px] w-full rounded-lg border border-line-strong bg-surface px-3.5 text-sm text-ink placeholder:text-ink-muted/60 focus:border-navy focus:outline-none"
                  />
                </div>

                {error && (
                  <p
                    role="alert"
                    className="rounded-lg border border-blocked/25 bg-blocked-soft px-3.5 py-2.5 text-xs font-medium text-blocked"
                  >
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-lg bg-navy px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-navy-hover disabled:opacity-60"
                >
                  <LockKeyhole className="h-4 w-4" aria-hidden="true" />
                  {submitting ? 'Signing in…' : 'Sign In'}
                </button>
              </form>

              <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4 text-xs text-ink-muted">
                <button
                  type="button"
                  onClick={() => {
                    setView('register_user');
                    setError(null);
                  }}
                  className="font-medium text-navy hover:underline"
                >
                  {portalInfo.registerCta}
                </button>
                {portalMode === 'faculty' && (
                  <button
                    type="button"
                    onClick={() => {
                      setView('register_school');
                      setError(null);
                    }}
                    className="hover:text-ink hover:underline"
                  >
                    Register a school
                  </button>
                )}
              </div>
            </div>
          </section>
        )}

        {view === 'register_user' && (
          <section className="w-full overflow-hidden rounded-xl border border-line bg-surface shadow-sm">
            <div className="h-[3px] w-full bg-navy" aria-hidden="true" />
            <div className="p-6 sm:p-8">
              <div className="border-b border-line pb-5">
                <p className="font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-navy">
                  {fullDomainLabel}
                </p>
                <h2 className="mt-1.5 font-display text-2xl font-semibold text-ink">
                  {portalMode === 'student'
                    ? 'Student Registration'
                    : portalMode === 'applicants'
                      ? 'Applicant Registration'
                      : 'Faculty Registration'}
                </h2>
                <p className="mt-1.5 text-xs text-ink-muted">
                  Creating an account under <strong>{headerSchool?.schoolName ?? 'your school'}</strong>.
                </p>
              </div>

              <form onSubmit={handleUserRegisterSubmit} className="mt-5 space-y-4">
                <div>
                  <label htmlFor="usr-name" className="block text-xs font-medium text-ink">
                    Full name
                  </label>
                  <input
                    id="usr-name"
                    type="text"
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="mt-1 block min-h-[44px] w-full rounded-lg border border-line-strong bg-surface px-3.5 text-sm text-ink focus:border-navy focus:outline-none"
                  />
                </div>

                {portalMode === 'student' && (
                  <div>
                    <label htmlFor="usr-sno" className="block text-xs font-medium text-ink">
                      Student No. (optional)
                    </label>
                    <input
                      id="usr-sno"
                      type="text"
                      value={studentNumber}
                      onChange={(e) => setStudentNumber(e.target.value)}
                      placeholder="Matches posted grade sheets"
                      className="mt-1 block min-h-[44px] w-full rounded-lg border border-line-strong bg-surface px-3.5 font-mono text-sm text-ink focus:border-navy focus:outline-none"
                    />
                  </div>
                )}

                <div>
                  <label htmlFor="usr-username" className="block text-xs font-medium text-ink">
                    Unique username
                  </label>
                  <input
                    id="usr-username"
                    type="text"
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="mt-1 block min-h-[44px] w-full rounded-lg border border-line-strong bg-surface px-3.5 font-mono text-sm text-ink focus:border-navy focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="usr-pass" className="block text-xs font-medium text-ink">
                    Password
                  </label>
                  <PasswordInput
                    id="usr-pass"
                    autoComplete="new-password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 6 characters"
                    wrapperClassName="mt-1"
                    className="block min-h-[44px] w-full rounded-lg border border-line-strong bg-surface px-3.5 text-sm text-ink focus:border-navy focus:outline-none"
                  />
                </div>

                {error && (
                  <p role="alert" className="rounded-lg border border-blocked/25 bg-blocked-soft px-3.5 py-2.5 text-xs font-medium text-blocked">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-lg bg-navy px-4 text-sm font-semibold text-white hover:bg-navy-hover disabled:opacity-60"
                >
                  <UserPlus className="h-4 w-4" aria-hidden="true" />
                  {submitting ? 'Creating…' : 'Create Account'}
                </button>
              </form>

              <div className="mt-5 border-t border-line pt-4 text-center text-xs text-ink-muted">
                <button
                  type="button"
                  onClick={() => {
                    setView('login');
                    setError(null);
                  }}
                  className="font-medium text-navy hover:underline"
                >
                  Back to Sign In
                </button>
              </div>
            </div>
          </section>
        )}

        {view === 'register_school' && (
          <section className="w-full overflow-hidden rounded-xl border border-line bg-surface shadow-sm">
            <div className="h-[3px] w-full bg-navy" aria-hidden="true" />
            <div className="p-6 sm:p-8">
              <div className="border-b border-line pb-5">
                <p className="font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-navy">
                  educore.{sanitizeSchoolSlug(newSchoolSlug) || 'your-school'}
                </p>
                <h2 className="mt-1.5 font-display text-2xl font-semibold text-ink">
                  Register Your School
                </h2>
                <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
                  Launch dedicated <span className="font-mono">/student</span>,{' '}
                  <span className="font-mono">/faculty</span>, and{' '}
                  <span className="font-mono">/applicants</span> addresses under EduCore.
                </p>
              </div>

              <form onSubmit={handleSchoolRegisterSubmit} className="mt-5 space-y-3.5">
                <div>
                  <label htmlFor="reg-slug" className="block text-xs font-medium text-ink">
                    School domain handle
                  </label>
                  <div className="mt-1 flex min-h-[44px] items-center rounded-lg border border-line-strong bg-surface px-3 focus-within:border-navy">
                    <span className="select-none font-mono text-xs text-ink-muted">educore.</span>
                    <input
                      id="reg-slug"
                      type="text"
                      required
                      value={newSchoolSlug}
                      onChange={(e) => setNewSchoolSlug(e.target.value)}
                      placeholder="hhca"
                      className="w-full bg-transparent font-mono text-sm text-ink focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="reg-school-name" className="block text-xs font-medium text-ink">
                    Official school name
                  </label>
                  <input
                    id="reg-school-name"
                    type="text"
                    required
                    value={newSchoolName}
                    onChange={(e) => setNewSchoolName(e.target.value)}
                    placeholder="Holy Heart Christian Academy"
                    className="mt-1 block min-h-[44px] w-full rounded-lg border border-line-strong bg-surface px-3.5 text-sm text-ink focus:border-navy focus:outline-none"
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <input
                    type="text"
                    aria-label="Division"
                    value={newDivision}
                    onChange={(e) => setNewDivision(e.target.value)}
                    placeholder="Division (optional)"
                    className="min-h-[40px] w-full rounded-lg border border-line-strong bg-surface px-3 text-sm text-ink"
                  />
                  <input
                    type="text"
                    aria-label="School ID"
                    value={newSchoolId}
                    onChange={(e) => setNewSchoolId(e.target.value)}
                    placeholder="School ID (opt.)"
                    className="min-h-[40px] w-full rounded-lg border border-line-strong bg-surface px-3 font-mono text-sm text-ink"
                  />
                </div>

                <div className="space-y-3 border-t border-line pt-3.5">
                  <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-ink-muted">
                    School Admin Account
                  </p>
                  <input
                    type="text"
                    required
                    aria-label="Admin full name"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Admin full name"
                    className="min-h-[42px] w-full rounded-lg border border-line-strong bg-surface px-3.5 text-sm text-ink"
                  />
                  <div className="grid gap-3 sm:grid-cols-2">
                    <input
                      type="text"
                      required
                      aria-label="Admin username"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="Admin username"
                      className="min-h-[42px] w-full rounded-lg border border-line-strong bg-surface px-3 font-mono text-sm text-ink"
                    />
                    <PasswordInput
                      required
                      minLength={6}
                      aria-label="Admin password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Password (6+)"
                      className="min-h-[42px] w-full rounded-lg border border-line-strong bg-surface px-3 text-sm text-ink"
                    />
                  </div>
                </div>

                {error && (
                  <p role="alert" className="rounded-lg border border-blocked/25 bg-blocked-soft px-3.5 py-2.5 text-xs font-medium text-blocked">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-lg bg-navy px-4 text-sm font-semibold text-white hover:bg-navy-hover disabled:opacity-60"
                >
                  <Building2 className="h-4 w-4" aria-hidden="true" />
                  {submitting ? 'Creating portal…' : 'Create School Portal'}
                </button>
              </form>

              {hasAnySchools && !startInSchoolRegister && (
                <div className="mt-5 border-t border-line pt-4 text-center text-xs text-ink-muted">
                  <button
                    type="button"
                    onClick={() => {
                      setView('login');
                      setError(null);
                    }}
                    className="font-medium text-navy hover:underline"
                  >
                    Back to Sign In
                  </button>
                </div>
              )}
            </div>
          </section>
        )}
      </main>

      <footer className="border-t border-line bg-surface px-4 py-4 text-center text-xs text-ink-muted">
        {fullDomainLabel} · {headerTitle}
      </footer>
    </div>
  );
}
