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
}

export interface NavGroupConfig {
  id: string;
  heading: string;
  items: NavItemConfig[];
}

export const NAVIGATION_GROUPS: NavGroupConfig[] = [
  {
    id: 'main',
    heading: 'Overview',
    items: [
      { label: 'Dashboard', to: '/', iconKey: 'overview' },
    ],
  },
  {
    id: 'workspaces',
    heading: 'School Workspaces',
    items: [
      { label: 'Academic Structure', to: '/academic', iconKey: 'academic' },
      { label: 'Excel Template Lab', to: '/templates', iconKey: 'templates' },
      { label: 'Policies & Approvals', to: '/policies', iconKey: 'policy' },
      { label: 'Dynamic Gradebook', to: '/gradebook', iconKey: 'gradebook' },
      { label: 'Records & Reports', to: '/records', iconKey: 'records' },
    ],
  },
  {
    id: 'system',
    heading: 'Administration',
    items: [
      { label: 'Launch Readiness', to: '/readiness', iconKey: 'access' },
    ],
  },
];

export const ROUTE_BREADCRUMBS: Record<string, { section: string; page: string }> = {
  '/': { section: 'Overview', page: 'Dashboard' },
  '/academic': { section: 'School Workspaces', page: 'Academic Structure' },
  '/modules/academic-structure': { section: 'School Workspaces', page: 'Academic Structure' },
  '/templates': { section: 'School Workspaces', page: 'Excel Template Lab' },
  '/modules/template-lab': { section: 'School Workspaces', page: 'Excel Template Lab' },
  '/policies': { section: 'School Workspaces', page: 'Policies & Approvals' },
  '/modules/access-policy': { section: 'School Workspaces', page: 'Policies & Approvals' },
  '/gradebook': { section: 'School Workspaces', page: 'Dynamic Gradebook' },
  '/modules/gradebook': { section: 'School Workspaces', page: 'Dynamic Gradebook' },
  '/records': { section: 'School Workspaces', page: 'Records & Reports' },
  '/modules/records': { section: 'School Workspaces', page: 'Records & Reports' },
  '/readiness': { section: 'Administration', page: 'Launch Readiness' },
  '/login': { section: 'Account', page: 'Staff Sign In' },
  '/reset-password': { section: 'Account', page: 'Reset Password' },
  '/account': { section: 'Account', page: 'Account & Membership' },
  // Direct-URL blueprint routes remain mapped gracefully without appearing in sidebar.
  '/architecture': { section: 'Reference', page: 'System Architecture' },
  '/database': { section: 'Reference', page: 'Database Strategy' },
  '/policy-model': { section: 'Reference', page: 'Policy & Grading Model' },
  '/roadmap': { section: 'Reference', page: 'Checklist' },
};
