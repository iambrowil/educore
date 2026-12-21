import { describe, expect, it } from 'vitest';
import { isEffectiveToday, membershipHasPermission } from '../server/auth';

describe('school API authorization helpers', () => {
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
