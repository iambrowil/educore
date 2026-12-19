import { Link, useLocation } from 'react-router-dom';
import { Menu } from 'lucide-react';
import { ROUTE_BREADCRUMBS } from '../../data/navigation';

interface TopHeaderProps {
  onOpenMobileMenu: () => void;
}

export function TopHeader({ onOpenMobileMenu }: TopHeaderProps) {
  const { pathname } = useLocation();
  const crumb = ROUTE_BREADCRUMBS[pathname] ?? {
    section: 'EduCore',
    page: 'Dashboard',
  };

  const isOnGradebook = pathname === '/gradebook';

  return (
    <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-4 border-b border-line bg-surface/95 px-4 backdrop-blur-sm sm:px-6 lg:px-8 print:hidden">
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
          <span className="hidden truncate whitespace-nowrap text-ink-muted sm:inline">
            {crumb.section}
          </span>
          <span className="hidden text-ink-muted/60 sm:inline" aria-hidden="true">
            /
          </span>
          <span className="truncate whitespace-nowrap font-medium text-ink">
            {crumb.page}
          </span>
        </nav>
      </div>

      <div className="flex shrink-0 items-center gap-3">
        <Link
          to={isOnGradebook ? '/records' : '/gradebook'}
          className="inline-flex min-h-[40px] items-center justify-center whitespace-nowrap rounded-md bg-navy px-4 py-2 text-xs font-medium text-white transition-colors duration-150 hover:bg-navy-hover"
        >
          {isOnGradebook ? 'Records & Reports' : 'Open Gradebook'}
        </Link>
      </div>
    </header>
  );
}
