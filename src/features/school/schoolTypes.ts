export type SchoolRole =
  | 'admin'
  | 'principal'
  | 'coordinator'
  | 'adviser'
  | 'teacher'
  | 'staff'
  | 'student'
  | 'applicant';

export type PortalArea = 'student' | 'faculty' | 'applicants';

export type ApplicationStatus =
  | 'draft'
  | 'submitted'
  | 'under_review'
  | 'accepted'
  | 'waitlisted';

export interface ApplicantRecord {
  gradeLevelApplying: string;
  strandOrTrack: string;
  previousSchool: string;
  contactNumber: string;
  guardianName: string;
  notes: string;
  status: ApplicationStatus;
  submittedAt?: string;
}

export type ChatChannel = 'general' | 'academics' | 'announcements';

export interface TeacherSubjectAssignment {
  id: string;
  subjectName: string;
  gradeLevel: string;
  sectionName: string;
}

export interface SchoolUserAccount {
  id: string;
  schoolSlug: string;
  username: string; // unique per school, case-insensitive
  displayName: string;
  role: SchoolRole;
  studentNumber?: string;
  applicantRecord?: ApplicantRecord;
  passwordSalt: string;
  passwordHash: string;
  subjectsHandled: TeacherSubjectAssignment[];
  isActive: boolean;
  createdAt: string;
}

export interface SchoolReportFormat {
  headerLine1: string;
  headerLine2: string;
  divisionLine: string;
  schoolIdCode: string;
  reportTitle: string;
  signatory1Name: string;
  signatory1Title: string;
  signatory2Name: string;
  signatory2Title: string;
  footerNote: string;
  logoDataUrl: string | null;
  attachedTemplateName: string | null;
}

export type SiteAccentKey = 'crimson' | 'navy' | 'forest' | 'plum' | 'slate';

export const SITE_ACCENT_OPTIONS: Array<{
  key: SiteAccentKey;
  label: string;
  swatchClass: string;
}> = [
  { key: 'crimson', label: 'Crimson', swatchClass: 'bg-[#880a27]' },
  { key: 'navy', label: 'Royal Navy', swatchClass: 'bg-[#14365d]' },
  { key: 'forest', label: 'Forest Pine', swatchClass: 'bg-[#1b4d3e]' },
  { key: 'plum', label: 'Deep Plum', swatchClass: 'bg-[#522059]' },
  { key: 'slate', label: 'Slate', swatchClass: 'bg-[#2d3748]' },
];

export interface SchoolPageDesign {
  heroEyebrow?: string;
  heroHeadline?: string;
  heroSubtitle?: string;
  heroImageDataUrl?: string | null;
  accent?: SiteAccentKey;
  hideSchoolDirectory?: boolean;
}

export interface SiteDesignConfig {
  heroEyebrow: string;
  heroHeadline: string;
  heroSubtitle: string;
  heroImageDataUrl: string | null;
  footerTagline: string;
  defaultAccent: SiteAccentKey;
  showSchoolDirectoryOnLanding: boolean;
}

export const DEFAULT_SITE_DESIGN: SiteDesignConfig = {
  heroEyebrow: '',
  heroHeadline: 'Select your access portal',
  heroSubtitle: '',
  heroImageDataUrl: null,
  footerTagline: '',
  defaultAccent: 'crimson',
  showSchoolDirectoryOnLanding: true,
};

export interface SchoolSettings {
  schoolSlug: string; // renders as educore.<schoolSlug>
  schoolName: string;
  activeSchoolYear: string;
  activePeriod: string;
  enableChat: boolean;
  enableTemplates: boolean;
  reportFormat: SchoolReportFormat;
  pageDesign?: SchoolPageDesign;
}

export interface RegisteredSchool extends SchoolSettings {
  id: string;
  createdAt: string;
}

export interface SchoolAnnouncement {
  id: string;
  schoolSlug: string;
  title: string;
  body: string;
  authorName: string;
  authorRole: SchoolRole;
  isPinned: boolean;
  createdAt: string;
}

export interface SchoolChatMessage {
  id: string;
  schoolSlug: string;
  channel: ChatChannel;
  senderId: string;
  senderName: string;
  senderRole: SchoolRole;
  body: string;
  createdAt: string;
  editedAt?: string;
}

export interface PrivateMessage {
  id: string;
  schoolSlug: string;
  senderId: string;
  senderName: string;
  senderRole: SchoolRole;
  recipientId: string;
  recipientName: string;
  body: string;
  createdAt: string;
  editedAt?: string;
}

export function isAdminOrCoordinatorRole(role: SchoolRole | undefined): boolean {
  return role === 'admin' || role === 'principal' || role === 'coordinator';
}

export function getDefaultPortalPath(role: SchoolRole): string {
  if (role === 'student') return '/student';
  if (role === 'applicant') return '/applicants';
  if (isAdminOrCoordinatorRole(role)) return '/admin';
  return '/';
}

export function formatRoleLabel(role: SchoolRole): string {
  switch (role) {
    case 'admin':
      return 'School Admin';
    case 'principal':
      return 'Principal';
    case 'coordinator':
      return 'Academic Coordinator';
    case 'adviser':
      return 'Class Adviser';
    case 'teacher':
      return 'Teacher';
    case 'staff':
      return 'Staff';
    case 'student':
      return 'Student';
    case 'applicant':
      return 'Applicant';
  }
}
