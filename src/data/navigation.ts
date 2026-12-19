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
    heading: 'Planned Modules',
    items: [
      { label: 'Academic Structure', to: '/modules/academic-structure', iconKey: 'academic', phaseTag: 'Phase 2' },
      { label: 'Excel Template Lab', to: '/modules/template-lab', iconKey: 'templates', phaseTag: 'Phase 3–5' },
      { label: 'Dynamic Gradebook', to: '/modules/gradebook', iconKey: 'gradebook', phaseTag: 'Phase 6–7' },
      { label: 'Records & Reports', to: '/modules/records', iconKey: 'records', phaseTag: 'Phase 8' },
      { label: 'Access & Policy', to: '/modules/access-policy', iconKey: 'access', phaseTag: 'Phase 1' },
    ],
  },
];

export const ROUTE_BREADCRUMBS: Record<string, { section: string; page: string }> = {
  '/': { section: 'Phase 0 Blueprint', page: 'Overview' },
  '/architecture': { section: 'Phase 0 Blueprint', page: 'System Architecture' },
  '/database': { section: 'Phase 0 Blueprint', page: 'Database Strategy' },
  '/policy-model': { section: 'Phase 0 Blueprint', page: 'Policy & Grading Model' },
  '/roadmap': { section: 'Phase 0 Blueprint', page: 'Development Roadmap' },
  '/modules/academic-structure': { section: 'Planned Modules', page: 'Academic Structure' },
  '/modules/template-lab': { section: 'Planned Modules', page: 'Excel Template Lab' },
  '/modules/gradebook': { section: 'Planned Modules', page: 'Dynamic Gradebook' },
  '/modules/records': { section: 'Planned Modules', page: 'Records & Reports' },
  '/modules/access-policy': { section: 'Planned Modules', page: 'Access & Policy' },
  '/login': { section: 'Authentication', page: 'Staff Sign In' },
  '/reset-password': { section: 'Authentication', page: 'Reset Password' },
  '/account': { section: 'Authentication', page: 'Account & Membership' },
};
