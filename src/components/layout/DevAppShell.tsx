import { Link, useLocation } from 'react-router-dom';
import { Bell, ShieldCheck } from 'lucide-react';
import { buildNavigation, devNavItems, ROUTE_TITLES } from '../../data/navigation';
import { useAuth } from '../../features/auth/AuthContext';
import { useDeveloper } from '../../features/school/DeveloperContext';
import { useSchool } from '../../features/school/SchoolContext';
import { AppShell } from './AppShell';

/** Feeds the shared shell from the development/preview (browser-local) identity. */
export function DevAppShell() {
  const { pathname } = useLocation();
  const { settings, brandDomain, currentUser, isAdmin, unreadAnnouncementsCount, signOutSchool } = useSchool();
  const { hasPermission } = useAuth();
  const { registerHiddenClick } = useDeveloper();
  const isOnGradebook = pathname === '/gradebook';

  return (
    <AppShell
      brand={{ title: brandDomain, subtitle: settings.schoolName, logoUrl: settings.reportFormat.logoDataUrl || undefined, homeTo: '/' }}
      navigation={buildNavigation(
        devNavItems({ enableTemplates: settings.enableTemplates, unreadAnnouncements: unreadAnnouncementsCount }),
        hasPermission,
      )}
      pageTitle={ROUTE_TITLES[pathname] ?? 'Dashboard'}
      user={currentUser ? { name: currentUser.displayName, detail: `@${currentUser.username} · ${currentUser.role}` } : null}
      onSignOut={currentUser ? signOutSchool : undefined}
      headerActions={
        <>
          {isAdmin && (
            <Link
              to="/admin"
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-navy/35 bg-navy-soft/70 px-3 text-xs font-semibold text-navy transition-colors hover:border-navy hover:bg-navy hover:text-white"
              aria-label="Switch to Admin Dashboard"
            >
              <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">Switch to Admin</span>
            </Link>
          )}
          <Link
            to="/community"
            aria-label={unreadAnnouncementsCount > 0 ? `${unreadAnnouncementsCount} unread announcements` : 'Open School Hub'}
            className="relative inline-flex h-11 w-11 items-center justify-center rounded-md border border-line bg-surface text-ink-secondary transition-colors hover:bg-surface-muted hover:text-ink"
          >
            <Bell className="h-[18px] w-[18px]" aria-hidden="true" />
            {unreadAnnouncementsCount > 0 && (
              <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-navy" aria-hidden="true" />
            )}
          </Link>
          <Link
            to={isOnGradebook ? '/records' : '/gradebook'}
            className="inline-flex min-h-[44px] items-center justify-center whitespace-nowrap rounded-md bg-navy px-3 text-xs font-medium text-white transition-colors hover:bg-navy-hover sm:px-4"
          >
            {isOnGradebook ? 'Reports' : 'Gradebook'}
          </Link>
        </>
      }
      footer={
        <>
          <span onClick={registerHiddenClick} className="select-none">
            {brandDomain} · {settings.schoolName}
          </span>
          <span>
            {settings.activeSchoolYear} · {settings.activePeriod}
          </span>
        </>
      }
    />
  );
}
