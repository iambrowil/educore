import { createClient } from '@supabase/supabase-js';
import type { NextFunction, Request, Response } from 'express';

type PermissionCode = string;

function getSupabaseConfig(): { url: string; key: string } | null {
  const url = process.env.VITE_SUPABASE_URL?.trim() ?? '';
  const key =
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() ||
    process.env.VITE_SUPABASE_ANON_KEY?.trim() ||
    '';
  return url && key ? { url, key } : null;
}

export function assertApiAuthConfigured(isProduction: boolean): void {
  if (isProduction && !getSupabaseConfig()) {
    throw new Error(
      'VITE_SUPABASE_URL and a server-side VITE_SUPABASE_PUBLISHABLE_KEY or VITE_SUPABASE_ANON_KEY must be configured before starting EduCore in production.',
    );
  }
}

export function isEffectiveToday(from: string, to: string | null, today = new Date().toISOString().slice(0, 10)): boolean {
  return from <= today && (to === null || to >= today);
}

interface MembershipRoleRow {
  is_active: boolean;
  effective_from: string;
  effective_to: string | null;
  role_definitions:
    | {
        is_active: boolean;
        is_platform_role: boolean;
        school_id?: string | null;
        role_permissions: Array<{ permission_code: string }> | null;
      }
    | Array<{
        is_active: boolean;
        is_platform_role: boolean;
        school_id?: string | null;
        role_permissions: Array<{ permission_code: string }> | null;
      }>
    | null;
}

function first<T>(value: T | T[] | null): T | null {
  return Array.isArray(value) ? value[0] ?? null : value;
}

export function membershipHasPermission(
  membership: {
    effective_from: string;
    effective_to: string | null;
    membership_roles: MembershipRoleRow[] | null;
  },
  permissionCode: PermissionCode,
  today = new Date().toISOString().slice(0, 10),
): boolean {
  if (!isEffectiveToday(membership.effective_from, membership.effective_to, today)) return false;

  for (const membershipRole of membership.membership_roles ?? []) {
    if (!membershipRole.is_active) continue;
    if (!isEffectiveToday(membershipRole.effective_from, membershipRole.effective_to, today)) continue;

    const role = first(membershipRole.role_definitions);
    if (!role || !role.is_active) continue;
    if (role.is_platform_role) return true;

    if ((role.role_permissions ?? []).some((item) => item.permission_code === permissionCode)) {
      return true;
    }
  }

  return false;
}

export function requireSchoolPermission(permissionCode: PermissionCode, isProduction: boolean) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    // Local sandbox/preview remains usable with synthetic data. Production always verifies
    // a real Supabase JWT and the caller's active school membership/permission.
    if (!isProduction) {
      next();
      return;
    }

    const authorization = req.headers.authorization;
    const tokenMatch = typeof authorization === 'string'
      ? authorization.match(/^Bearer\s+(.+)$/i)
      : null;
    const schoolId = req.headers['x-educore-school-id'];

    if (!tokenMatch || !/^[0-9a-f-]{36}$/i.test(String(schoolId ?? ''))) {
      res.status(401).json({ error: 'A valid Supabase session and active school are required.' });
      return;
    }

    const config = getSupabaseConfig();
    if (!config) {
      res.status(503).json({ error: 'Authentication service is not configured.' });
      return;
    }

    try {
      const client = createClient(config.url, config.key, {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false,
        },
      });

      const { data: authData, error: authError } = await client.auth.getUser(tokenMatch[1]);
      if (authError || !authData.user) {
        res.status(401).json({ error: 'Supabase session is invalid or expired.' });
        return;
      }

      const userClient = createClient(config.url, config.key, {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false,
        },
        global: { headers: { Authorization: `Bearer ${tokenMatch[1]}` } },
      });

      const { data: profile, error: profileError } = await userClient
        .from('profiles')
        .select('id, is_active')
        .eq('id', authData.user.id)
        .maybeSingle();

      if (profileError || !profile?.is_active) {
        res.status(403).json({ error: 'An active EduCore profile is required.' });
        return;
      }

      const { data: membership, error: membershipError } = await userClient
        .from('school_memberships')
        .select(`
          id, status, effective_from, effective_to,
          schools!inner(status),
          membership_roles(
            is_active, effective_from, effective_to,
            role_definitions!inner(
              is_active, is_platform_role, school_id,
              role_permissions(permission_code)
            )
          )
        `)
        .eq('profile_id', authData.user.id)
        .eq('school_id', String(schoolId))
        .eq('status', 'active')
        .eq('schools.status', 'active')
        .maybeSingle();

      if (membershipError || !membership || membership.status !== 'active') {
        res.status(403).json({ error: 'No active membership exists for the selected school.' });
        return;
      }

      if (!membershipHasPermission(membership as Parameters<typeof membershipHasPermission>[0], permissionCode)) {
        res.status(403).json({ error: `The ${permissionCode} permission is required for this action.` });
        return;
      }

      next();
    } catch {
      res.status(503).json({ error: 'Could not verify your school authorization.' });
    }
  };
}


/** True only for an active, effective global platform-super-admin role assignment. */
export function membershipHasPlatformSuperAdminRole(
  membership: {
    status: string;
    effective_from: string;
    effective_to: string | null;
    membership_roles: MembershipRoleRow[] | null;
  },
  today = new Date().toISOString().slice(0, 10),
): boolean {
  if (membership.status !== 'active' || !isEffectiveToday(membership.effective_from, membership.effective_to, today)) {
    return false;
  }

  for (const membershipRole of membership.membership_roles ?? []) {
    if (!membershipRole.is_active) continue;
    if (!isEffectiveToday(membershipRole.effective_from, membershipRole.effective_to, today)) continue;
    const role = first(membershipRole.role_definitions);
    if (!role || !role.is_active || !role.is_platform_role || role.school_id !== null) continue;
    return true;
  }

  return false;
}

/**
 * Platform disposition operations are always JWT-authenticated, including preview.
 * The caller's identity is copied to res.locals only after the active global platform
 * role has been independently verified. Service-role credentials are used only by the
 * downstream server handler, never accepted from the request.
 */
export function requirePlatformSuperAdmin() {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const authorization = req.headers.authorization;
    const tokenMatch = typeof authorization === 'string'
      ? authorization.match(/^Bearer\\s+(.+)$/i)
      : null;
    if (!tokenMatch) {
      res.status(401).json({ error: 'A valid platform-operator session is required.' });
      return;
    }

    const config = getSupabaseConfig();
    if (!config) {
      res.status(503).json({ error: 'Platform operator authentication is not configured.' });
      return;
    }

    try {
      const verifier = createClient(config.url, config.key, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      });
      const { data: authData, error: authError } = await verifier.auth.getUser(tokenMatch[1]);
      if (authError || !authData.user) {
        res.status(401).json({ error: 'Platform operator session is invalid or expired.' });
        return;
      }

      const userClient = createClient(config.url, config.key, {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false,
        },
        global: { headers: { Authorization: `Bearer ${tokenMatch[1]}` } },
      });
      const { data: profile, error: profileError } = await userClient
        .from('profiles')
        .select('id, is_active')
        .eq('id', authData.user.id)
        .maybeSingle();
      if (profileError || !profile?.is_active) {
        res.status(403).json({ error: 'An active EduCore profile is required.' });
        return;
      }

      const { data: memberships, error: membershipError } = await userClient
        .from('school_memberships')
        .select(`
          id, status, effective_from, effective_to,
          membership_roles(
            is_active, effective_from, effective_to,
            role_definitions!inner(
              is_active, is_platform_role, school_id,
              role_permissions(permission_code)
            )
          )
        `)
        .eq('profile_id', authData.user.id)
        .eq('status', 'active');

      if (membershipError || !memberships?.some((membership) =>
        membershipHasPlatformSuperAdminRole(
          membership as Parameters<typeof membershipHasPlatformSuperAdminRole>[0],
        )
      )) {
        res.status(403).json({ error: 'An active global platform super-admin role is required.' });
        return;
      }

      res.locals.platformOperatorId = authData.user.id;
      next();
    } catch {
      res.status(503).json({ error: 'Could not verify the platform operator identity.' });
    }
  };
}
