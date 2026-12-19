export interface NavItemConfig {
  label: string;
  to: string;
  iconKey:
    | 'overview'
    | 'architecture'
    | 'database'
    | 'policy'
    | 'roadmap'
    | 'academic'
    | 'templates'
    | 'gradebook'
    | 'records'
    | 'access';
  phaseTag: string;
}

export interface NavGroupConfig {
  id: string;
  heading: string;
  items: NavItemConfig[];
}

export const NAVIGATION_GROUPS: NavGroupConfig[] = [
  {
    id: 'blueprint',
    heading: 'Phase 0 Blueprint',
    items: [
      { label: 'Overview', to: '/', iconKey: 'overview', phaseTag: 'Phase 0' },
      { label: 'System Architecture', to: '/architecture', iconKey: 'architecture', phaseTag: 'Phase 0' },
      { label: 'Database Strategy', to: '/database', iconKey: 'database', phaseTag: 'Phase 0' },
      { label: 'Policy & Grading', to: '/policy-model', iconKey: 'policy', phaseTag: 'Phase 0' },
      { label: 'Development Roadmap', to: '/roadmap', iconKey: 'roadmap', phaseTag: 'Phase 0' },
    ],
  },
  {
    id: 'modules',
    heading: 'EduCore Workspaces',
    items: [
      { label: 'Academic Structure', to: '/academic', iconKey: 'academic', phaseTag: 'Phase 2' },
      { label: 'Excel Template Lab', to: '/templates', iconKey: 'templates', phaseTag: 'Phase 3–4' },
      { label: 'Policies & Approvals', to: '/policies', iconKey: 'policy', phaseTag: 'Phase 5' },
      { label: 'Dynamic Gradebook', to: '/gradebook', iconKey: 'gradebook', phaseTag: 'Phase 6–7' },
      { label: 'Records & Reports', to: '/records', iconKey: 'records', phaseTag: 'Phase 8' },
      { label: 'Launch Readiness', to: '/readiness', iconKey: 'access', phaseTag: 'Phase 9' },
    ],
  },
];

export const ROUTE_BREADCRUMBS: Record<string, { section: string; page: string }> = {
  '/': { section: 'Phase 0 Blueprint', page: 'Overview' },
  '/architecture': { section: 'Phase 0 Blueprint', page: 'System Architecture' },
  '/database': { section: 'Phase 0 Blueprint', page: 'Database Strategy' },
  '/policy-model': { section: 'Phase 0 Blueprint', page: 'Policy & Grading Model' },
  '/roadmap': { section: 'Phase 0 Blueprint', page: 'Development Roadmap' },
  '/academic': { section: 'Academic Workspace', page: 'Academic Structure' },
  '/modules/academic-structure': { section: 'Academic Workspace', page: 'Academic Structure' },
  '/templates': { section: 'Template Lab', page: 'Excel Template Lab' },
  '/modules/template-lab': { section: 'Template Lab', page: 'Excel Template Lab' },
  '/policies': { section: 'Governance & Approvals', page: 'Policies & Approvals' },
  '/modules/access-policy': { section: 'Governance & Approvals', page: 'Policies & Approvals' },
  '/gradebook': { section: 'Academic Workspace', page: 'Dynamic Gradebook' },
  '/modules/gradebook': { section: 'Academic Workspace', page: 'Dynamic Gradebook' },
  '/records': { section: 'Academic Workspace', page: 'Records & Reports' },
  '/modules/records': { section: 'Academic Workspace', page: 'Records & Reports' },
  '/readiness': { section: 'Production Readiness', page: 'Security & UAT Readiness' },
  '/login': { section: 'Authentication', page: 'Staff Sign In' },
  '/reset-password': { section: 'Authentication', page: 'Reset Password' },
  '/account': { section: 'Authentication', page: 'Account & Membership' },
};
