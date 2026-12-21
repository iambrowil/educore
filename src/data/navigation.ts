export interface NavItemConfig {
  label: string;
  to: string;
  iconKey:
    | 'overview'
    | 'gradebook'
    | 'records'
    | 'community'
    | 'templates'
    | 'academic'
    | 'review'
    | 'account';
}

export interface NavGroupConfig {
  id: string;
  heading: string;
  items: NavItemConfig[];
}

export const NAVIGATION_GROUPS: NavGroupConfig[] = [
  {
    id: 'workspace',
    heading: 'Workspace',
    items: [
      { label: 'Dashboard', to: '/', iconKey: 'overview' },
      { label: 'Class Gradebook', to: '/teacher/gradebook', iconKey: 'gradebook' },
      { label: 'Grade Review', to: '/admin/grade-review', iconKey: 'review' },
      { label: 'Reports & Exports', to: '/records', iconKey: 'records' },
      { label: 'School Hub', to: '/community', iconKey: 'community' },
      { label: 'Templates', to: '/templates', iconKey: 'templates' },
      { label: 'Academic Setup', to: '/academic', iconKey: 'academic' },
    ],
  },
  {
    id: 'profile',
    heading: 'Personal',
    items: [
      { label: 'Account & Settings', to: '/account', iconKey: 'account' },
    ],
  },
];

export const ROUTE_BREADCRUMBS: Record<string, { section: string; page: string }> = {
  '/': { section: 'Workspace', page: 'Dashboard' },
  '/gradebook': { section: 'Workspace', page: 'Gradebook Sandbox' },
  '/teacher/gradebook': { section: 'Workspace', page: 'Class Gradebook' },
  '/admin/grade-review': { section: 'School Administration', page: 'Grade Submission Review' },
  '/modules/gradebook': { section: 'Workspace', page: 'Gradebook' },
  '/records': { section: 'Workspace', page: 'Reports & Exports' },
  '/modules/records': { section: 'Workspace', page: 'Reports & Exports' },
  '/community': { section: 'Workspace', page: 'School Hub' },
  '/templates': { section: 'Workspace', page: 'Templates' },
  '/modules/template-lab': { section: 'Workspace', page: 'Templates' },
  '/account': { section: 'Personal', page: 'Account & Settings' },
  '/academic': { section: 'School Setup', page: 'Academic Structure' },
  '/modules/academic-structure': { section: 'School Setup', page: 'Academic Structure' },
  '/policies': { section: 'School Setup', page: 'Policies & Approvals' },
  '/modules/access-policy': { section: 'School Setup', page: 'Policies & Approvals' },
  '/readiness': { section: 'School Setup', page: 'Launch Readiness' },
  '/login': { section: 'Account', page: 'Sign In' },
  '/reset-password': { section: 'Account', page: 'Reset Password' },
  '/architecture': { section: 'Reference', page: 'System Architecture' },
  '/database': { section: 'Reference', page: 'Database Strategy' },
  '/policy-model': { section: 'Reference', page: 'Policy & Grading Model' },
  '/roadmap': { section: 'Reference', page: 'Checklist' },
};
