import { useEffect, useState, type ReactNode } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import type { NavGroup } from '../../data/navigation';
import { Sidebar } from './Sidebar';
import { TopHeader } from './TopHeader';
import type { ShellBrand, ShellUser } from './shellTypes';

const SIDEBAR_PREF_KEY = 'educore_sidebar_collapsed';

export interface AppShellProps {
  brand: ShellBrand;
  navigation: NavGroup[];
  pageTitle: string;
  user?: ShellUser | null;
  onSignOut?: () => void;
  headerActions?: ReactNode;
  footer?: ReactNode;
}

/** The single authenticated staff layout. It renders what it is given and decides no access. */
export function AppShell({ brand, navigation, pageTitle, user, onSignOut, headerActions, footer }: AppShellProps) {
  const { pathname } = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(SIDEBAR_PREF_KEY) === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(SIDEBAR_PREF_KEY, String(collapsed));
    } catch {
      // Ignore storage errors in restricted contexts
    }
  }, [collapsed]);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  const sidebarProps = { brand, navigation, user, onSignOut };

  return (
    <div className="flex min-h-dvh w-full bg-canvas text-ink print:block">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-surface focus:px-4 focus:py-3 focus:text-sm focus:font-semibold focus:shadow-lg"
      >
        Skip to content
      </a>

      <Sidebar
        {...sidebarProps}
        collapsed={collapsed}
        onToggleCollapse={() => setCollapsed((prev) => !prev)}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <TopHeader
          sectionLabel={brand.title}
          pageTitle={pageTitle}
          menuOpen={mobileOpen}
          onOpenMobileMenu={() => setMobileOpen(true)}
          actions={headerActions}
        />

        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto w-full max-w-[1440px] flex-1 px-3 py-5 outline-none sm:px-5 sm:py-7 xl:px-8 xl:py-8"
        >
          <Outlet />
        </main>

        {footer && (
          <footer className="mt-auto border-t border-line bg-surface px-3 py-4 sm:px-5 xl:px-8 print:hidden">
            <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-1 text-xs leading-relaxed text-ink-muted sm:flex-row sm:items-center sm:justify-between">
              {footer}
            </div>
          </footer>
        )}
      </div>
    </div>
  );
}
