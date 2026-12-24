import type { ReactNode } from 'react';
import { Link, Navigate, Route, Routes } from 'react-router-dom';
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

function WorkspaceHome() {
  const { activeMembership, memberships, profile, hasPermission, setActiveSchoolId, signOut } = useAuth();
  const school = activeMembership?.school;
  const links = [
    { to: '/academic', title: 'School operations', detail: 'School years, curricula, subjects, sections, student masterlist, teachers and class offerings.', permission: 'academics.read' },
    { to: '/announcements', title: 'Announcements', detail: 'Publish and read school-scoped announcements stored in Supabase.', permission: 'academics.read|school.manage' },
    { to: '/policies', title: 'Policy registry', detail: 'Read global references and create school-scoped policy drafts.', permission: 'policies.read' },
    { to: '/grading-configurations', title: 'Grading configurations', detail: 'Create and inspect versioned grading-rule drafts.', permission: 'grading.draft|grading.approve|policies.read' },
    { to: '/templates', title: 'ECR template lab', detail: 'Inspect macro-free Excel templates and save approved template records.', permission: 'templates.manage' },
    { to: '/grade-review', title: 'Grade submission review', detail: 'Review submitted class results and publication workflow.', permission: 'results.finalize' },
    { to: '/teacher/gradebook', title: 'Teacher gradebook', detail: 'Open assigned teaching and grade-entry workflows.', permission: 'assessments.manage_assigned' },
  ];
  return (
    <main className="mx-auto w-full max-w-5xl space-y-6 p-4 text-ink sm:p-6">
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-5">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-secondary">EduCore · Database-backed workspace</p>
          <h1 className="mt-1 text-2xl font-semibold">{school?.name ?? 'School workspace'}</h1>
          <p className="mt-1 text-sm text-ink-secondary">{profile?.display_name} · {activeMembership?.roles.map((r) => r.label).join(', ')}</p>
          {memberships.length > 1 && (
            <label className="mt-3 block max-w-sm text-xs font-medium text-ink-secondary">
              Active school
              <select
                value={activeMembership?.school_id ?? ''}
                onChange={(event) => setActiveSchoolId(event.target.value)}
                className="mt-1 block min-h-[42px] w-full rounded-md border border-line bg-surface px-3 text-sm text-ink"
                aria-label="Choose active school"
              >
                {memberships.map((membership) => (
                  <option key={membership.school_id} value={membership.school_id}>{membership.school.name}</option>
                ))}
              </select>
            </label>
          )}
        </div>
        <button className="rounded-md border border-line px-3 py-2 text-sm" onClick={() => void signOut()}>Sign out</button>
      </header>
      <section className="grid gap-3 sm:grid-cols-2">
        {links.filter((item) => item.permission.split('|').some(hasPermission)).map((item) => (
          <Link key={item.to} to={item.to} className="rounded-lg border border-line bg-surface p-4 transition hover:border-navy">
            <h2 className="font-semibold">{item.title}</h2>
            <p className="mt-2 text-sm text-ink-secondary">{item.detail}</p>
            <span className="mt-3 inline-block text-sm font-medium text-navy">Open workspace →</span>
          </Link>
        ))}
      </section>
      <p className="text-xs leading-relaxed text-ink-secondary">Access is determined by your active Supabase membership and database permissions. School data is not loaded from browser-local account records.</p>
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
      <Route path="/announcements" element={<PermissionAnyRoute permissions={["academics.read", "school.manage"]}><ProductionAnnouncementsPage /></PermissionAnyRoute>} />
      <Route path="/policies" element={<PermissionRoute permission="policies.read"><ProductionPoliciesPage /></PermissionRoute>} />
      <Route path="/grading-configurations" element={<PermissionAnyRoute permissions={["grading.draft", "grading.approve", "policies.read"]}><ProductionGradingConfigurationsPage /></PermissionAnyRoute>} />
      <Route path="/templates" element={<PermissionRoute permission="templates.manage"><TemplateLabPage /></PermissionRoute>} />
      <Route path="/grade-review" element={<PermissionRoute permission="results.finalize"><GradeSubmissionReviewPage /></PermissionRoute>} />
      <Route path="/teacher/gradebook" element={<PermissionRoute permission="assessments.manage_assigned"><TeacherGradebookPage /></PermissionRoute>} />
      <Route path="*" element={<Navigate to="/admin" replace />} />
    </Routes>
  );
}
