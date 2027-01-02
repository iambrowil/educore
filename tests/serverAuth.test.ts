import { env } from 'node:process';
import { afterEach, describe, expect, it } from 'vitest';
import { assertApiAuthConfigured, isEffectiveToday, membershipHasPermission, membershipHasPlatformSuperAdminRole } from '../server/auth';

const originalUrl = env.VITE_SUPABASE_URL;
const originalPublishableKey = env.VITE_SUPABASE_PUBLISHABLE_KEY;
const originalAnonKey = env.VITE_SUPABASE_ANON_KEY;

afterEach(() => {
  if (originalUrl === undefined) delete env.VITE_SUPABASE_URL;
  else env.VITE_SUPABASE_URL = originalUrl;
  if (originalPublishableKey === undefined) delete env.VITE_SUPABASE_PUBLISHABLE_KEY;
  else env.VITE_SUPABASE_PUBLISHABLE_KEY = originalPublishableKey;
  if (originalAnonKey === undefined) delete env.VITE_SUPABASE_ANON_KEY;
  else env.VITE_SUPABASE_ANON_KEY = originalAnonKey;
});

describe('school API authorization helpers', () => {
  it('fails closed when production Supabase verification is not configured', () => {
    delete env.VITE_SUPABASE_URL;
    delete env.VITE_SUPABASE_PUBLISHABLE_KEY;
    delete env.VITE_SUPABASE_ANON_KEY;
    expect(() => assertApiAuthConfigured(true)).toThrow(/VITE_SUPABASE_URL/);
  });

  it('requires Supabase configuration in production but not local preview', () => {
    env.VITE_SUPABASE_URL = 'https://example.supabase.co';
    env.VITE_SUPABASE_PUBLISHABLE_KEY = 'public-test-key';
    expect(() => assertApiAuthConfigured(true)).not.toThrow();
    delete env.VITE_SUPABASE_URL;
    delete env.VITE_SUPABASE_PUBLISHABLE_KEY;
    expect(() => assertApiAuthConfigured(false)).not.toThrow();
  });
  it('treats membership end dates as inclusive', () => {
    expect(isEffectiveToday('2026-12-01', '2026-12-21', '2026-12-21')).toBe(true);
    expect(isEffectiveToday('2026-12-01', '2026-12-20', '2026-12-21')).toBe(false);
    expect(isEffectiveToday('2026-12-22', null, '2026-12-21')).toBe(false);
  });

  it('grants a permission only through an active, effective role', () => {
    const membership = {
      effective_from: '2026-01-01',
      effective_to: null,
      membership_roles: [{
        is_active: true,
        effective_from: '2026-01-01',
        effective_to: null,
        role_definitions: {
          is_active: true,
          is_platform_role: false,
          role_permissions: [{ permission_code: 'templates.manage' }],
        },
      }],
    };

    expect(membershipHasPermission(membership, 'templates.manage', '2026-12-21')).toBe(true);
    expect(membershipHasPermission(membership, 'results.read_school', '2026-12-21')).toBe(false);
  });

  it('denies inactive or expired role assignments', () => {
    const membership = {
      effective_from: '2026-01-01',
      effective_to: null,
      membership_roles: [{
        is_active: false,
        effective_from: '2026-01-01',
        effective_to: null,
        role_definitions: {
          is_active: true,
          is_platform_role: false,
          role_permissions: [{ permission_code: 'templates.manage' }],
        },
      }],
    };

    expect(membershipHasPermission(membership, 'templates.manage', '2026-12-21')).toBe(false);
  });

  it('requires a global, active, effective platform role for operator identity', () => {
    const globalOperator = {
      status: 'active',
      effective_from: '2026-01-01',
      effective_to: null,
      membership_roles: [{
        is_active: true,
        effective_from: '2026-01-01',
        effective_to: null,
        role_definitions: {
          is_active: true,
          is_platform_role: true,
          school_id: null,
          role_permissions: [],
        },
      }],
    };
    expect(membershipHasPlatformSuperAdminRole(globalOperator, '2026-12-21')).toBe(true);
    expect(membershipHasPlatformSuperAdminRole({ ...globalOperator, status: 'suspended' }, '2026-12-21')).toBe(false);
    expect(membershipHasPlatformSuperAdminRole({
      ...globalOperator,
      membership_roles: [{
        ...globalOperator.membership_roles[0],
        role_definitions: { ...globalOperator.membership_roles[0].role_definitions, school_id: 'school-scoped' },
      }],
    }, '2026-12-21')).toBe(false);
    expect(membershipHasPlatformSuperAdminRole({
      ...globalOperator,
      effective_to: '2026-12-20',
    }, '2026-12-21')).toBe(false);
  });

  it('allows an active platform role without a school permission mapping', () => {
    const membership = {
      effective_from: '2026-01-01',
      effective_to: null,
      membership_roles: [{
        is_active: true,
        effective_from: '2026-01-01',
        effective_to: null,
        role_definitions: {
          is_active: true,
          is_platform_role: true,
          role_permissions: [],
        },
      }],
    };

    expect(membershipHasPermission(membership, 'templates.manage', '2026-12-21')).toBe(true);
  });
});
