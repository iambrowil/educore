import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/layout/AppShell';
import { ArchitecturePage } from './pages/ArchitecturePage';
import { DatabaseStrategyPage } from './pages/DatabaseStrategyPage';
import { ModuleFoundationPage } from './pages/ModuleFoundationPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { OverviewPage } from './pages/OverviewPage';
import { PolicyModelPage } from './pages/PolicyModelPage';
import { RoadmapPage } from './pages/RoadmapPage';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<AppShell />}>
          <Route index element={<OverviewPage />} />
          <Route path="architecture" element={<ArchitecturePage />} />
          <Route path="database" element={<DatabaseStrategyPage />} />
          <Route path="policy-model" element={<PolicyModelPage />} />
          <Route path="roadmap" element={<RoadmapPage />} />
          <Route path="modules/:moduleId" element={<ModuleFoundationPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
