import { useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { useDeveloper } from '../../features/school/DeveloperContext';
import { useSchool } from '../../features/school/SchoolContext';
import { Sidebar } from './Sidebar';
import { TopHeader } from './TopHeader';

const SIDEBAR_PREF_KEY = 'educore_sidebar_collapsed';

export function AppShell() {
  const { pathname } = useLocation();
  const { settings, brandDomain } = useSchool();
  const { registerHiddenClick } = useDeveloper();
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

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && mobileOpen) {
        setMobileOpen(false);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileOpen]);

  return (
    <div className="flex min-h-dvh w-full bg-canvas text-ink">
      <Sidebar
        collapsed={collapsed}
        onToggleCollapse={() => setCollapsed((prev) => !prev)}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <TopHeader onOpenMobileMenu={() => setMobileOpen(true)} />

        <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-6 sm:px-6 sm:py-8 lg:px-10">
          <Outlet />
        </main>

        <footer className="mt-auto border-t border-line bg-surface px-4 py-4 sm:px-6 lg:px-10 print:hidden">
          <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-1 text-xs text-ink-muted sm:flex-row sm:items-center sm:justify-between">
            <span onClick={registerHiddenClick} className="select-none">
              {brandDomain} · {settings.schoolName}
            </span>
            <span>
              {settings.activeSchoolYear} · {settings.activePeriod}
            </span>
          </div>
        </footer>
      </div>
    </div>
  );
}
