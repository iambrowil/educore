import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BookOpenCheck,
  FileDown,
  FileSpreadsheet,
  Megaphone,
  MessageSquareText,
  Pin,
  UserRound,
} from 'lucide-react';
import { PageHeader } from '../components/ui/PageHeader';
import { useSchool } from '../features/school/SchoolContext';
import { SNAPSHOTS_STORAGE_KEY, type StoredGradeSnapshot } from './GradebookPage';

function readSnapshots(): StoredGradeSnapshot[] {
  try {
    const raw = window.localStorage.getItem(SNAPSHOTS_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as StoredGradeSnapshot[]) : [];
  } catch {
    return [];
  }
}

export function OverviewPage() {
  const {
    settings,
    brandDomain,
    currentUser,
    announcements,
    unreadAnnouncementsCount,
    chatMessages,
  } = useSchool();

  const snapshots = useMemo(() => readSnapshots(), []);
  const draftCount = snapshots.filter((s) => s.result_status === 'draft').length;
  const finalizedCount = snapshots.filter((s) => s.result_status !== 'draft').length;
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

  const recentSnapshots = useMemo(
    () => [...snapshots].sort((a, b) => b.saved_at.localeCompare(a.saved_at)).slice(0, 4),
    [snapshots],
  );

  const greeting = currentUser?.displayName || 'Welcome';

  return (
    <div className="space-y-8">
      <PageHeader
        kicker={`${brandDomain} · ${settings.schoolName}`}
        title={`Welcome back, ${greeting}`}
        description={`Here is your quick rundown for ${settings.activeSchoolYear} (${settings.activePeriod}).`}
        action={
          <Link
            to="/gradebook"
            className="inline-flex min-h-[44px] items-center justify-center gap-2 whitespace-nowrap rounded-md bg-navy px-5 py-2.5 text-sm font-medium text-white transition-colors duration-150 hover:bg-navy-hover"
          >
            Open Gradebook
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        }
      />

      {/* Quick Rundown Strip (every tile is a 1-tap shortcut) */}
      <section aria-label="Today's rundown">
        <div className="grid grid-cols-2 divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface sm:grid-cols-4 sm:divide-x sm:divide-y-0">
          <Link
            to="/gradebook"
            className="group p-5 transition-colors hover:bg-surface-muted/60"
          >
            <p className="text-xs font-medium text-ink-muted">Subjects Handled</p>
            <p className="mt-1.5 font-display text-2xl font-semibold text-ink tabular-nums group-hover:text-navy">
              {subjects.length}
            </p>
            <p className="mt-1 text-xs text-ink-secondary">Open gradebook</p>
          </Link>

          <Link
            to="/records"
            className="group p-5 transition-colors hover:bg-surface-muted/60"
          >
            <p className="text-xs font-medium text-ink-muted">Draft Grades</p>
            <p className="mt-1.5 font-display text-2xl font-semibold text-ink tabular-nums group-hover:text-navy">
              {draftCount}
            </p>
            <p className="mt-1 text-xs text-ink-secondary">Ready to review</p>
          </Link>

          <Link
            to="/records"
            className="group p-5 transition-colors hover:bg-surface-muted/60"
          >
            <p className="text-xs font-medium text-ink-muted">Finalized Records</p>
            <p className="mt-1.5 font-display text-2xl font-semibold text-ink tabular-nums group-hover:text-navy">
              {finalizedCount}
            </p>
            <p className="mt-1 text-xs text-ink-secondary">Export PDF &amp; Excel</p>
          </Link>

          <Link
            to="/community"
            className="group p-5 transition-colors hover:bg-surface-muted/60"
          >
            <p className="text-xs font-medium text-ink-muted">Unread Memos</p>
            <p className="mt-1.5 font-display text-2xl font-semibold text-ink tabular-nums group-hover:text-navy">
              {unreadAnnouncementsCount}
            </p>
            <p className="mt-1 text-xs text-ink-secondary">
              {chatMessages.length} chat messages
            </p>
          </Link>
        </div>
      </section>

      {/* Main Two-Column Rundown */}
      <div className="grid gap-6 lg:grid-cols-[1.25fr_0.95fr]">
        {/* Subjects Handled */}
        <section className="overflow-hidden rounded-lg border border-line bg-surface">
          <div className="flex items-center justify-between border-b border-line px-5 py-4">
            <h2 className="text-sm font-semibold text-ink">My Subjects Handled</h2>
            <Link to="/gradebook" className="text-xs font-medium text-navy hover:underline">
              Open gradebook
            </Link>
          </div>

          {subjects.length === 0 ? (
            <div className="px-5 py-8 text-sm text-ink-secondary">
              <p className="font-medium text-ink">No subjects assigned yet</p>
              <p className="mt-1 text-xs text-ink-muted">
                Ask your school admin to add your subjects inside Admin Studio, or start entering
                grades directly in the{' '}
                <Link to="/gradebook" className="font-medium text-navy hover:underline">
                  Gradebook
                </Link>
                .
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-line">
              {subjects.map((sub) => {
                const label = `${sub.subjectName} · ${sub.gradeLevel} — ${sub.sectionName}`;
                return (
                  <li key={sub.id}>
                    <Link
                      to={`/gradebook?subject=${encodeURIComponent(label)}`}
                      className="flex items-center justify-between gap-3 px-5 py-3.5 text-sm transition-colors hover:bg-surface-muted/60"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium text-ink">{sub.subjectName}</p>
                        <p className="truncate text-xs text-ink-muted">
                          {sub.gradeLevel} · {sub.sectionName}
                        </p>
                      </div>
                      <ArrowRight
                        className="h-4 w-4 shrink-0 text-ink-muted"
                        aria-hidden="true"
                      />
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Latest Announcements */}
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
                School memos and reminders will show up here as soon as someone posts in{' '}
                <Link to="/community" className="font-medium text-navy hover:underline">
                  School Hub
                </Link>
                .
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-line">
              {latestAnnouncements.map((item) => (
                <li key={item.id} className="px-5 py-3.5">
                  <div className="flex items-center gap-1.5">
                    {item.isPinned && (
                      <Pin className="h-3 w-3 shrink-0 text-navy" aria-hidden="true" />
                    )}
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

      {/* Quick Links & Recent Saved Records */}
      <div className="grid gap-6 lg:grid-cols-[0.95fr_1.25fr]">
        <section className="rounded-lg border border-line bg-surface p-5">
          <h2 className="text-sm font-semibold text-ink">Easy Access</h2>
          <div className="mt-3 grid grid-cols-2 gap-2.5">
            <Link
              to="/gradebook"
              className="flex min-h-[76px] flex-col justify-between rounded-md border border-line p-3 text-xs font-medium text-ink transition-colors hover:border-navy/50 hover:bg-surface-muted/50"
            >
              <BookOpenCheck className="h-4 w-4 text-navy" aria-hidden="true" />
              <span>Enter Grades</span>
            </Link>
            <Link
              to="/records"
              className="flex min-h-[76px] flex-col justify-between rounded-md border border-line p-3 text-xs font-medium text-ink transition-colors hover:border-navy/50 hover:bg-surface-muted/50"
            >
              <FileDown className="h-4 w-4 text-navy" aria-hidden="true" />
              <span>PDF &amp; Excel Reports</span>
            </Link>
            <Link
              to="/community"
              className="flex min-h-[76px] flex-col justify-between rounded-md border border-line p-3 text-xs font-medium text-ink transition-colors hover:border-navy/50 hover:bg-surface-muted/50"
            >
              <MessageSquareText className="h-4 w-4 text-navy" aria-hidden="true" />
              <span>School Chat</span>
            </Link>
            <Link
              to="/account"
              className="flex min-h-[76px] flex-col justify-between rounded-md border border-line p-3 text-xs font-medium text-ink transition-colors hover:border-navy/50 hover:bg-surface-muted/50"
            >
              <UserRound className="h-4 w-4 text-navy" aria-hidden="true" />
              <span>Edit Profile</span>
            </Link>
          </div>
          {settings.enableTemplates && (
            <Link
              to="/templates"
              className="mt-2.5 flex min-h-[42px] items-center justify-between rounded-md border border-line px-3 text-xs font-medium text-ink-secondary transition-colors hover:bg-surface-muted hover:text-ink"
            >
              <span className="flex items-center gap-2">
                <FileSpreadsheet className="h-4 w-4 text-navy" aria-hidden="true" />
                Inspect Excel Template
              </span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          )}
        </section>

        <section className="overflow-hidden rounded-lg border border-line bg-surface">
          <div className="flex items-center justify-between border-b border-line px-5 py-4">
            <h2 className="text-sm font-semibold text-ink">Recent Saved Grades</h2>
            <Link to="/records" className="text-xs font-medium text-navy hover:underline">
              Download reports
            </Link>
          </div>

          {recentSnapshots.length === 0 ? (
            <div className="px-5 py-8 text-sm text-ink-secondary">
              <p className="font-medium text-ink">No saved grade records yet</p>
              <p className="mt-1 text-xs text-ink-muted">
                Save a draft or finalize grades in the Gradebook to generate downloadable PDF and
                Excel reports.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-line">
              {recentSnapshots.map((snap) => (
                <li
                  key={snap.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium text-ink">{snap.student_label}</p>
                    <p className="truncate text-xs text-ink-muted">{snap.offering_label}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span
                      className={`text-xs font-medium capitalize ${
                        snap.result_status === 'draft' ? 'text-review' : 'text-verified'
                      }`}
                    >
                      {snap.result_status}
                    </span>
                    <span className="w-10 text-right font-display text-base font-semibold text-ink tabular-nums">
                      {snap.result.final_numeric_grade ?? '—'}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
