import { Link, useLocation } from 'react-router-dom';
import { Bell, Menu, Moon, ShieldCheck, Sun } from 'lucide-react';
import { ROUTE_BREADCRUMBS } from '../../data/navigation';
import { useSchool } from '../../features/school/SchoolContext';
import { useTheme } from '../../features/theme/ThemeContext';

interface TopHeaderProps {
  onOpenMobileMenu: () => void;
}

export function TopHeader({ onOpenMobileMenu }: TopHeaderProps) {
  const { pathname } = useLocation();
  const { brandDomain, isAdmin, unreadAnnouncementsCount } = useSchool();
  const { theme, toggleTheme } = useTheme();

  const crumb = ROUTE_BREADCRUMBS[pathname] ?? {
    section: brandDomain,
    page: 'Dashboard',
  };

  const isOnGradebook = pathname === '/gradebook';

  return (
    <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-3 border-b border-line bg-surface/95 px-4 backdrop-blur-sm sm:px-6 lg:px-8 print:hidden">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-ink-secondary transition-colors hover:bg-surface-muted hover:text-ink lg:hidden"
          aria-label="Open navigation menu"
        >
          <Menu className="h-5 w-5" aria-hidden="true" />
        </button>

        <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-2 text-sm">
          <span className="hidden truncate whitespace-nowrap font-mono text-xs text-ink-muted sm:inline">
            {brandDomain}
          </span>
          <span className="hidden text-ink-muted/60 sm:inline" aria-hidden="true">
            /
          </span>
          <span className="truncate whitespace-nowrap font-medium text-ink">
            {crumb.page}
          </span>
        </nav>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        {isAdmin && (
          <Link
            to="/admin"
            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-navy/35 bg-navy-soft/70 px-3 text-xs font-semibold text-navy transition-colors duration-150 hover:border-navy hover:bg-navy hover:text-white"
            aria-label="Switch to Admin Dashboard"
          >
            <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">Switch to Admin</span>
            <span className="sm:hidden">Admin</span>
          </Link>
        )}

        <Link
          to="/community"
          aria-label={
            unreadAnnouncementsCount > 0
              ? `${unreadAnnouncementsCount} unread announcements`
              : 'Open School Hub'
          }
          className="relative inline-flex h-10 w-10 items-center justify-center rounded-md border border-line bg-surface text-ink-secondary transition-colors hover:bg-surface-muted hover:text-ink"
        >
          <Bell className="h-[18px] w-[18px]" aria-hidden="true" />
          {unreadAnnouncementsCount > 0 && (
            <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-navy" aria-hidden="true" />
          )}
        </Link>

        <button
          type="button"
          onClick={toggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
          className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-line bg-surface text-ink-secondary transition-colors hover:bg-surface-muted hover:text-ink"
        >
          {theme === 'dark' ? (
            <Sun className="h-[18px] w-[18px]" aria-hidden="true" />
          ) : (
            <Moon className="h-[18px] w-[18px]" aria-hidden="true" />
          )}
        </button>

        <Link
          to={isOnGradebook ? '/records' : '/gradebook'}
          className="inline-flex min-h-[40px] items-center justify-center whitespace-nowrap rounded-md bg-navy px-3.5 py-2 text-xs font-medium text-white transition-colors duration-150 hover:bg-navy-hover sm:px-4"
        >
          {isOnGradebook ? 'Reports' : 'Gradebook'}
        </Link>
      </div>
    </header>
  );
}
