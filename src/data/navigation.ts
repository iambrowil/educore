import type { LucideIcon } from 'lucide-react';
import {
  Bell,
  BookOpenCheck,
  ClipboardCheck,
  FileSearch,
  FileSpreadsheet,
  FileText,
  FileUp,
  FolderKanban,
  GraduationCap,
  LayoutGrid,
  MessageSquareText,
  Settings2,
  ShieldCheck,
  UserRound,
} from 'lucide-react';

/** Workflow groups. These organise navigation; they never grant access. */
export const NAV_GROUP_HEADINGS = [
  ['workspace', 'My Workspace'],
  ['students', 'Students & Classes'],
  ['ecr', 'ECR Digitization'],
  ['academic', 'Academic Records'],
  ['reports', 'Reports & Documents'],
  ['management', 'School Management'],
] as const;

export type NavGroupId = (typeof NAV_GROUP_HEADINGS)[number][0];

export interface NavItem {
  label: string;
  to: string;
  group: NavGroupId;
  icon: LucideIcon;
  /** Visible when the user holds at least one of these. Omit for items open to all staff. */
  anyPermission?: readonly string[];
  badge?: number;
}

export interface NavGroup {
  id: NavGroupId;
  heading: string;
  items: NavItem[];
}

export function buildNavigation(
  items: readonly NavItem[],
  hasPermission: (code: string) => boolean,
): NavGroup[] {
  const visible = items.filter((item) => !item.anyPermission || item.anyPermission.some(hasPermission));
  return NAV_GROUP_HEADINGS.map(([id, heading]) => ({
    id,
    heading,
    items: visible.filter((item) => item.group === id),
  })).filter((group) => group.items.length > 0);
}

/**
 * Permissions for the production staff routes. The route guards and the
 * navigation both read this table, so they cannot drift apart.
 */
export const STAFF_ROUTE_PERMISSIONS = {
  '/academic': ['academics.read'],
  '/announcements': ['academics.read', 'school.manage'],
  '/policies': ['policies.read'],
  '/grading-configurations': ['grading.draft', 'grading.approve', 'policies.read'],
  '/templates': ['templates.manage'],
  '/grade-review': ['results.finalize'],
  '/teacher/gradebook': ['assessments.manage_assigned'],
  '/adviser/consolidation': ['results.read_advisory', 'results.read_school', 'results.finalize'],
  '/teacher/ecr-upload': ['assessments.manage_assigned', 'results.revise'],
  '/teacher/ecr-review': ['assessments.manage_assigned', 'results.revise'],
} as const satisfies Record<string, readonly string[]>;

const staff = STAFF_ROUTE_PERMISSIONS;

/** Production staff experience (Supabase identity). */
export const STAFF_NAV_ITEMS: readonly NavItem[] = [
  { label: 'Home', to: '/admin', group: 'workspace', icon: LayoutGrid },
  { label: 'Announcements', to: '/announcements', group: 'workspace', icon: Bell, anyPermission: staff['/announcements'] },
  { label: 'School Operations', to: '/academic', group: 'students', icon: GraduationCap, anyPermission: staff['/academic'] },
  { label: 'ECR Template Lab', to: '/templates', group: 'ecr', icon: FileSpreadsheet, anyPermission: staff['/templates'] },
  { label: 'Upload ECR PDF', to: '/teacher/ecr-upload', group: 'ecr', icon: FileUp, anyPermission: staff['/teacher/ecr-upload'] },
  { label: 'Review ECR', to: '/teacher/ecr-review', group: 'ecr', icon: FileSearch, anyPermission: staff['/teacher/ecr-review'] },
  { label: 'My Gradebooks', to: '/teacher/gradebook', group: 'academic', icon: BookOpenCheck, anyPermission: staff['/teacher/gradebook'] },
  { label: 'Adviser Consolidation', to: '/adviser/consolidation', group: 'academic', icon: FileText, anyPermission: staff['/adviser/consolidation'] },
  { label: 'Grade Review', to: '/grade-review', group: 'academic', icon: ClipboardCheck, anyPermission: staff['/grade-review'] },
  { label: 'Grading Rules', to: '/grading-configurations', group: 'management', icon: Settings2, anyPermission: staff['/grading-configurations'] },
  { label: 'Policy Registry', to: '/policies', group: 'management', icon: ShieldCheck, anyPermission: staff['/policies'] },
];

/** Development/preview experience (browser-local identity). Same entries as before, regrouped. */
export function devNavItems(options: { enableTemplates: boolean; unreadAnnouncements: number }): NavItem[] {
  const items: NavItem[] = [
    { label: 'Dashboard', to: '/', group: 'workspace', icon: LayoutGrid },
    { label: 'School Hub', to: '/community', group: 'workspace', icon: MessageSquareText, badge: options.unreadAnnouncements },
    { label: 'Account & Settings', to: '/account', group: 'workspace', icon: UserRound },
    { label: 'Academic Setup', to: '/academic', group: 'students', icon: GraduationCap },
    { label: 'Class Gradebook', to: '/teacher/gradebook', group: 'academic', icon: BookOpenCheck },
    { label: 'Grade Review', to: '/admin/grade-review', group: 'academic', icon: ClipboardCheck, anyPermission: ['results.finalize'] },
    { label: 'Reports & Exports', to: '/records', group: 'reports', icon: FolderKanban },
  ];
  if (options.enableTemplates) {
    items.push({ label: 'Templates', to: '/templates', group: 'ecr', icon: FileSpreadsheet });
  }
  return items;
}

export const ROUTE_TITLES: Record<string, string> = {
  '/': 'Dashboard',
  '/gradebook': 'Gradebook Sandbox',
  '/teacher/gradebook': 'Class Gradebook',
  '/admin/grade-review': 'Grade Submission Review',
  '/modules/gradebook': 'Gradebook',
  '/records': 'Reports & Exports',
  '/modules/records': 'Reports & Exports',
  '/community': 'School Hub',
  '/templates': 'Templates',
  '/modules/template-lab': 'Templates',
  '/account': 'Account & Settings',
  '/academic': 'Academic Structure',
  '/modules/academic-structure': 'Academic Structure',
  '/policies': 'Policies & Approvals',
  '/modules/access-policy': 'Policies & Approvals',
  '/readiness': 'Launch Readiness',
  '/login': 'Sign In',
  '/reset-password': 'Reset Password',
  '/architecture': 'System Architecture',
  '/database': 'Database Strategy',
  '/policy-model': 'Policy & Grading Model',
  '/roadmap': 'Checklist',
};
