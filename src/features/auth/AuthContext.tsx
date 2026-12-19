import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import type {
  AuthActionResult,
  RoleSummary,
  SchoolMembershipRecord,
  SchoolSummary,
  UserProfileRecord,
} from './types';

const ACTIVE_SCHOOL_PREF_KEY = 'educore_active_school_id';

interface RawMembershipRow {
  id: string;
  school_id: string;
  status: 'active' | 'suspended' | 'ended';
  effective_from: string;
  effective_to: string | null;
  schools: SchoolSummary | SchoolSummary[] | null;
  membership_roles:
    | Array<{
        is_active: boolean;
        effective_from: string;
        effective_to: string | null;
        role_definitions:
          | {
              id: string;
              role_key: string;
              label: string;
              is_platform_role: boolean;
              is_active: boolean;
              role_permissions: Array<{ permission_code: string }> | null;
            }
          | Array<{
              id: string;
              role_key: string;
              label: string;
              is_platform_role: boolean;
              is_active: boolean;
              role_permissions: Array<{ permission_code: string }> | null;
            }>
          | null;
      }>
    | null;
}

function unwrapSingle<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

function isEffectiveToday(from: string, to: string | null): boolean {
  const today = new Date().toISOString().slice(0, 10);
  if (from > today) return false;
  if (to && to < today) return false;
  return true;
}

function normalizeMemberships(rows: RawMembershipRow[]): SchoolMembershipRecord[] {
  const results: SchoolMembershipRecord[] = [];
  for (const row of rows) {
    const school = unwrapSingle(row.schools);
    if (!school) continue;
    if (!isEffectiveToday(row.effective_from, row.effective_to)) continue;

    const roles: RoleSummary[] = [];
    for (const mr of row.membership_roles ?? []) {
      if (!mr.is_active) continue;
      if (!isEffectiveToday(mr.effective_from, mr.effective_to)) continue;
      const roleDef = unwrapSingle(mr.role_definitions);
      if (!roleDef || !roleDef.is_active) continue;

      const permissions = (roleDef.role_permissions ?? []).map((rp) => rp.permission_code);
      roles.push({
        id: roleDef.id,
        role_key: roleDef.role_key,
        label: roleDef.label,
        is_platform_role: roleDef.is_platform_role,
        permissions,
      });
    }

    results.push({
      id: row.id,
      school_id: row.school_id,
      status: row.status,
      effective_from: row.effective_from,
      effective_to: row.effective_to,
      school,
      roles,
    });
  }
  return results;
}

interface AuthContextValue {
  isConfigured: boolean;
  isLoading: boolean;
  session: Session | null;
  user: User | null;
  profile: UserProfileRecord | null;
  memberships: SchoolMembershipRecord[];
  activeMembership: SchoolMembershipRecord | null;
  activePermissions: string[];
  dataError: string | null;
  hasPermission: (permissionCode: string) => boolean;
  setActiveSchoolId: (schoolId: string) => void;
  refreshAccountData: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<AuthActionResult>;
  signOut: () => Promise<AuthActionResult>;
  requestPasswordReset: (email: string) => Promise<AuthActionResult>;
  updatePassword: (newPassword: string) => Promise<AuthActionResult>;
  updateDisplayName: (displayName: string) => Promise<AuthActionResult>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [isLoading, setIsLoading] = useState<boolean>(isSupabaseConfigured);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<UserProfileRecord | null>(null);
  const [memberships, setMemberships] = useState<SchoolMembershipRecord[]>([]);
  const [activeSchoolId, setActiveSchoolIdState] = useState<string | null>(() => {
    try {
      return window.localStorage.getItem(ACTIVE_SCHOOL_PREF_KEY);
    } catch {
      return null;
    }
  });
  const [dataError, setDataError] = useState<string | null>(null);

  const loadAccountData = useCallback(async (currentUser: User | null) => {
    if (!supabase || !currentUser) {
      setProfile(null);
      setMemberships([]);
      setDataError(null);
      return;
    }

    setDataError(null);

    const { data: profileRow, error: profileErr } = await supabase
      .from('profiles')
      .select('id, email, display_name, is_active, deactivated_at')
      .eq('id', currentUser.id)
      .maybeSingle();

    if (profileErr) {
      setProfile(null);
      setMemberships([]);
      setDataError(
        'Could not load your user profile. Confirm Migrations 0001–0003 are applied in Supabase.',
      );
      return;
    }

    setProfile(profileRow as UserProfileRecord | null);

    const { data: membershipRows, error: memErr } = await supabase
      .from('school_memberships')
      .select(
        `
        id,
        school_id,
        status,
        effective_from,
        effective_to,
        schools ( id, code, name, school_type, status, require_dual_approval, timezone ),
        membership_roles (
          is_active,
          effective_from,
          effective_to,
          role_definitions (
            id,
            role_key,
            label,
            is_platform_role,
            is_active,
            role_permissions ( permission_code )
          )
        )
      `,
      )
      .eq('profile_id', currentUser.id)
      .eq('status', 'active');

    if (memErr) {
      setMemberships([]);
      setDataError(
        'Could not load school memberships. Verify your RLS policies and membership records.',
      );
      return;
    }

    const normalized = normalizeMemberships((membershipRows ?? []) as RawMembershipRow[]);
    setMemberships(normalized);

    if (normalized.length > 0) {
      setActiveSchoolIdState((prev) => {
        if (prev && normalized.some((m) => m.school_id === prev)) {
          return prev;
        }
        return normalized[0].school_id;
      });
    } else {
      setActiveSchoolIdState(null);
    }
  }, []);

  useEffect(() => {
    if (!supabase) {
      setIsLoading(false);
      return;
    }

    let isMounted = true;

    supabase.auth
      .getSession()
      .then(async ({ data }) => {
        if (!isMounted) return;
        setSession(data.session);
        await loadAccountData(data.session?.user ?? null);
        if (isMounted) setIsLoading(false);
      })
      .catch(() => {
        if (!isMounted) return;
        setDataError('Unable to reach authentication service.');
        setIsLoading(false);
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!isMounted) return;
      setSession(nextSession);
      void loadAccountData(nextSession?.user ?? null);
    });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, [loadAccountData]);

  const setActiveSchoolId = useCallback((schoolId: string) => {
    setActiveSchoolIdState(schoolId);
    try {
      window.localStorage.setItem(ACTIVE_SCHOOL_PREF_KEY, schoolId);
    } catch {
      // Ignore restricted storage errors.
    }
  }, []);

  const refreshAccountData = useCallback(async () => {
    await loadAccountData(session?.user ?? null);
  }, [loadAccountData, session?.user]);

  const signIn = useCallback(
    async (email: string, password: string): Promise<AuthActionResult> => {
      if (!supabase) {
        return {
          ok: false,
          error:
            'Supabase is not configured yet. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to enable sign-in.',
        };
      }

      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });

      if (error) {
        return { ok: false, error: 'Invalid email or password.' };
      }

      return { ok: true };
    },
    [],
  );

  const signOut = useCallback(async (): Promise<AuthActionResult> => {
    if (!supabase) {
      return { ok: true };
    }
    const { error } = await supabase.auth.signOut();
    if (error) {
      return { ok: false, error: 'Could not sign out cleanly. Please try again.' };
    }
    setProfile(null);
    setMemberships([]);
    setActiveSchoolIdState(null);
    setDataError(null);
    try {
      window.localStorage.removeItem(ACTIVE_SCHOOL_PREF_KEY);
    } catch {
      // Ignore storage errors.
    }
    return { ok: true };
  }, []);

  const requestPasswordReset = useCallback(
    async (email: string): Promise<AuthActionResult> => {
      if (!supabase) {
        return {
          ok: false,
          error: 'Supabase is not configured yet. Password recovery requires live Supabase Auth.',
        };
      }

      const redirectTo = `${window.location.origin}/reset-password`;
      const { error } = await supabase.auth.resetPasswordForEmail(
        email.trim().toLowerCase(),
        { redirectTo },
      );

      if (error) {
        return { ok: false, error: 'Could not send reset email. Please check the address and try again.' };
      }

      return {
        ok: true,
        message: 'If an account matches that email, a password recovery link has been sent.',
      };
    },
    [],
  );

  const updatePassword = useCallback(
    async (newPassword: string): Promise<AuthActionResult> => {
      if (!supabase) {
        return {
          ok: false,
          error: 'Supabase is not configured yet.',
        };
      }

      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) {
        return { ok: false, error: 'Could not update password. Your recovery link may have expired.' };
      }

      return { ok: true, message: 'Password updated successfully.' };
    },
    [],
  );

  const updateDisplayName = useCallback(
    async (displayName: string): Promise<AuthActionResult> => {
      if (!supabase || !session?.user) {
        return { ok: false, error: 'You must be signed in to update your profile.' };
      }

      const { error } = await supabase
        .from('profiles')
        .update({ display_name: displayName.trim() })
        .eq('id', session.user.id);

      if (error) {
        return { ok: false, error: 'Could not update display name.' };
      }

      await loadAccountData(session.user);
      return { ok: true, message: 'Display name saved.' };
    },
    [loadAccountData, session?.user],
  );

  const activeMembership = useMemo(() => {
    if (memberships.length === 0) return null;
    if (activeSchoolId) {
      return memberships.find((m) => m.school_id === activeSchoolId) ?? memberships[0];
    }
    return memberships[0];
  }, [activeSchoolId, memberships]);

  const activePermissions = useMemo(() => {
    if (!activeMembership) return [];
    const set = new Set<string>();
    for (const role of activeMembership.roles) {
      for (const perm of role.permissions) {
        set.add(perm);
      }
    }
    return Array.from(set).sort();
  }, [activeMembership]);

  const hasPermission = useCallback(
    (permissionCode: string): boolean => {
      if (!activeMembership) return false;
      if (activeMembership.roles.some((role) => role.is_platform_role)) return true;
      return activePermissions.includes(permissionCode);
    },
    [activeMembership, activePermissions],
  );

  const value: AuthContextValue = useMemo(
    () => ({
      isConfigured: isSupabaseConfigured,
      isLoading,
      session,
      user: session?.user ?? null,
      profile,
      memberships,
      activeMembership,
      activePermissions,
      dataError,
      hasPermission,
      setActiveSchoolId,
      refreshAccountData,
      signIn,
      signOut,
      requestPasswordReset,
      updatePassword,
      updateDisplayName,
    }),
    [
      isLoading,
      session,
      profile,
      memberships,
      activeMembership,
      activePermissions,
      dataError,
      hasPermission,
      setActiveSchoolId,
      refreshAccountData,
      signIn,
      signOut,
      requestPasswordReset,
      updatePassword,
      updateDisplayName,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider.');
  }
  return ctx;
}
