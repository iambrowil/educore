import { describe, expect, it } from 'vitest';
import {
  buildNavigation,
  devNavItems,
  NAV_GROUP_HEADINGS,
  STAFF_NAV_ITEMS,
  STAFF_ROUTE_PERMISSIONS,
} from '../src/data/navigation';

const can = (...codes: string[]) => (code: string) => codes.includes(code);
const paths = (groups: ReturnType<typeof buildNavigation>) => groups.flatMap((g) => g.items.map((i) => i.to));

describe('production staff navigation', () => {
  it('shows only Home to a member with no permissions', () => {
    expect(paths(buildNavigation(STAFF_NAV_ITEMS, can()))).toEqual(['/admin']);
  });

  it('does not expose retired score-entry, grading-rule, or Excel-template screens', () => {
    const all = paths(buildNavigation(STAFF_NAV_ITEMS, () => true));
    expect(all).not.toContain('/teacher/gradebook');
    expect(all).not.toContain('/grading-configurations');
    expect(all).not.toContain('/templates');
  });

  it('shows the current school workspace destinations without retired template workflows', () => {
    const groups = buildNavigation(STAFF_NAV_ITEMS, () => true);
    expect(groups.map((g) => g.heading)).toEqual(['My Workspace', 'Students & Classes', 'School Management']);
    expect(paths(groups)).toEqual(['/admin', '/announcements', '/academic', '/policies']);
  });

  it('accepts any one of several permissions, like the route guard', () => {
    expect(paths(buildNavigation(STAFF_NAV_ITEMS, can('school.manage')))).toContain('/announcements');
  });

  it('uses the same permission list as the guarded route for every entry', () => {
    const table: Record<string, readonly string[]> = STAFF_ROUTE_PERMISSIONS;
    for (const item of STAFF_NAV_ITEMS) expect(item.anyPermission).toEqual(table[item.to]);
    expect(Object.keys(table).every((to) => STAFF_NAV_ITEMS.some((i) => i.to === to))).toBe(true);
  });

  it('keeps only current production permission codes', () => {
    expect(STAFF_ROUTE_PERMISSIONS).toEqual({
      '/academic': ['academics.read'],
      '/announcements': ['academics.read', 'school.manage'],
      '/policies': ['policies.read'],
    });
  });

  it('orders groups by school workflow and omits empty ones', () => {
    const groups = buildNavigation(STAFF_NAV_ITEMS, () => true);
    const order = NAV_GROUP_HEADINGS.map(([id]) => id);
    expect(groups.map((g) => g.id)).toEqual(order.filter((id) => id !== 'ecr' && id !== 'academic' && id !== 'reports'));
  });
});

describe('development navigation', () => {
  const items = () => devNavItems({ unreadAnnouncements: 2 });

  it('never exposes the retired Excel-template or grading screens', () => {
    const visible = paths(buildNavigation(items(), () => true));
    expect(visible).not.toContain('/templates');
    expect(visible).not.toContain('/teacher/gradebook');
    expect(visible).not.toContain('/admin/grade-review');
  });

  it('keeps every active non-grading destination', () => {
    expect(paths(buildNavigation(items(), () => true)).sort()).toEqual(
      ['/', '/academic', '/account', '/community', '/records'],
    );
  });
});
