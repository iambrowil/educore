import { Link, useParams } from 'react-router-dom';
import {
  ArrowRight,
  BookOpenCheck,
  GraduationCap,
  Moon,
  Sun,
  UserPlus,
} from 'lucide-react';
import { useDeveloper } from '../features/school/DeveloperContext';
import { sanitizeSchoolSlug, useSchool } from '../features/school/SchoolContext';
import { useTheme } from '../features/theme/ThemeContext';

export function PortalGatewayPage() {
  const { schoolSlug: routeSlug } = useParams<{ schoolSlug?: string }>();
  const { schools, activeSchool, siteDesign, getSchoolBySlug } = useSchool();
  const { registerHiddenClick } = useDeveloper();
  const { theme, toggleTheme } = useTheme();

  const normalizedRouteSlug = routeSlug ? sanitizeSchoolSlug(routeSlug) : null;
  const school =
    (normalizedRouteSlug ? getSchoolBySlug(normalizedRouteSlug) : null) ??
    activeSchool ??
    schools[0] ??
    null;

  // Per-school page design overrides global site hero design.
  const effectiveAccent = school?.pageDesign?.accent ?? siteDesign.defaultAccent;
  const effectiveEyebrow =
    school?.pageDesign?.heroEyebrow?.trim() ||
    siteDesign.heroEyebrow.trim() ||
    (school ? `${school.activeSchoolYear} · ${school.activePeriod}` : 'Official Portal');
  const effectiveHeadline =
    school?.pageDesign?.heroHeadline?.trim() ||
    siteDesign.heroHeadline.trim() ||
    'Select your access portal';
  const effectiveSubtitle =
    school?.pageDesign?.heroSubtitle?.trim() || siteDesign.heroSubtitle.trim() || '';
  const effectiveHeroImage =
    school?.pageDesign?.heroImageDataUrl !== undefined
      ? school.pageDesign.heroImageDataUrl
      : siteDesign.heroImageDataUrl;
  const showDirectory =
    schools.length > 1 &&
    siteDesign.showSchoolDirectoryOnLanding &&
    !school?.pageDesign?.hideSchoolDirectory;

  const domainLabel = school ? `educore.${school.schoolSlug}` : 'educore.school';
  const schoolTitle = school ? school.schoolName : 'EduCore School Portal';
  const subtitle = school
    ? [school.reportFormat.headerLine2, school.reportFormat.divisionLine]
        .filter(Boolean)
        .join(' · ')
    : 'Education that Works · Official School Portal';

  const prefix = school ? `/s/${school.schoolSlug}` : '';

  const portals = [
    {
      title: 'Student Access',
      subtitle: 'View posted grades, school memos, and private faculty messages.',
      path: `${prefix}/student`,
      routeLabel: `${domainLabel}/student`,
      icon: GraduationCap,
    },
    {
      title: 'Faculty Access',
      subtitle: 'Sign in for teachers, advisers, academic coordinators, and school admins.',
      path: `${prefix}/faculty`,
      routeLabel: `${domainLabel}/faculty`,
      icon: BookOpenCheck,
    },
    {
      title: 'Applicant Access',
      subtitle: 'Submit your admission application and track review status online.',
      path: `${prefix}/applicants`,
      routeLabel: `${domainLabel}/applicants`,
      icon: UserPlus,
    },
  ];

  return (
    <div
      data-accent={effectiveAccent}
      className="flex min-h-dvh w-full flex-col bg-canvas text-ink"
    >
      {/* Official Institutional Header */}
      <header className="relative w-full border-b border-line bg-surface">
        <div className="h-[3px] w-full bg-navy" aria-hidden="true" />
        <div className="mx-auto flex w-full max-w-[1080px] items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3.5">
            {school?.reportFormat.logoDataUrl ? (
              <img
                src={school.reportFormat.logoDataUrl}
                alt={schoolTitle}
                className="h-12 w-12 shrink-0 rounded-full border border-gold/50 object-cover sm:h-14 sm:w-14"
              />
            ) : (
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-gold/60 bg-navy font-display text-lg font-bold text-white shadow-xs sm:h-14 sm:w-14 sm:text-xl">
                {school ? school.schoolName.charAt(0).toUpperCase() : 'E'}
              </span>
            )}
            <div className="min-w-0">
              {school?.reportFormat.headerLine1 && (
                <p className="hidden truncate text-[10px] font-medium uppercase tracking-[0.16em] text-ink-muted sm:block">
                  {school.reportFormat.headerLine1}
                </p>
              )}
              <h1 className="truncate font-display text-lg font-semibold leading-tight text-ink sm:text-[22px]">
                {schoolTitle}
              </h1>
              <p className="truncate text-xs text-ink-secondary">
                {subtitle}
                <span className="mx-1.5 text-gold">•</span>
                <span className="font-mono text-[11px] font-medium text-navy">{domainLabel}</span>
              </p>
            </div>
          </div>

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

      {/* Customizable Hero & Portal Entrance */}
      <main className="mx-auto flex w-full max-w-[980px] flex-1 flex-col justify-center px-4 py-12 sm:px-6 sm:py-16">
        {effectiveHeroImage ? (
          <div className="relative mx-auto w-full overflow-hidden rounded-2xl border border-line bg-surface px-6 py-12 text-center shadow-xs sm:px-10 sm:py-14">
            <img
              src={effectiveHeroImage}
              alt=""
              aria-hidden="true"
              className="absolute inset-0 h-full w-full object-cover opacity-25"
            />
            <div
              className="absolute inset-0 bg-gradient-to-b from-canvas/55 via-canvas/75 to-canvas/90"
              aria-hidden="true"
            />
            <div className="relative z-10 mx-auto max-w-xl">
              <p className="font-mono text-[11px] font-medium uppercase tracking-[0.18em] text-navy">
                {effectiveEyebrow}
              </p>
              <h2 className="mt-2 font-display text-3xl font-semibold tracking-tight text-ink sm:text-[40px] sm:leading-[1.12]">
                {effectiveHeadline}
              </h2>
              {effectiveSubtitle && (
                <p className="mx-auto mt-3 max-w-lg text-sm leading-relaxed text-ink-secondary">
                  {effectiveSubtitle}
                </p>
              )}
              <div className="mx-auto mt-4 h-[2px] w-14 bg-gold/75" aria-hidden="true" />
            </div>
          </div>
        ) : (
          <div className="mx-auto max-w-xl text-center">
            <p className="font-mono text-[11px] font-medium uppercase tracking-[0.18em] text-navy">
              {effectiveEyebrow}
            </p>
            <h2 className="mt-2 font-display text-3xl font-semibold tracking-tight text-ink sm:text-[40px] sm:leading-[1.12]">
              {effectiveHeadline}
            </h2>
            {effectiveSubtitle && (
              <p className="mx-auto mt-3 max-w-lg text-sm leading-relaxed text-ink-secondary">
                {effectiveSubtitle}
              </p>
            )}
            <div className="mx-auto mt-4 h-[2px] w-14 bg-gold/75" aria-hidden="true" />
          </div>
        )}

        <section
          aria-label="Portal access links"
          className="mt-10 grid gap-5 sm:grid-cols-3"
        >
          {portals.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.path}
                to={item.path}
                className="group relative flex min-h-[210px] flex-col justify-between overflow-hidden rounded-xl border border-line bg-surface p-6 shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:border-navy/50 hover:shadow-md"
              >
                <div className="h-[2px] w-8 bg-gold/70 transition-all duration-200 group-hover:w-14 group-hover:bg-navy" />

                <div className="mt-4">
                  <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-navy-soft text-navy transition-colors group-hover:bg-navy group-hover:text-white">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <h3 className="mt-4 font-display text-xl font-semibold text-ink group-hover:text-navy">
                    {item.title}
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-ink-secondary">
                    {item.subtitle}
                  </p>
                </div>

                <div className="mt-6 flex items-center justify-between border-t border-line pt-3.5 text-xs">
                  <span className="truncate font-mono text-[11px] text-ink-muted">
                    {item.routeLabel}
                  </span>
                  <ArrowRight
                    className="h-4 w-4 shrink-0 text-navy transition-transform duration-150 group-hover:translate-x-1"
                    aria-hidden="true"
                  />
                </div>
              </Link>
            );
          })}
        </section>

        <div className="mt-10 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs text-ink-muted">
          <Link
            to="/register-school"
            className="font-medium text-navy underline-offset-4 hover:underline"
          >
            Register a new school under educore.school
          </Link>
          {showDirectory && (
            <div className="flex flex-wrap items-center gap-2">
              <span>Schools:</span>
              {schools.map((s) => (
                <Link
                  key={s.id}
                  to={`/s/${s.schoolSlug}`}
                  className="font-mono text-[11px] text-ink-secondary hover:text-navy hover:underline"
                >
                  educore.{s.schoolSlug}
                </Link>
              ))}
            </div>
          )}
        </div>
      </main>

      <footer className="border-t border-line bg-surface px-4 py-4 text-center text-xs text-ink-muted">
        <span onClick={registerHiddenClick} className="select-none">
          {domainLabel} · {schoolTitle}
          {siteDesign.footerTagline.trim() ? ` · ${siteDesign.footerTagline.trim()}` : ''}
        </span>
      </footer>
    </div>
  );
}
