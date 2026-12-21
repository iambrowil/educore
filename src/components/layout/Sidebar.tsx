import { NavLink } from 'react-router-dom';
import {
  BookOpenCheck,
  ClipboardCheck,
  FileSpreadsheet,
  GraduationCap,
  FolderKanban,
  LayoutGrid,
  LogOut,
  MessageSquareText,
  PanelLeftClose,
  PanelLeftOpen,
  UserRound,
  X,
} from 'lucide-react';
import { NAVIGATION_GROUPS, type NavItemConfig } from '../../data/navigation';
import { useSchool } from '../../features/school/SchoolContext';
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
    case 'gradebook':
      return <BookOpenCheck className={iconClass} aria-hidden="true" />;
    case 'records':
      return <FolderKanban className={iconClass} aria-hidden="true" />;
    case 'community':
      return <MessageSquareText className={iconClass} aria-hidden="true" />;
    case 'templates':
      return <FileSpreadsheet className={iconClass} aria-hidden="true" />;
    case 'academic':
      return <GraduationCap className={iconClass} aria-hidden="true" />;
    case 'review':
      return <ClipboardCheck className={iconClass} aria-hidden="true" />;
    case 'account':
      return <UserRound className={iconClass} aria-hidden="true" />;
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
  const { settings, brandDomain } = useSchool();

  return (
    <div
      className={`flex h-16 shrink-0 items-center border-b border-line ${
        collapsed && !isMobile ? 'justify-center px-2' : 'justify-between px-4'
      }`}
    >
      <NavLink
        to="/"
        onClick={isMobile ? onCloseMobile : undefined}
        className="flex min-h-[44px] min-w-0 items-center gap-2.5 overflow-hidden text-ink focus-visible:rounded-md"
        aria-label={`${brandDomain} Dashboard`}
      >
        {settings.reportFormat.logoDataUrl ? (
          <img
            src={settings.reportFormat.logoDataUrl}
            alt={settings.schoolName}
            className="h-8 w-8 shrink-0 rounded-md object-cover"
          />
        ) : (
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-navy text-sm font-semibold text-white">
            E
          </span>
        )}
        {(!collapsed || isMobile) && (
          <div className="min-w-0 leading-tight">
            <p className="truncate font-display text-[15px] font-semibold tracking-tight text-ink">
              {brandDomain}
            </p>
            <p className="truncate text-[11px] text-ink-muted">{settings.schoolName}</p>
          </div>
        )}
      </NavLink>

      {isMobile ? (
        <button
          type="button"
          onClick={onCloseMobile}
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-ink-secondary transition-colors hover:bg-surface-muted hover:text-ink"
          aria-label="Close navigation menu"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      ) : (
        !collapsed && (
          <button
            type="button"
            onClick={onToggleCollapse}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink"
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
  const { settings, currentUser, unreadAnnouncementsCount, signOutSchool } = useSchool();
  const { hasPermission } = useAuth();

  return (
    <div className="flex flex-1 flex-col overflow-y-auto px-3 py-4">
      <nav aria-label="Primary navigation" className="space-y-6">
        {NAVIGATION_GROUPS.map((group) => {
          const visibleItems = group.items.filter((item) => {
            if (item.to === '/templates' && !settings.enableTemplates) return false;
            if (item.to === '/admin/grade-review' && !hasPermission('results.finalize')) return false;
            return true;
          });
          if (visibleItems.length === 0) return null;

          return (
            <div key={group.id}>
              {showLabels && (
                <p className="mb-2 px-3 text-xs font-medium text-ink-muted">
                  {group.heading}
                </p>
              )}
              <ul className="space-y-1">
                {visibleItems.map((item) => (
                  <li key={item.to}>
                    <NavLink
                      to={item.to}
                      end={item.to === '/'}
                      onClick={isMobile ? onCloseMobile : undefined}
                      title={!showLabels ? item.label : undefined}
                      className={({ isActive }) =>
                        `group flex min-h-[44px] items-center justify-between rounded-md transition-colors duration-150 ${
                          showLabels ? 'gap-3 px-3' : 'justify-center px-2'
                        } ${
                          isActive
                            ? 'bg-navy text-white'
                            : 'text-ink-secondary hover:bg-surface-muted hover:text-ink'
                        }`
                      }
                    >
                      <span className="flex min-w-0 items-center gap-3">
                        {renderNavIcon(item.iconKey)}
                        {showLabels && (
                          <span className="truncate whitespace-nowrap text-sm font-medium">
                            {item.label}
                          </span>
                        )}
                      </span>
                      {showLabels &&
                        item.to === '/community' &&
                        unreadAnnouncementsCount > 0 && (
                          <span className="font-mono text-[11px] font-medium tabular-nums opacity-85">
                            {unreadAnnouncementsCount}
                          </span>
                        )}
                    </NavLink>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </nav>

      <div className="mt-auto space-y-2.5 pt-6">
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

        {currentUser && showLabels && (
          <div className="rounded-md border border-line bg-canvas px-3 py-2.5">
            <p className="truncate text-xs font-semibold text-ink">
              {currentUser.displayName}
            </p>
            <p className="truncate font-mono text-[11px] text-ink-muted">
              @{currentUser.username} · <span className="capitalize">{currentUser.role}</span>
            </p>
          </div>
        )}

        {currentUser && (
          <button
            type="button"
            onClick={signOutSchool}
            title={!showLabels ? 'Sign out' : undefined}
            className={`flex min-h-[44px] w-full items-center rounded-md border border-line text-sm font-medium text-ink-secondary transition-colors hover:bg-surface-muted hover:text-ink ${
              showLabels ? 'gap-2.5 px-3' : 'justify-center px-2'
            }`}
          >
            <LogOut className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
            {showLabels && <span>Sign out</span>}
          </button>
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
      <aside
        className={`hidden shrink-0 flex-col border-r border-line bg-surface transition-[width] duration-150 lg:flex print:hidden ${
          collapsed ? 'w-[72px]' : 'w-[252px]'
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

      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 flex lg:hidden print:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="School Navigation"
        >
          <div
            className="fixed inset-0 bg-ink/35 transition-opacity duration-150"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-50 flex w-[276px] max-w-[85vw] flex-col border-r border-line bg-surface shadow-sm">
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
