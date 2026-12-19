import { NavLink } from 'react-router-dom';
import {
  BookOpenCheck,
  Database,
  FileSpreadsheet,
  FolderKanban,
  Layers,
  LayoutGrid,
  ListChecks,
  Network,
  PanelLeftClose,
  PanelLeftOpen,
  Scale,
  ShieldCheck,
  UserRound,
  X,
} from 'lucide-react';
import { NAVIGATION_GROUPS, type NavItemConfig } from '../../data/navigation';
import { useAuth } from '../../features/auth/AuthContext';

interface SidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

function renderNavIcon(iconKey: NavItemConfig['iconKey']) {
  const iconClass = 'h-[18px] w-[18px] shrink-0';
  switch (iconKey) {
    case 'overview':
      return <LayoutGrid className={iconClass} aria-hidden="true" />;
    case 'architecture':
      return <Network className={iconClass} aria-hidden="true" />;
    case 'database':
      return <Database className={iconClass} aria-hidden="true" />;
    case 'policy':
      return <Scale className={iconClass} aria-hidden="true" />;
    case 'roadmap':
      return <ListChecks className={iconClass} aria-hidden="true" />;
    case 'academic':
      return <Layers className={iconClass} aria-hidden="true" />;
    case 'templates':
      return <FileSpreadsheet className={iconClass} aria-hidden="true" />;
    case 'gradebook':
      return <BookOpenCheck className={iconClass} aria-hidden="true" />;
    case 'records':
      return <FolderKanban className={iconClass} aria-hidden="true" />;
    case 'access':
      return <ShieldCheck className={iconClass} aria-hidden="true" />;
  }
}

function SidebarBrand({
  collapsed,
  isMobile,
  onToggleCollapse,
  onCloseMobile,
}: {
  collapsed: boolean;
  isMobile: boolean;
  onToggleCollapse: () => void;
  onCloseMobile: () => void;
}) {
  return (
    <div
      className={`flex h-16 shrink-0 items-center border-b border-line ${
        collapsed && !isMobile ? 'justify-center px-2' : 'justify-between px-4'
      }`}
    >
      <NavLink
        to="/"
        onClick={isMobile ? onCloseMobile : undefined}
        className="flex min-h-[44px] items-center gap-2.5 overflow-hidden text-ink focus-visible:rounded-md"
        aria-label="EduCore Overview"
      >
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-navy text-sm font-semibold text-white">
          E
        </span>
        {(!collapsed || isMobile) && (
          <span className="whitespace-nowrap font-display text-[17px] font-semibold tracking-tight text-ink">
            EduCore
          </span>
        )}
      </NavLink>

      {isMobile ? (
        <button
          type="button"
          onClick={onCloseMobile}
          className="inline-flex h-11 w-11 items-center justify-center rounded-md text-ink-secondary transition-colors hover:bg-surface-muted hover:text-ink"
          aria-label="Close navigation menu"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      ) : (
        !collapsed && (
          <button
            type="button"
            onClick={onToggleCollapse}
            className="inline-flex h-10 w-10 items-center justify-center rounded-md text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink"
            aria-label="Collapse sidebar"
            title="Collapse sidebar"
          >
            <PanelLeftClose className="h-[18px] w-[18px]" aria-hidden="true" />
          </button>
        )
      )}
    </div>
  );
}

function SidebarNavContent({
  collapsed,
  isMobile,
  onCloseMobile,
  onToggleCollapse,
}: {
  collapsed: boolean;
  isMobile: boolean;
  onCloseMobile: () => void;
  onToggleCollapse: () => void;
}) {
  const showLabels = !collapsed || isMobile;

  const { user, profile } = useAuth();
  const accountTo = user ? '/account' : '/login';
  const accountLabel = user ? (profile?.display_name ?? 'Account') : 'Staff Sign In';

  return (
    <div className="flex flex-1 flex-col overflow-y-auto px-3 py-4">
      <nav aria-label="Primary navigation" className="space-y-6">
        {NAVIGATION_GROUPS.map((group) => (
          <div key={group.id}>
            {showLabels && (
              <p className="mb-2 px-3 text-xs font-medium text-ink-muted">
                {group.heading}
              </p>
            )}
            <ul className="space-y-1">
              {group.items.map((item) => (
                <li key={item.to}>
                  <NavLink
                    to={item.to}
                    end={item.to === '/'}
                    onClick={isMobile ? onCloseMobile : undefined}
                    title={!showLabels ? item.label : undefined}
                    className={({ isActive }) =>
                      `group flex min-h-[44px] items-center rounded-md transition-colors duration-150 ${
                        showLabels ? 'justify-between gap-3 px-3' : 'justify-center px-2'
                      } ${
                        isActive
                          ? 'bg-navy text-white'
                          : 'text-ink-secondary hover:bg-surface-muted hover:text-ink'
                      }`
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <span className="flex min-w-0 items-center gap-3">
                          {renderNavIcon(item.iconKey)}
                          {showLabels && (
                            <span className="truncate whitespace-nowrap text-sm font-medium">
                              {item.label}
                            </span>
                          )}
                        </span>
                        {showLabels && group.id === 'modules' && (
                          <span
                            className={`shrink-0 whitespace-nowrap font-mono text-[11px] tabular-nums ${
                              isActive ? 'text-white/80' : 'text-ink-muted'
                            }`}
                          >
                            {item.phaseTag.replace('Phase ', 'P').replace('Phases ', 'P')}
                          </span>
                        )}
                      </>
                    )}
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>

      <div className="mt-auto space-y-3 pt-6">
        {!isMobile && collapsed && (
          <button
            type="button"
            onClick={onToggleCollapse}
            className="mx-auto flex h-11 w-11 items-center justify-center rounded-md text-ink-secondary transition-colors hover:bg-surface-muted hover:text-ink"
            aria-label="Expand sidebar"
            title="Expand sidebar"
          >
            <PanelLeftOpen className="h-[18px] w-[18px]" aria-hidden="true" />
          </button>
        )}

        <NavLink
          to={accountTo}
          onClick={isMobile ? onCloseMobile : undefined}
          title={!showLabels ? accountLabel : undefined}
          className={({ isActive }) =>
            `flex min-h-[44px] items-center rounded-md border border-line transition-colors duration-150 ${
              showLabels ? 'gap-3 px-3' : 'justify-center px-2'
            } ${
              isActive
                ? 'border-navy bg-navy text-white'
                : 'bg-canvas text-ink-secondary hover:bg-surface-muted hover:text-ink'
            }`
          }
        >
          <UserRound className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
          {showLabels && (
            <span className="truncate whitespace-nowrap text-sm font-medium">
              {accountLabel}
            </span>
          )}
        </NavLink>

        {showLabels && (
          <div className="border-t border-line px-3 pt-3 text-xs leading-relaxed text-ink-muted">
            <p className="font-medium text-ink-secondary">Phase 1D Auth Ready</p>
            <p className="mt-1">
              Philippine K–12 · Synthetic data only during development
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

export function Sidebar({
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  return (
    <>
      {/* Desktop & Landscape Tablet Fixed Rail */}
      <aside
        className={`hidden shrink-0 flex-col border-r border-line bg-surface transition-[width] duration-150 lg:flex ${
          collapsed ? 'w-[72px]' : 'w-[260px]'
        }`}
      >
        <SidebarBrand
          collapsed={collapsed}
          isMobile={false}
          onToggleCollapse={onToggleCollapse}
          onCloseMobile={onCloseMobile}
        />
        <SidebarNavContent
          collapsed={collapsed}
          isMobile={false}
          onToggleCollapse={onToggleCollapse}
          onCloseMobile={onCloseMobile}
        />
      </aside>

      {/* Portrait Tablet & Mobile Slide-Over Drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="EduCore Navigation"
        >
          <div
            className="fixed inset-0 bg-ink/30 transition-opacity duration-150"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-50 flex w-[280px] max-w-[85vw] flex-col border-r border-line bg-surface shadow-sm">
            <SidebarBrand
              collapsed={false}
              isMobile={true}
              onToggleCollapse={onToggleCollapse}
              onCloseMobile={onCloseMobile}
            />
            <SidebarNavContent
              collapsed={false}
              isMobile={true}
              onToggleCollapse={onToggleCollapse}
              onCloseMobile={onCloseMobile}
            />
          </aside>
        </div>
      )}
    </>
  );
}
