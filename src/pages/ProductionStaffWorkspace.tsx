import type { ReactNode } from 'react';
import { Link, Navigate, Route, Routes } from 'react-router-dom';
import {
  ArrowUpRight,
  Bell,
  BookOpen,
  ClipboardCheck,
  FileSpreadsheet,
  GraduationCap,
  Landmark,
  Settings2,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { useAuth } from '../features/auth/AuthContext';
import { AcademicStructurePage } from './AcademicStructurePage';
import { GradeSubmissionReviewPage } from './GradeSubmissionReviewPage';
import { TemplateLabPage } from './TemplateLabPage';
import { TeacherGradebookPage } from './TeacherGradebookPage';
import { ProductionAnnouncementsPage } from './ProductionAnnouncementsPage';
import { ProductionPoliciesPage } from './ProductionPoliciesPage';
import { ProductionGradingConfigurationsPage } from './ProductionGradingConfigurationsPage';

function AccessDenied({ message }: { message: string }) {
  return (
    <main className="mx-auto max-w-3xl space-y-3 p-6 text-ink">
      <h1 className="text-xl font-semibold">Access restricted</h1>
      <p className="text-sm text-ink-secondary">{message}</p>
      <Link className="text-sm font-medium text-navy underline" to="/admin">Return to school workspace</Link>
    </main>
  );
}

function PermissionRoute({ permission, children }: { permission: string; children: ReactNode }) {
  const { hasPermission } = useAuth();
  return hasPermission(permission)
    ? <>{children}</>
    : <AccessDenied message={`Your school role does not include the ${permission} permission.`} />;
}

function PermissionAnyRoute({ permissions, children }: { permissions: string[]; children: ReactNode }) {
  const { hasPermission } = useAuth();
  return permissions.some(hasPermission)
    ? <>{children}</>
    : <AccessDenied message={`This workspace requires one of these permissions: ${permissions.join(', ')}.`} />;
}

type WorkspaceLink = {
  to: string;
  title: string;
  detail: string;
  permission: string[];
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
  const { activeMembership, memberships, profile, hasPermission, setActiveSchoolId, signOut } = useAuth();
  const school = activeMembership?.school;
  const roleLabels = activeMembership?.roles.map((role) => role.label).filter(Boolean) ?? [];
  const displayName = profile?.display_name?.trim().split(/\s+/)[0] || 'there';

  const workspaceLinks: WorkspaceLink[] = [
    { to: '/teacher/gradebook', title: 'My gradebooks', detail: 'Open assigned classes, enter assessment results, and prepare grades for submission.', permission: ['assessments.manage_assigned'], icon: BookOpen, category: 'teaching', action: 'Open gradebook' },
    { to: '/grade-review', title: 'Grade review & publishing', detail: 'Review submitted class results, return work for correction, approve, and publish official records.', permission: ['results.finalize'], icon: ClipboardCheck, category: 'teaching', action: 'Review submissions' },
    { to: '/templates', title: 'ECR Template Lab', detail: 'Inspect macro-free Excel ECR files, review detected structure, and manage saved template versions.', permission: ['templates.manage'], icon: FileSpreadsheet, category: 'teaching', action: 'Open Template Lab' },
    { to: '/grading-configurations', title: 'Grading rules', detail: 'Configure assessment approaches, weights, conversion scales, and approval versions.', permission: ['grading.draft', 'grading.approve', 'policies.read'], icon: Settings2, category: 'teaching', action: 'Manage grading rules' },
    { to: '/academic', title: 'School operations', detail: 'Manage school years, curricula, subjects, sections, student records, teachers, and class offerings.', permission: ['academics.read'], icon: Landmark, category: 'school', action: 'Open operations' },
    { to: '/announcements', title: 'Announcements', detail: 'Publish and read school-wide announcements stored in the school workspace.', permission: ['academics.read', 'school.manage'], icon: Bell, category: 'school', action: 'View announcements' },
    { to: '/policies', title: 'Policy registry', detail: 'Review policy references and maintain school-scoped policy drafts.', permission: ['policies.read'], icon: ShieldCheck, category: 'school', action: 'Open policies' },
  ];
  const visibleLinks = workspaceLinks.filter((item) => item.permission.some(hasPermission));
  const teachingLinks = visibleLinks.filter((item) => item.category === 'teaching');
  const schoolLinks = visibleLinks.filter((item) => item.category === 'school');

  return (
    <main className="mx-auto w-full max-w-6xl space-y-8 p-4 text-ink sm:p-6 lg:p-8">
      <header className="overflow-hidden rounded-2xl border border-line bg-surface">
        <div className="h-1 bg-navy" />
        <div className="flex flex-col gap-5 p-5 sm:flex-row sm:items-end sm:justify-between sm:p-7">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-navy">EduCore · School workspace</p>
            <h1 className="mt-2 font-display text-2xl font-semibold tracking-tight sm:text-3xl">
              Welcome, {displayName}.
            </h1>
            <p className="mt-2 text-sm text-ink-secondary">
              {school?.name ?? 'Your school'}{roleLabels.length ? ` · ${roleLabels.join(' / ')}` : ''}
            </p>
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
            <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-canvas px-3 py-2 text-xs font-medium text-ink-secondary">
              <Users className="h-3.5 w-3.5" aria-hidden="true" />
              {memberships.length} school {memberships.length === 1 ? 'membership' : 'memberships'}
            </span>
            <button className="min-h-[40px] rounded-md border border-line px-3 py-2 text-sm font-medium hover:bg-canvas" onClick={() => void signOut()}>Sign out</button>
          </div>
        </div>
      </header>

      {teachingLinks.length > 0 && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-ink-muted">Teaching & assessment</p>
              <h2 className="mt-1 text-xl font-semibold">Your academic workspace</h2>
              <p className="mt-1 text-sm text-ink-secondary">Grade entry, ECR setup, and academic review in one place.</p>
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
            <p className="mt-1 text-sm text-ink-secondary">Maintain the academic structure, school communication, and policy references.</p>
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
          <p className="mt-1 text-sm text-ink-secondary">Your account is connected, but no workspace modules are currently assigned to your role. Ask your school administrator to review your permissions.</p>
        </section>
      )}

      <footer className="border-t border-line pt-4 text-xs leading-relaxed text-ink-muted">
        Your access is determined by your active Supabase school membership and permissions. The database enforces access to school records; choosing a portal or changing this dashboard does not grant additional privileges.
      </footer>
    </main>
  );
}

export function ProductionStaffWorkspace() {
  const { activeMembership } = useAuth();
  if (!activeMembership) return <AccessDenied message="An active school membership is required." />;
  return (
    <Routes>
      <Route path="/admin" element={<WorkspaceHome />} />
      <Route path="/academic" element={<PermissionRoute permission="academics.read"><AcademicStructurePage /></PermissionRoute>} />
      <Route path="/announcements" element={<PermissionAnyRoute permissions={['academics.read', 'school.manage']}><ProductionAnnouncementsPage /></PermissionAnyRoute>} />
      <Route path="/policies" element={<PermissionRoute permission="policies.read"><ProductionPoliciesPage /></PermissionRoute>} />
      <Route path="/grading-configurations" element={<PermissionAnyRoute permissions={['grading.draft', 'grading.approve', 'policies.read']}><ProductionGradingConfigurationsPage /></PermissionAnyRoute>} />
      <Route path="/templates" element={<PermissionRoute permission="templates.manage"><TemplateLabPage /></PermissionRoute>} />
      <Route path="/grade-review" element={<PermissionRoute permission="results.finalize"><GradeSubmissionReviewPage /></PermissionRoute>} />
      <Route path="/teacher/gradebook" element={<PermissionRoute permission="assessments.manage_assigned"><TeacherGradebookPage /></PermissionRoute>} />
      <Route path="*" element={<Navigate to="/admin" replace />} />
    </Routes>
  );
}
