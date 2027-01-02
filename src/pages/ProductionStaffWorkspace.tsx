import type { ReactNode } from 'react';
import { Link, Navigate, Route, Routes } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUpRight,
  Bell,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  GraduationCap,
  Landmark,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { StaffAppShell } from '../components/layout/StaffAppShell';
import { PageContainer } from '../components/ui/PageContainer';
import { STAFF_ROUTE_PERMISSIONS } from '../data/navigation';
import { useAuth } from '../features/auth/AuthContext';
import { AcademicStructurePage } from './AcademicStructurePage';
import { ProductionAnnouncementsPage } from './ProductionAnnouncementsPage';
import { ProductionPoliciesPage } from './ProductionPoliciesPage';

function AccessDenied({ message }: { message: string }) {
  return (
    <PageContainer width="narrow">
      <h1 className="text-xl font-semibold">Access restricted</h1>
      <p className="text-sm text-ink-secondary">{message}</p>
      <Link className="text-sm font-medium text-navy underline" to="/admin">Return to school workspace</Link>
    </PageContainer>
  );
}

function PermissionRoute({ permission, children }: { permission: string; children: ReactNode }) {
  const { hasPermission } = useAuth();
  return hasPermission(permission)
    ? <>{children}</>
    : <AccessDenied message={`Your school role does not include the ${permission} permission.`} />;
}

function PermissionAnyRoute({ permissions, children }: { permissions: readonly string[]; children: ReactNode }) {
  const { hasPermission } = useAuth();
  return permissions.some(hasPermission)
    ? <>{children}</>
    : <AccessDenied message={`This workspace requires one of these permissions: ${permissions.join(', ')}.`} />;
}

type WorkspaceLink = {
  to: string;
  title: string;
  detail: string;
  permission: readonly string[];
  icon: typeof BookOpen;
  category: 'teaching' | 'school';
  action: string;
};

function WorkspaceCard({ item }: { item: WorkspaceLink }) {
  const Icon = item.icon;
  return (
    <Link
      to={item.to}
      className="group flex min-h-[174px] flex-col rounded-xl border border-line bg-surface p-5 transition duration-150 hover:-translate-y-0.5 hover:border-navy/50 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy"
    >
      <div className="flex items-start justify-between gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-navy-soft text-navy">
          <Icon className="h-5 w-5" aria-hidden="true" />
        </span>
        <ArrowUpRight className="h-4 w-4 text-ink-muted transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-navy" aria-hidden="true" />
      </div>
      <h3 className="mt-4 text-base font-semibold text-ink">{item.title}</h3>
      <p className="mt-1 flex-1 text-sm leading-relaxed text-ink-secondary">{item.detail}</p>
      <span className="mt-4 text-xs font-semibold text-navy">{item.action}</span>
    </Link>
  );
}

function WorkspaceHome() {
  const { activeMembership, memberships, profile, hasPermission, setActiveSchoolId } = useAuth();
  const school = activeMembership?.school;
  const roleLabels = activeMembership?.roles.map((role) => role.label).filter(Boolean) ?? [];
  const displayName = profile?.display_name?.trim().split(/\s+/)[0] || 'there';

  const workspaceLinks: WorkspaceLink[] = [
    { to: '/academic', title: 'School operations', detail: 'Manage school years, curricula, subjects, sections, student records, teachers, and class offerings.', permission: STAFF_ROUTE_PERMISSIONS['/academic'], icon: Landmark, category: 'school', action: 'Open operations' },
    { to: '/announcements', title: 'Announcements', detail: 'Publish and read school-wide announcements stored in the school workspace.', permission: STAFF_ROUTE_PERMISSIONS['/announcements'], icon: Bell, category: 'school', action: 'View announcements' },
    { to: '/policies', title: 'Policy registry', detail: 'Review policy references and maintain school-scoped policy drafts.', permission: STAFF_ROUTE_PERMISSIONS['/policies'], icon: ShieldCheck, category: 'school', action: 'Open policies' },
  ];
  const visibleLinks = workspaceLinks.filter((item) => item.permission.some(hasPermission));
  const teachingLinks = visibleLinks.filter((item) => item.category === 'teaching');
  const schoolLinks = visibleLinks.filter((item) => item.category === 'school');

  return (
    <PageContainer>
      <div className="space-y-7">
      <header className="relative overflow-hidden rounded-2xl border border-line bg-surface shadow-sm">
        <div className="h-1.5 bg-gradient-to-r from-navy via-navy to-gold" />
        <div className="flex flex-col gap-5 p-5 sm:flex-row sm:items-end sm:justify-between sm:p-7">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-navy">Your school workspace</p>
            <h1 className="mt-2 font-display text-2xl font-semibold tracking-tight sm:text-3xl">
              Good day, {displayName}.
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-secondary">
              A clear place to manage school operations, stay informed, and find the tools available to your role.
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center rounded-full bg-navy-soft px-3 py-1.5 text-xs font-semibold text-navy">{school?.name ?? 'Your school'}</span>
              {roleLabels.map((role) => <span key={role} className="inline-flex items-center rounded-full border border-line bg-canvas px-3 py-1.5 text-xs font-medium text-ink-secondary">{role}</span>)}
            </div>
            {memberships.length > 1 && (
              <label className="mt-4 block max-w-sm text-xs font-semibold text-ink-secondary">
                Active school
                <select
                  value={activeMembership?.school_id ?? ''}
                  onChange={(event) => setActiveSchoolId(event.target.value)}
                  className="mt-1 block min-h-[44px] w-full rounded-md border border-line bg-canvas px-3 text-sm font-normal text-ink"
                  aria-label="Choose active school"
                >
                  {memberships.map((membership) => (
                    <option key={membership.school_id} value={membership.school_id}>{membership.school.name}</option>
                  ))}
                </select>
              </label>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <span className="inline-flex items-center gap-2 rounded-full border border-line bg-canvas px-3 py-2 text-xs font-medium text-ink-secondary">
              <Users className="h-4 w-4" aria-hidden="true" />
              {memberships.length} {memberships.length === 1 ? 'school' : 'schools'}
            </span>
          </div>
        </div>
      </header>

      {teachingLinks.length > 0 && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-ink-muted">Teaching & assessment</p>
              <h2 className="mt-1 text-xl font-semibold">Your academic workspace</h2>
              <p className="mt-1 text-sm text-ink-secondary">Open the academic tools currently available to your account.</p>
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {teachingLinks.map((item) => <WorkspaceCard key={item.to} item={item} />)}
          </div>
        </section>
      )}

      {schoolLinks.length > 0 && (
        <section className="space-y-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-ink-muted">Administration</p>
            <h2 className="mt-1 text-xl font-semibold">School management</h2>
            <p className="mt-1 text-sm text-ink-secondary">Maintain school information, communication, and policy references.</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {schoolLinks.map((item) => <WorkspaceCard key={item.to} item={item} />)}
          </div>
        </section>
      )}

      {visibleLinks.length === 0 && (
        <section className="rounded-xl border border-line bg-surface p-6">
          <GraduationCap className="h-7 w-7 text-navy" aria-hidden="true" />
          <h2 className="mt-3 font-semibold">Your workspace is being prepared</h2>
          <p className="mt-1 text-sm text-ink-secondary">No modules are available for your role yet. Completed ECR upload is still being built. If you expected something here, ask your school administrator.</p>
        </section>
      )}

      <section className="overflow-hidden rounded-2xl border border-line bg-surface">
        <div className="flex flex-col gap-2 border-b border-line px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-ink-muted">EduCore approach</p>
            <h2 className="mt-1 text-lg font-semibold text-ink">A careful path from submission to release</h2>
          </div>
          <span className="text-xs text-ink-muted">Grade calculations remain with teachers in their official ECRs.</span>
        </div>
        <ol className="grid gap-0 sm:grid-cols-2 lg:grid-cols-5">
          {[
            { title: 'Submit', detail: 'File the completed source record.', icon: ClipboardList },
            { title: 'Review', detail: 'Check names, subjects, and entries.', icon: BookOpen },
            { title: 'Verify', detail: 'A second person checks the record.', icon: CheckCircle2 },
            { title: 'Consolidate', detail: 'Bring verified subject grades together.', icon: Users },
            { title: 'Authorize release', detail: 'An authorized person controls visibility.', icon: ShieldCheck },
          ].map((step, index) => {
            const Icon = step.icon;
            return (
              <li key={step.title} className="relative flex gap-3 border-b border-line px-5 py-4 last:border-b-0 sm:border-r sm:last:border-r-0 lg:flex-col lg:border-b-0">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-navy-soft text-navy"><Icon className="h-4 w-4" aria-hidden="true" /></span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-ink"><span className="mr-1.5 font-mono text-xs text-ink-muted">{String(index + 1).padStart(2, '0')}</span>{step.title}</p>
                  <p className="mt-1 text-xs leading-relaxed text-ink-secondary">{step.detail}</p>
                </div>
                {index < 4 && <ArrowRight className="absolute right-3 top-1/2 hidden h-4 w-4 -translate-y-1/2 text-ink-muted/60 lg:block" aria-hidden="true" />}
              </li>
            );
          })}
        </ol>
      </section>

      <footer className="border-t border-line pt-4 text-xs leading-relaxed text-ink-muted">
        Your access is determined by your active school membership and permissions. Database policies enforce access to school records; choosing a portal or changing this dashboard does not grant additional privileges.
      </footer>
      </div>
    </PageContainer>
  );
}

export function ProductionStaffWorkspace() {
  const { activeMembership } = useAuth();
  if (!activeMembership) return <AccessDenied message="An active school membership is required." />;
  return (
    <Routes>
      <Route element={<StaffAppShell />}>
        <Route path="/admin" element={<WorkspaceHome />} />
        <Route path="/academic" element={<PermissionRoute permission={STAFF_ROUTE_PERMISSIONS['/academic'][0]}><AcademicStructurePage showSignOut={false} /></PermissionRoute>} />
        <Route path="/announcements" element={<PermissionAnyRoute permissions={STAFF_ROUTE_PERMISSIONS['/announcements']}><ProductionAnnouncementsPage /></PermissionAnyRoute>} />
        <Route path="/policies" element={<PermissionRoute permission={STAFF_ROUTE_PERMISSIONS['/policies'][0]}><ProductionPoliciesPage /></PermissionRoute>} />
        <Route path="*" element={<Navigate to="/admin" replace />} />
      </Route>
    </Routes>
  );
}
