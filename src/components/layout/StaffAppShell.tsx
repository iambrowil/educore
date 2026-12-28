import { useLocation } from 'react-router-dom';
import { buildNavigation, STAFF_NAV_ITEMS } from '../../data/navigation';
import { useAuth } from '../../features/auth/AuthContext';
import { AppShell } from './AppShell';

/** Feeds the shared shell from the production Supabase identity. */
export function StaffAppShell() {
  const { pathname } = useLocation();
  const { activeMembership, profile, hasPermission, signOut } = useAuth();
  const schoolName = activeMembership?.school.name ?? 'Your school';
  const roles = activeMembership?.roles.map((role) => role.label).filter(Boolean).join(' / ');

  return (
    <AppShell
      brand={{ title: schoolName, subtitle: 'EduCore', homeTo: '/admin' }}
      navigation={buildNavigation(STAFF_NAV_ITEMS, hasPermission)}
      pageTitle={STAFF_NAV_ITEMS.find((item) => item.to === pathname.replace(/\/+$/, ''))?.label ?? 'Home'}
      user={profile ? { name: profile.display_name || profile.email, detail: roles || 'Staff' } : null}
      onSignOut={() => void signOut()}
    />
  );
}
