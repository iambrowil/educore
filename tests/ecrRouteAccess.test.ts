/**
 * Production ECR routes: the real workspace router, with identity and page bodies stubbed.
 * Role permission sets mirror the seeded roles after migrations 0002 and 0015.
 * This checks the frontend guards only; the database and API remain authoritative.
 */
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { buildNavigation, STAFF_NAV_ITEMS } from '../src/data/navigation';
import { ProductionStaffWorkspace } from '../src/pages/ProductionStaffWorkspace';

const auth = vi.hoisted(() => ({ permissions: [] as string[] }));
const stub = vi.hoisted(() => (name: string) => () => ({ [name]: () => `PAGE:${name}` }));

vi.mock('../src/features/auth/AuthContext', () => ({
  useAuth: () => ({
    activeMembership: { school_id: 's1', school: { name: 'Synthetic School' }, roles: [] },
    memberships: [{ school_id: 's1', school: { name: 'Synthetic School' } }],
    profile: { display_name: 'Synthetic Staff' },
    hasPermission: (code: string) => auth.permissions.includes(code),
    setActiveSchoolId: () => undefined,
  }),
}));
vi.mock('../src/components/layout/StaffAppShell', async () => {
  const { Outlet } = await import('react-router-dom');
  return { StaffAppShell: () => createElement(Outlet) };
});
vi.mock('../src/pages/AcademicStructurePage', stub('AcademicStructurePage'));
vi.mock('../src/pages/GradeSubmissionReviewPage', stub('GradeSubmissionReviewPage'));
vi.mock('../src/pages/TemplateLabPage', stub('TemplateLabPage'));
vi.mock('../src/pages/TeacherGradebookPage', stub('TeacherGradebookPage'));
vi.mock('../src/pages/ProductionAnnouncementsPage', stub('ProductionAnnouncementsPage'));
vi.mock('../src/pages/ProductionPoliciesPage', stub('ProductionPoliciesPage'));
vi.mock('../src/pages/ProductionGradingConfigurationsPage', stub('ProductionGradingConfigurationsPage'));
vi.mock('../src/pages/AdviserConsolidationPage', stub('AdviserConsolidationPage'));
vi.mock('../src/pages/TeacherEcrUploadPage', stub('TeacherEcrUploadPage'));
vi.mock('../src/pages/TeacherEcrReviewPage', stub('TeacherEcrReviewPage'));

const ROUTES = {
  '/adviser/consolidation': 'AdviserConsolidationPage',
  '/teacher/ecr-upload': 'TeacherEcrUploadPage',
  '/teacher/ecr-review': 'TeacherEcrReviewPage',
} as const;
type EcrRoute = keyof typeof ROUTES;
const UPLOAD_REVIEW: EcrRoute[] = ['/teacher/ecr-upload', '/teacher/ecr-review'];
const CONSOLIDATION: EcrRoute[] = ['/adviser/consolidation'];
const ALL: EcrRoute[] = [...CONSOLIDATION, ...UPLOAD_REVIEW];

function render(path: string) {
  return renderToStaticMarkup(
    createElement(MemoryRouter, { initialEntries: [path] }, createElement(ProductionStaffWorkspace)),
  );
}

function expectAccess(permissions: string[], allowed: EcrRoute[]) {
  auth.permissions = permissions;
  const menu = buildNavigation(STAFF_NAV_ITEMS, (code) => permissions.includes(code))
    .flatMap((group) => group.items.map((item) => item.to));
  const home = render('/admin');
  for (const route of ALL) {
    const ok = allowed.includes(route);
    const page = render(route);
    expect(page.includes(`PAGE:${ROUTES[route]}`), `${route} page`).toBe(ok);
    expect(page.includes('Access restricted'), `${route} denial`).toBe(!ok);
    expect(menu.includes(route), `${route} menu`).toBe(ok);
    expect(home.includes(`href="${route}"`), `${route} dashboard card`).toBe(ok);
  }
}

describe('ECR route access', () => {
  const cases: Array<[string, string[], EcrRoute[]]> = [
    ['no permissions', [], []],
    ['advisory read only', ['results.read_advisory'], CONSOLIDATION],
    ['school read only', ['results.read_school'], CONSOLIDATION],
    ['finalize only', ['results.finalize'], CONSOLIDATION],
    ['assigned assessments only', ['assessments.manage_assigned'], UPLOAD_REVIEW],
    ['revise only', ['results.revise'], UPLOAD_REVIEW],
    ['seeded teacher', ['academics.read', 'policies.read', 'grading.read_assigned', 'assessments.manage_assigned', 'results.read_assigned'], UPLOAD_REVIEW],
    ['seeded class adviser', ['academics.read', 'policies.read', 'grading.read_assigned', 'results.read_advisory'], CONSOLIDATION],
    ['seeded principal', ['results.read_school', 'results.revise', 'results.finalize'], ALL],
    ['seeded school admin', ['school.manage', 'academics.manage', 'results.read_school'], CONSOLIDATION],
    ['teacher who is also an adviser', ['assessments.manage_assigned', 'results.read_advisory'], ALL],
  ];
  it.each(cases)('%s', (_name, permissions, allowed) => expectAccess(permissions, allowed));
});

describe('ECR upload handoff', () => {
  const source = readFileSync(new URL('../src/pages/TeacherEcrUploadPage.tsx', import.meta.url), 'utf8');

  it('directs teachers to the existing review workspace and explains verification', () => {
    expect(source).toContain('href="/teacher/ecr-review"');
    expect(source).toContain('Review ECR</a>');
    expect(source).toContain('Grades do not enter class consolidation until an authorized reviewer verifies them.');
    expect(source).not.toContain('Teacher review and verified-grade promotion are still being built');
  });
});

describe('adviser consolidation stays read-only for subject grades', () => {
  const source = readFileSync(new URL('../src/pages/AdviserConsolidationPage.tsx', import.meta.url), 'utf8');

  it('writes no tables and calls only reads plus the correction request', () => {
    expect(source).not.toMatch(/\.(insert|update|upsert|delete)\s*\(\s*[{[]/);
    expect(source).not.toMatch(/\.from\(/);
    const rpcs = [...source.matchAll(/\.rpc\(\s*'([^']+)'/g)].map((match) => match[1]).sort();
    expect(rpcs).toEqual([
      'get_adviser_ecr_consolidation',
      'get_adviser_ecr_consolidation_options',
      'get_adviser_ecr_submission_files',
      'request_ecr_grade_correction',
    ]);
  });
});
