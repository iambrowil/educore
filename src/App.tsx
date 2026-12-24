import { useEffect, useState } from 'react';
import { BrowserRouter, Link, Navigate, Route, Routes } from 'react-router-dom';
import { DeveloperConsoleHost } from './components/developer/DeveloperConsoleHost';
import { AppShell } from './components/layout/AppShell';
import { AuthProvider, useAuth } from './features/auth/AuthContext';
import { DeveloperProvider, useDeveloper } from './features/school/DeveloperContext';
import { SchoolProvider, useSchool } from './features/school/SchoolContext';
import { ThemeProvider } from './features/theme/ThemeContext';
import { AcademicStructurePage } from './pages/AcademicStructurePage';
import { AccountPage } from './pages/AccountPage';
import { AdminPortalPage } from './pages/AdminPortalPage';
import { ApplicantsPortalPage } from './pages/ApplicantsPortalPage';
import { ArchitecturePage } from './pages/ArchitecturePage';
import { DatabaseStrategyPage } from './pages/DatabaseStrategyPage';
import { GradebookPage } from './pages/GradebookPage';
import { LandingAuthPage } from './pages/LandingAuthPage';
import { LoginPage } from './pages/LoginPage';
import { ModuleFoundationPage } from './pages/ModuleFoundationPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { OverviewPage } from './pages/OverviewPage';
import { PoliciesApprovalsPage } from './pages/PoliciesApprovalsPage';
import { PolicyModelPage } from './pages/PolicyModelPage';
import { PortalGatewayPage } from './pages/PortalGatewayPage';
import { ReadinessPage } from './pages/ReadinessPage';
import { RecordsReportsPage } from './pages/RecordsReportsPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { RoadmapPage } from './pages/RoadmapPage';
import { SchoolHubPage } from './pages/SchoolHubPage';
import { StudentPortalPage } from './pages/StudentPortalPage';
import { TemplateLabPage } from './pages/TemplateLabPage';
import { TeacherGradebookPage } from './pages/TeacherGradebookPage';
import { GradeSubmissionReviewPage } from './pages/GradeSubmissionReviewPage';
import { StudentAcademicRecordsPage, type LinkedStudentProfile } from './pages/StudentAcademicRecordsPage';
import { supabase } from './lib/supabase';

function DeveloperRouteTrigger() {
  const { openDeveloper } = useDeveloper();
  useEffect(() => {
    openDeveloper();
  }, [openDeveloper]);
  return <Navigate to="/" replace />;
}

function ProductionIdentityGate() {
  const { isLoading, isConfigured, user, profile, memberships, dataError, signOut } = useAuth();
  const [studentProfiles, setStudentProfiles] = useState<LinkedStudentProfile[]>([]);
  const [studentLookupComplete, setStudentLookupComplete] = useState(false);
  const [studentLookupError, setStudentLookupError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const loadStudentIdentity = async () => {
      if (isLoading || !user || memberships.length > 0 || !profile?.is_active || !supabase) {
        if (!isLoading) setStudentLookupComplete(true);
        return;
      }
      setStudentLookupComplete(false);
      const { data, error } = await supabase.from('student_profiles')
        .select('id, school_id, student_number, first_name, middle_name, last_name, suffix')
        .eq('auth_user_id', user.id)
        .eq('status', 'active');
      if (!active) return;
      if (error) {
        setStudentLookupError('Could not verify the linked student profile. Confirm student-account migrations and RLS policies.');
        setStudentProfiles([]);
      } else {
        setStudentProfiles((data ?? []) as LinkedStudentProfile[]);
        setStudentLookupError(null);
      }
      setStudentLookupComplete(true);
    };
    void loadStudentIdentity();
    return () => { active = false; };
  }, [isLoading, user?.id, memberships.length, profile?.is_active]);

  if (isLoading) {
    return <main className="mx-auto max-w-2xl p-8 text-sm text-ink-secondary">Verifying your EduCore identity…</main>;
  }

  if (!isConfigured) {
    return (
      <main className="mx-auto max-w-2xl space-y-4 p-8">
        <h1 className="text-2xl font-semibold text-ink">Production authentication is not configured</h1>
        <p className="text-sm leading-relaxed text-ink-secondary">EduCore has disabled browser-local accounts in production. Configure Supabase Auth and the required database migrations before enabling school access.</p>
        <Link className="text-sm font-medium text-navy underline" to="/login">Open staff sign in</Link>
      </main>
    );
  }

  if (!user) return <Navigate to="/login" replace />;

  if (dataError || !profile?.is_active) {
    return (
      <main className="mx-auto max-w-2xl space-y-4 p-8">
        <h1 className="text-2xl font-semibold text-ink">School access is not available</h1>
        <p className="text-sm leading-relaxed text-ink-secondary">{dataError ?? 'Your EduCore profile is inactive.'}</p>
        <button className="rounded-md border border-line px-4 py-2 text-sm" onClick={() => void signOut()}>Sign out</button>
      </main>
    );
  }

  if (memberships.length === 0) {
    if (!studentLookupComplete) {
      return <main className="mx-auto max-w-2xl p-8 text-sm text-ink-secondary">Checking your linked student account…</main>;
    }
    if (studentProfiles.length > 0) return <StudentAcademicRecordsPage profiles={studentProfiles} />;
    return (
      <main className="mx-auto max-w-2xl space-y-4 p-8">
        <h1 className="text-2xl font-semibold text-ink">School access is not available</h1>
        <p className="text-sm leading-relaxed text-ink-secondary">{studentLookupError ?? 'Your account does not have an active school membership or a linked student record.'}</p>
        <button className="rounded-md border border-line px-4 py-2 text-sm" onClick={() => void signOut()}>Sign out</button>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-2xl space-y-4 p-8">
      <h1 className="text-2xl font-semibold text-ink">Production portal activation is pending</h1>
      <p className="text-sm leading-relaxed text-ink-secondary">Your Supabase identity and school membership were verified. Staff pages still need to be migrated from browser-local accounts and records to the database-backed identity model. Student accounts can access only their own published academic records.</p>
      <button className="rounded-md border border-line px-4 py-2 text-sm" onClick={() => void signOut()}>Sign out</button>
    </main>
  );
}

function AppRoutes() {
  const { currentUser, isStudent, isApplicant } = useSchool();

  // Signed-out visitors choose a dedicated portal address; each portal has its own login page.
  if (!currentUser) {
    return (
      <Routes>
        <Route path="/" element={<PortalGatewayPage />} />
        <Route path="/s/:schoolSlug" element={<PortalGatewayPage />} />
        <Route path="/student" element={<LandingAuthPage portalMode="student" />} />
        <Route path="/s/:schoolSlug/student" element={<LandingAuthPage portalMode="student" />} />
        <Route path="/faculty" element={<LandingAuthPage portalMode="faculty" />} />
        <Route path="/s/:schoolSlug/faculty" element={<LandingAuthPage portalMode="faculty" />} />
        <Route path="/applicants" element={<LandingAuthPage portalMode="applicants" />} />
        <Route
          path="/s/:schoolSlug/applicants"
          element={<LandingAuthPage portalMode="applicants" />}
        />
        <Route
          path="/register-school"
          element={<LandingAuthPage portalMode="faculty" startInSchoolRegister />}
        />
        {/* Faculty and Admin share one login door at /faculty. */}
        <Route path="/admin" element={<Navigate to="/faculty" replace />} />
        <Route path="/s/:schoolSlug/admin" element={<Navigate to="/faculty" replace />} />
        {/* Hidden direct route for the original owner / developer console. */}
        <Route path="/dev" element={<DeveloperRouteTrigger />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    );
  }

  // Students stay strictly inside their private Student Portal.
  if (isStudent) {
    return (
      <Routes>
        <Route path="/student" element={<StudentPortalPage />} />
        <Route path="/s/:schoolSlug/student" element={<StudentPortalPage />} />
        <Route path="/dev" element={<DeveloperRouteTrigger />} />
        <Route path="*" element={<Navigate to="/student" replace />} />
      </Routes>
    );
  }

  // Applicants stay strictly inside the Admissions Portal.
  if (isApplicant) {
    return (
      <Routes>
        <Route path="/applicants" element={<ApplicantsPortalPage />} />
        <Route path="/s/:schoolSlug/applicants" element={<ApplicantsPortalPage />} />
        <Route path="/dev" element={<DeveloperRouteTrigger />} />
        <Route path="*" element={<Navigate to="/applicants" replace />} />
      </Routes>
    );
  }

  // Faculty, Academic Coordinators, Principals, and School Admins.
  return (
    <Routes>
      <Route path="/admin" element={<AdminPortalPage />} />
      <Route path="/s/:schoolSlug/admin" element={<AdminPortalPage />} />
      <Route path="/dev" element={<DeveloperRouteTrigger />} />
      <Route path="/faculty" element={<Navigate to="/" replace />} />
      <Route path="/s/:schoolSlug/faculty" element={<Navigate to="/" replace />} />
      <Route path="/s/:schoolSlug" element={<Navigate to="/" replace />} />
      <Route path="/student" element={<Navigate to="/" replace />} />
      <Route path="/s/:schoolSlug/student" element={<Navigate to="/" replace />} />
      <Route path="/applicants" element={<Navigate to="/" replace />} />
      <Route path="/s/:schoolSlug/applicants" element={<Navigate to="/" replace />} />
      <Route path="/register-school" element={<Navigate to="/" replace />} />

      <Route element={<AppShell />}>
        <Route index element={<OverviewPage />} />
        <Route path="gradebook" element={<GradebookPage />} />
        <Route path="teacher/gradebook" element={<TeacherGradebookPage />} />
        <Route path="admin/grade-review" element={<GradeSubmissionReviewPage />} />
        <Route path="modules/gradebook" element={<Navigate to="/gradebook" replace />} />
        <Route path="records" element={<RecordsReportsPage />} />
        <Route path="modules/records" element={<Navigate to="/records" replace />} />
        <Route path="community" element={<SchoolHubPage />} />
        <Route path="templates" element={<TemplateLabPage />} />
        <Route path="modules/template-lab" element={<Navigate to="/templates" replace />} />
        <Route path="account" element={<AccountPage />} />
        <Route path="academic" element={<AcademicStructurePage />} />
        <Route path="modules/academic-structure" element={<Navigate to="/academic" replace />} />
        <Route path="policies" element={<PoliciesApprovalsPage />} />
        <Route path="modules/access-policy" element={<Navigate to="/policies" replace />} />
        <Route path="readiness" element={<ReadinessPage />} />
        <Route path="modules/:moduleId" element={<ModuleFoundationPage />} />
        <Route path="architecture" element={<ArchitecturePage />} />
        <Route path="database" element={<DatabaseStrategyPage />} />
        <Route path="policy-model" element={<PolicyModelPage />} />
        <Route path="roadmap" element={<RoadmapPage />} />
        <Route path="login" element={<Navigate to="/" replace />} />
        <Route path="reset-password" element={<ResetPasswordPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}

export default function App() {
  if (import.meta.env.PROD) {
    return (
      <ThemeProvider>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/reset-password" element={<ResetPasswordPage />} />
              <Route path="*" element={<ProductionIdentityGate />} />
            </Routes>
          </BrowserRouter>
        </AuthProvider>
      </ThemeProvider>
    );
  }

  // Browser-local portal functionality is confined to development/preview.
  return (
    <ThemeProvider>
      <SchoolProvider>
        <AuthProvider>
          <DeveloperProvider>
            <BrowserRouter>
              <AppRoutes />
              <DeveloperConsoleHost />
            </BrowserRouter>
          </DeveloperProvider>
        </AuthProvider>
      </SchoolProvider>
    </ThemeProvider>
  );
}
