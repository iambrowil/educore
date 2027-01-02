import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BookOpenCheck,
  FileDown,
  Megaphone,
  MessageSquareText,
  Pin,
  UserRound,
} from 'lucide-react';
import { PageHeader } from '../components/ui/PageHeader';
import { useSchool } from '../features/school/SchoolContext';

export function OverviewPage() {
  const {
    settings,
    brandDomain,
    currentUser,
    announcements,
    unreadAnnouncementsCount,
    chatMessages,
  } = useSchool();

  const subjects = currentUser?.subjectsHandled ?? [];
  const latestAnnouncements = useMemo(
    () =>
      [...announcements]
        .sort((a, b) => {
          if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
          return b.createdAt.localeCompare(a.createdAt);
        })
        .slice(0, 3),
    [announcements],
  );

  const greeting = currentUser?.displayName || 'Welcome';

  return (
    <div className="space-y-8">
      <PageHeader
        kicker={`${brandDomain} · ${settings.schoolName}`}
        title={`Welcome back, ${greeting}`}
        description={`Here is your school workspace for ${settings.activeSchoolYear} (${settings.activePeriod}).`}
        action={
          <Link
            to="/records"
            className="inline-flex min-h-[44px] items-center justify-center gap-2 whitespace-nowrap rounded-md bg-navy px-5 py-2.5 text-sm font-medium text-white transition-colors duration-150 hover:bg-navy-hover"
          >
            View Official Records
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        }
      />

      <section aria-label="Workspace overview">
        <div className="grid grid-cols-2 divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface sm:grid-cols-4 sm:divide-x sm:divide-y-0">
          <Link to="/academic" className="group p-5 transition-colors hover:bg-surface-muted/60">
            <p className="text-xs font-medium text-ink-muted">Subjects Assigned</p>
            <p className="mt-1.5 font-display text-2xl font-semibold text-ink tabular-nums group-hover:text-navy">
              {subjects.length}
            </p>
            <p className="mt-1 text-xs text-ink-secondary">View assignments</p>
          </Link>
          <Link to="/community" className="group p-5 transition-colors hover:bg-surface-muted/60">
            <p className="text-xs font-medium text-ink-muted">Unread Announcements</p>
            <p className="mt-1.5 font-display text-2xl font-semibold text-ink tabular-nums group-hover:text-navy">
              {unreadAnnouncementsCount}
            </p>
            <p className="mt-1 text-xs text-ink-secondary">Open School Hub</p>
          </Link>
          <Link to="/community" className="group p-5 transition-colors hover:bg-surface-muted/60">
            <p className="text-xs font-medium text-ink-muted">Messages</p>
            <p className="mt-1.5 font-display text-2xl font-semibold text-ink tabular-nums group-hover:text-navy">
              {chatMessages.length}
            </p>
            <p className="mt-1 text-xs text-ink-secondary">View conversations</p>
          </Link>
          <div className="p-5">
            <p className="text-xs font-medium text-ink-muted">Current Period</p>
            <p className="mt-1.5 font-display text-lg font-semibold text-ink">
              {settings.activePeriod}
            </p>
            <p className="mt-1 text-xs text-ink-secondary">{settings.activeSchoolYear}</p>
          </div>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-[1.25fr_0.95fr]">
        <section className="overflow-hidden rounded-lg border border-line bg-surface">
          <div className="flex items-center justify-between border-b border-line px-5 py-4">
            <h2 className="text-sm font-semibold text-ink">My Subjects Handled</h2>
            <Link to="/academic" className="text-xs font-medium text-navy hover:underline">
              View assignments
            </Link>
          </div>

          {subjects.length === 0 ? (
            <div className="px-5 py-8 text-sm text-ink-secondary">
              <p className="font-medium text-ink">No subjects assigned yet</p>
              <p className="mt-1 text-xs text-ink-muted">
                Ask your school admin to review your subject and class assignments in School Operations.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-line">
              {subjects.map((sub) => (
                <li key={sub.id}>
                  <Link
                    to="/academic"
                    className="flex items-center justify-between gap-3 px-5 py-3.5 text-sm transition-colors hover:bg-surface-muted/60"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-ink">{sub.subjectName}</p>
                      <p className="truncate text-xs text-ink-muted">
                        {sub.gradeLevel} · {sub.sectionName}
                      </p>
                    </div>
                    <ArrowRight className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="overflow-hidden rounded-lg border border-line bg-surface">
          <div className="flex items-center justify-between border-b border-line px-5 py-4">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-ink">
              <Megaphone className="h-4 w-4 text-navy" aria-hidden="true" />
              Latest Announcements
            </h2>
            <Link to="/community" className="text-xs font-medium text-navy hover:underline">
              Open hub
            </Link>
          </div>

          {latestAnnouncements.length === 0 ? (
            <div className="px-5 py-8 text-sm text-ink-secondary">
              <p className="font-medium text-ink">All quiet for now</p>
              <p className="mt-1 text-xs text-ink-muted">
                School announcements and reminders will appear here when published.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-line">
              {latestAnnouncements.map((item) => (
                <li key={item.id} className="px-5 py-3.5">
                  <div className="flex items-center gap-1.5">
                    {item.isPinned && <Pin className="h-3 w-3 shrink-0 text-navy" aria-hidden="true" />}
                    <p className="truncate text-sm font-medium text-ink">{item.title}</p>
                  </div>
                  <p className="mt-1 line-clamp-2 text-xs text-ink-secondary">{item.body}</p>
                  <p className="mt-1 text-[11px] text-ink-muted">{item.authorName}</p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <div className="grid gap-6 lg:grid-cols-[0.95fr_1.25fr]">
        <section className="rounded-lg border border-line bg-surface p-5">
          <h2 className="text-sm font-semibold text-ink">Easy Access</h2>
          <div className="mt-3 grid grid-cols-2 gap-2.5">
            <Link
              to="/records"
              className="flex min-h-[76px] flex-col justify-between rounded-md border border-line p-3 text-xs font-medium text-ink transition-colors hover:border-navy/50 hover:bg-surface-muted/50"
            >
              <FileDown className="h-4 w-4 text-navy" aria-hidden="true" />
              <span>Official Records</span>
            </Link>
            <Link
              to="/academic"
              className="flex min-h-[76px] flex-col justify-between rounded-md border border-line p-3 text-xs font-medium text-ink transition-colors hover:border-navy/50 hover:bg-surface-muted/50"
            >
              <BookOpenCheck className="h-4 w-4 text-navy" aria-hidden="true" />
              <span>School Operations</span>
            </Link>
            <Link
              to="/community"
              className="flex min-h-[76px] flex-col justify-between rounded-md border border-line p-3 text-xs font-medium text-ink transition-colors hover:border-navy/50 hover:bg-surface-muted/50"
            >
              <MessageSquareText className="h-4 w-4 text-navy" aria-hidden="true" />
              <span>School Hub</span>
            </Link>
            <Link
              to="/account"
              className="flex min-h-[76px] flex-col justify-between rounded-md border border-line p-3 text-xs font-medium text-ink transition-colors hover:border-navy/50 hover:bg-surface-muted/50"
            >
              <UserRound className="h-4 w-4 text-navy" aria-hidden="true" />
              <span>Account &amp; Settings</span>
            </Link>
          </div>
        </section>

        <section className="rounded-lg border border-line bg-surface p-5">
          <h2 className="text-sm font-semibold text-ink">Grade-record workflow</h2>
          <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
            Grade calculations remain in the teacher’s official ECR. EduCore is for filing,
            reviewing, consolidating, and releasing teacher-issued records—not calculating or
            transmuting grades.
          </p>
          <Link to="/records" className="mt-4 inline-flex items-center gap-2 text-xs font-semibold text-navy hover:underline">
            View available official records
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </section>
      </div>
    </div>
  );
}
