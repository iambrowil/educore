import type { ReactNode } from 'react';
import { Menu, Moon, Sun } from 'lucide-react';
import { useTheme } from '../../features/theme/ThemeContext';

interface TopHeaderProps {
  sectionLabel: string;
  pageTitle: string;
  menuOpen: boolean;
  onOpenMobileMenu: () => void;
  actions?: ReactNode;
}

export function TopHeader({ sectionLabel, pageTitle, menuOpen, onOpenMobileMenu, actions }: TopHeaderProps) {
  const { theme, toggleTheme } = useTheme();

  return (
    <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-3 border-b border-line bg-surface/95 px-4 backdrop-blur-sm sm:px-6 lg:px-8 print:hidden">
      <div className="flex min-w-0 items-center gap-2 sm:gap-3">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="-ml-2 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-ink-secondary transition-colors hover:bg-surface-muted hover:text-ink lg:hidden"
          aria-label="Open navigation menu"
          aria-haspopup="dialog"
          aria-expanded={menuOpen}
        >
          <Menu className="h-5 w-5" aria-hidden="true" />
        </button>

        <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-2 text-sm">
          <span className="hidden max-w-[16rem] truncate text-ink-muted md:inline">{sectionLabel}</span>
          <span className="hidden text-ink-muted/60 md:inline" aria-hidden="true">
            /
          </span>
          <span className="truncate font-medium text-ink" aria-current="page">{pageTitle}</span>
        </nav>
      </div>

      <div className="flex min-w-0 shrink-0 items-center gap-1.5 sm:gap-2">
        {actions && <div className="flex max-w-[42vw] items-center gap-1.5 overflow-x-auto sm:max-w-none sm:gap-2">{actions}</div>}
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
          className="inline-flex h-11 w-11 items-center justify-center rounded-md border border-line bg-surface text-ink-secondary transition-colors hover:bg-surface-muted hover:text-ink"
        >
          {theme === 'dark' ? (
            <Sun className="h-[18px] w-[18px]" aria-hidden="true" />
          ) : (
            <Moon className="h-[18px] w-[18px]" aria-hidden="true" />
          )}
        </button>
      </div>
    </header>
  );
}
