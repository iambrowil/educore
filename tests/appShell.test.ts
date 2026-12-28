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

  it('gives a teacher gradebooks but no review or management entries', () => {
    expect(paths(buildNavigation(STAFF_NAV_ITEMS, can('assessments.manage_assigned')))).toEqual(['/admin', '/teacher/ecr-upload', '/teacher/ecr-review', '/teacher/gradebook']);
  });

  it('combines multiple responsibilities', () => {
    const groups = buildNavigation(STAFF_NAV_ITEMS, can('assessments.manage_assigned', 'results.finalize', 'templates.manage'));
    expect(groups.map((g) => g.heading)).toEqual(['My Workspace', 'ECR Digitization', 'Academic Records']);
    expect(paths(groups)).toEqual(['/admin', '/templates', '/teacher/ecr-upload', '/teacher/ecr-review', '/teacher/gradebook', '/adviser/consolidation', '/grade-review']);
  });

  it('accepts any one of several permissions, like the route guard', () => {
    expect(paths(buildNavigation(STAFF_NAV_ITEMS, can('grading.approve')))).toContain('/grading-configurations');
    expect(paths(buildNavigation(STAFF_NAV_ITEMS, can('school.manage')))).toContain('/announcements');
  });

  it('uses the same permission list as the guarded route for every entry', () => {
    const table: Record<string, readonly string[]> = STAFF_ROUTE_PERMISSIONS;
    for (const item of STAFF_NAV_ITEMS) expect(item.anyPermission).toEqual(table[item.to]);
    expect(Object.keys(table).every((to) => STAFF_NAV_ITEMS.some((i) => i.to === to))).toBe(true);
  });

  it('keeps the original permission codes', () => {
    expect(STAFF_ROUTE_PERMISSIONS).toEqual({
      '/academic': ['academics.read'],
      '/announcements': ['academics.read', 'school.manage'],
      '/policies': ['policies.read'],
      '/grading-configurations': ['grading.draft', 'grading.approve', 'policies.read'],
      '/templates': ['templates.manage'],
      '/grade-review': ['results.finalize'],
      '/teacher/gradebook': ['assessments.manage_assigned'],
      '/adviser/consolidation': ['results.read_advisory', 'results.read_school', 'results.finalize'],
      '/teacher/ecr-upload': ['assessments.manage_assigned', 'results.revise'],
      '/teacher/ecr-review': ['assessments.manage_assigned', 'results.revise'],
    });
  });

  it('orders groups by school workflow and omits empty ones', () => {
    const groups = buildNavigation(STAFF_NAV_ITEMS, () => true);
    const order = NAV_GROUP_HEADINGS.map(([id]) => id);
    expect(groups.map((g) => g.id)).toEqual(order.filter((id) => id !== 'reports'));
  });
});

describe('development navigation', () => {
  const items = (enableTemplates: boolean) => devNavItems({ enableTemplates, unreadAnnouncements: 2 });

  it('keeps the grade review and template gates', () => {
    expect(paths(buildNavigation(items(false), can()))).not.toContain('/admin/grade-review');
    expect(paths(buildNavigation(items(false), can()))).not.toContain('/templates');
    expect(paths(buildNavigation(items(true), can('results.finalize')))).toEqual(
      expect.arrayContaining(['/admin/grade-review', '/templates']),
    );
  });

  it('keeps every previous destination', () => {
    expect(paths(buildNavigation(items(true), () => true)).sort()).toEqual(
      ['/', '/academic', '/account', '/admin/grade-review', '/community', '/records', '/teacher/gradebook', '/templates'],
    );
  });
});
