import { useEffect } from 'react';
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

function DeveloperRouteTrigger() {
  const { openDeveloper } = useDeveloper();
  useEffect(() => {
    openDeveloper();
  }, [openDeveloper]);
  return <Navigate to="/" replace />;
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
