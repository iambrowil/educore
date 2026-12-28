import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import { LogOut, PanelLeftClose, PanelLeftOpen, X } from 'lucide-react';
import type { NavGroup } from '../../data/navigation';
import type { ShellBrand, ShellUser } from './shellTypes';

interface SidebarContentProps {
  brand: ShellBrand;
  navigation: NavGroup[];
  user?: ShellUser | null;
  onSignOut?: () => void;
}

interface SidebarProps extends SidebarContentProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

function SidebarBrand({
  brand,
  collapsed,
  isMobile,
  onToggleCollapse,
  onCloseMobile,
}: {
  brand: ShellBrand;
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
        to={brand.homeTo}
        onClick={isMobile ? onCloseMobile : undefined}
        className="flex min-h-[44px] min-w-0 items-center gap-2.5 overflow-hidden text-ink focus-visible:rounded-md"
        aria-label={`${brand.title} home`}
      >
        {brand.logoUrl ? (
          <img src={brand.logoUrl} alt="" className="h-8 w-8 shrink-0 rounded-md object-cover" />
        ) : (
          <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-navy text-sm font-semibold text-white">
            {brand.title.charAt(0).toUpperCase()}
          </span>
        )}
        {(!collapsed || isMobile) && (
          <div className="min-w-0 leading-tight">
            <p className="truncate font-display text-[15px] font-semibold tracking-tight text-ink">{brand.title}</p>
            <p className="truncate text-[11px] text-ink-muted">{brand.subtitle}</p>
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
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink"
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
  navigation,
  user,
  onSignOut,
  collapsed,
  isMobile,
  onCloseMobile,
  onToggleCollapse,
}: Omit<SidebarContentProps, 'brand'> & {
  collapsed: boolean;
  isMobile: boolean;
  onCloseMobile: () => void;
  onToggleCollapse: () => void;
}) {
  const showLabels = !collapsed || isMobile;

  return (
    <div className="flex flex-1 flex-col overflow-y-auto overscroll-contain px-3 py-4">
      <nav aria-label="Primary navigation" className="space-y-5">
        {navigation.map((group) => (
          <div key={group.id}>
            {showLabels ? (
              <p className="mb-1.5 px-3 text-xs font-medium text-ink-muted">{group.heading}</p>
            ) : (
              <div className="mx-2 mb-2 border-t border-line" aria-hidden="true" />
            )}
            <ul className="space-y-1" aria-label={group.heading}>
              {group.items.map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.to}>
                    <NavLink
                      to={item.to}
                      end={item.to === '/'}
                      onClick={isMobile ? onCloseMobile : undefined}
                      title={!showLabels ? item.label : undefined}
                      aria-label={!showLabels ? item.label : undefined}
                      className={({ isActive }) =>
                        `flex min-h-[44px] items-center justify-between rounded-md transition-colors duration-150 ${
                          showLabels ? 'gap-3 px-3' : 'justify-center px-2'
                        } ${
                          isActive
                            ? 'bg-navy text-white'
                            : 'text-ink-secondary hover:bg-surface-muted hover:text-ink'
                        }`
                      }
                    >
                      <span className="flex min-w-0 items-center gap-3">
                        <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                        {showLabels && <span className="truncate text-sm font-medium">{item.label}</span>}
                      </span>
                      {showLabels && !!item.badge && (
                        <span className="font-mono text-[11px] font-medium tabular-nums opacity-85">{item.badge}</span>
                      )}
                    </NavLink>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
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

        {user && showLabels && (
          <div className="rounded-md border border-line bg-canvas px-3 py-2.5">
            <p className="truncate text-xs font-semibold text-ink">{user.name}</p>
            <p className="truncate text-[11px] text-ink-muted">{user.detail}</p>
          </div>
        )}

        {onSignOut && (
          <button
            type="button"
            onClick={onSignOut}
            title={!showLabels ? 'Sign out' : undefined}
            aria-label={!showLabels ? 'Sign out' : undefined}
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

/** Mobile/tablet-portrait navigation. The native modal dialog traps focus and closes on Escape. */
function NavigationDrawer({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);

  // Layout effect: close() must run while the dialog is still attached, so focus returns to the opener.
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    dialog.showModal();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const desktop = window.matchMedia('(min-width: 64rem)');
    const closeOnDesktop = () => { if (desktop.matches) onClose(); };
    desktop.addEventListener('change', closeOnDesktop);
    return () => {
      desktop.removeEventListener('change', closeOnDesktop);
      document.body.style.overflow = previousOverflow;
      dialog.close();
    };
    // Mounted only while open; onClose only sets state to false.
  }, []);

  return (
    <dialog
      ref={ref}
      aria-label="School navigation"
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => { if (event.target === ref.current) onClose(); }}
      className="m-0 h-dvh max-h-none w-[288px] max-w-[85vw] border-r border-line bg-surface p-0 text-ink backdrop:bg-black/45 lg:hidden print:hidden"
    >
      <div className="flex h-full flex-col">{children}</div>
    </dialog>
  );
}

export function Sidebar({
  brand,
  navigation,
  user,
  onSignOut,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const content = { navigation, user, onSignOut, onToggleCollapse, onCloseMobile };
  return (
    <>
      <aside
        className={`sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-line bg-surface transition-[width] duration-150 lg:flex print:hidden ${
          collapsed ? 'w-[72px]' : 'w-[252px]'
        }`}
      >
        <SidebarBrand
          brand={brand}
          collapsed={collapsed}
          isMobile={false}
          onToggleCollapse={onToggleCollapse}
          onCloseMobile={onCloseMobile}
        />
        <SidebarNavContent {...content} collapsed={collapsed} isMobile={false} />
      </aside>

      {mobileOpen && (
        <NavigationDrawer onClose={onCloseMobile}>
          <SidebarBrand
            brand={brand}
            collapsed={false}
            isMobile={true}
            onToggleCollapse={onToggleCollapse}
            onCloseMobile={onCloseMobile}
          />
          <SidebarNavContent {...content} collapsed={false} isMobile={true} />
        </NavigationDrawer>
      )}
    </>
  );
}
