import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/layout/AppShell';
import { AuthProvider } from './features/auth/AuthContext';
import { ProtectedRoute } from './features/auth/ProtectedRoute';
import { AcademicStructurePage } from './pages/AcademicStructurePage';
import { AccountPage } from './pages/AccountPage';
import { ArchitecturePage } from './pages/ArchitecturePage';
import { DatabaseStrategyPage } from './pages/DatabaseStrategyPage';
import { GradebookPage } from './pages/GradebookPage';
import { LoginPage } from './pages/LoginPage';
import { ModuleFoundationPage } from './pages/ModuleFoundationPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { OverviewPage } from './pages/OverviewPage';
import { PoliciesApprovalsPage } from './pages/PoliciesApprovalsPage';
import { PolicyModelPage } from './pages/PolicyModelPage';
import { ReadinessPage } from './pages/ReadinessPage';
import { RecordsReportsPage } from './pages/RecordsReportsPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { RoadmapPage } from './pages/RoadmapPage';
import { TemplateLabPage } from './pages/TemplateLabPage';

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<AppShell />}>
            <Route index element={<OverviewPage />} />
            <Route path="architecture" element={<ArchitecturePage />} />
            <Route path="database" element={<DatabaseStrategyPage />} />
            <Route path="policy-model" element={<PolicyModelPage />} />
            <Route path="roadmap" element={<RoadmapPage />} />
            <Route path="academic" element={<AcademicStructurePage />} />
            <Route
              path="modules/academic-structure"
              element={<Navigate to="/academic" replace />}
            />
            <Route path="templates" element={<TemplateLabPage />} />
            <Route
              path="modules/template-lab"
              element={<Navigate to="/templates" replace />}
            />
            <Route path="policies" element={<PoliciesApprovalsPage />} />
            <Route
              path="modules/access-policy"
              element={<Navigate to="/policies" replace />}
            />
            <Route path="gradebook" element={<GradebookPage />} />
            <Route
              path="modules/gradebook"
              element={<Navigate to="/gradebook" replace />}
            />
            <Route path="records" element={<RecordsReportsPage />} />
            <Route
              path="modules/records"
              element={<Navigate to="/records" replace />}
            />
            <Route path="readiness" element={<ReadinessPage />} />
            <Route path="modules/:moduleId" element={<ModuleFoundationPage />} />
            <Route path="login" element={<LoginPage />} />
            <Route path="reset-password" element={<ResetPasswordPage />} />
            <Route
              path="account"
              element={
                <ProtectedRoute>
                  <AccountPage />
                </ProtectedRoute>
              }
            />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
