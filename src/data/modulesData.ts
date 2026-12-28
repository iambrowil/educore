import type { PlannedModuleSpec } from '../types/blueprint';

export const PLANNED_MODULES: Record<string, PlannedModuleSpec> = {
  'academic-structure': {
    id: 'academic-structure',
    title: 'Academic Structure',
    route: '/modules/academic-structure',
    targetPhase: 'Phase 2',
    statusLabel: 'Planned · Not yet built',
    summary:
      'Configures school years, academic periods, grade levels, curricula, learning areas, sections, student enrollments, and teacher assignments.',
    plannedRoles: ['School Administrator', 'Principal', 'Class Adviser (scoped)', 'Teacher (scoped)'],
    coreCapabilities: [
      'School-specific calendars with configurable academic periods',
      'K–12 grade levels, curriculum versions, and subject/learning area catalogs',
      'Sections, advisory assignments, and teacher workload views',
      'Enrollment timelines that preserve prior school-year and transfer history',
    ],
    nonNegotiableRules: [
      'Never hardcode every school to one academic calendar.',
      'Archive rather than hard-delete closed years, sections, or past enrollments.',
      'Every tenant-owned record is scoped by school_id and enforced by database constraints and RLS.',
    ],
    prerequisites: ['Phase 0 Foundation', 'Phase 1 Database, Auth & RLS'],
  },
  'template-lab': {
    id: 'template-lab',
    title: 'ECR PDF Scanner & Records',
    route: '/modules/template-lab',
    targetPhase: 'Phase 4',
    statusLabel: 'Planned · Product direction updated',
    summary:
      'Receives teachers’ completed ECR PDFs, preserves originals, extracts existing teacher-entered values, and prepares evidence-backed records for human review.',
    plannedRoles: ['Subject Teacher', 'School Administrator', 'Authorized Reviewer'],
    coreCapabilities: [
      'Private PDF upload with file validation, checksum, and source metadata',
      'Document and table recognition for names, existing grade values, subject, section, and period',
      'Page/row evidence linked to every extracted value',
      'Draft extraction, confidence indicators, and correction workflow',
    ],
    nonNegotiableRules: [
      'The original PDF remains preserved and retrievable under school-scoped access.',
      'Extraction never computes, recalculates, converts, or transmutates grades.',
      'Uncertain or conflicting values require human review before consolidation.',
    ],
    prerequisites: ['Phase 1 Database & Private Storage', 'Phase 2 Academic Structure', 'Phase 3 Student Records & Rosters'],
  },
  gradebook: {
    id: 'gradebook',
    title: 'Grade Consolidation',
    route: '/modules/gradebook',
    targetPhase: 'Phase 5',
    statusLabel: 'Planned · No grade calculation',
    summary:
      'Consolidates verified grade values already computed and submitted by subject teachers, using the school’s approved consolidated-report template.',
    plannedRoles: ['Class Adviser (view/flag)', 'Subject Teacher (own subject corrections)', 'Authorized Administrator'],
    coreCapabilities: [
      'Configurable consolidated template builder with grade-level and program applicability',
      'Live status for submitted, extracted, under review, verified, approved, and released records',
      'Adviser view of consolidated grades and source ECR PDFs within assigned sections',
      'Correction requests, authorized revisions, approval, and release history',
    ],
    nonNegotiableRules: [
      'EduCore never performs grade mathematics or changes teacher-computed values.',
      'Advisers may view and flag/request corrections but cannot directly revise subject grades.',
      'Only the responsible subject teacher or an authorized administrator may revise values, with audit history.',
      'Administrators retain approval and grade-release control.',
    ],
    prerequisites: ['Phase 3 Approved Rosters', 'Phase 4 Reviewed ECR Extractions'],
  },
  records: {
    id: 'records',
    title: 'Student Records, Reports & Documents',
    route: '/modules/records',
    targetPhase: 'Phase 6',
    statusLabel: 'Planned · Not yet built',
    summary:
      'Provides a centralized student record, searchable school documents, academic history, and reports generated from verified or approved records.',
    plannedRoles: ['School Administrator', 'Principal', 'Class Adviser', 'Teacher', 'Student (own records)'],
    coreCapabilities: [
      'Persistent student identity with internal student number and optional LRN',
      'Multi-year enrollment, section movement, promotion, retention, graduation, and transfer history',
      'Searchable, categorized documents and released school reports',
      'Printable class lists, student profiles, grade summaries, and grading slips',
    ],
    nonNegotiableRules: [
      'Promotion or a new school year never creates a duplicate student identity by default.',
      'Historical records remain linked and accessible according to approved retention rules.',
      'Student-facing access is limited to the authenticated learner’s own released records.',
    ],
    prerequisites: ['Phase 2 Academic Structure', 'Phase 3 Student Records & Rosters'],
  },
  'access-policy': {
    id: 'access-policy',
    title: 'Access, Roles & School Policy',
    route: '/modules/access-policy',
    targetPhase: 'Phase 1',
    statusLabel: 'Foundation · Planned expansion',
    summary:
      'Governs authentication, school memberships, flexible role-based permissions, tenant isolation, audit history, and verified policy references.',
    plannedRoles: ['Super Administrator', 'School Administrator', 'Principal', 'Authorized Staff'],
    coreCapabilities: [
      'Secure login, recovery, invitation, activation, and deactivation flows',
      'School-scoped roles and independently granted permissions',
      'Database-enforced tenant isolation and least-privilege access',
      'Policy registry for official issuances and clearly labeled school policies',
    ],
    nonNegotiableRules: [
      'Frontend button visibility is never a security boundary.',
      'Never invent DepEd rules or make unverified compliance claims.',
      'Never expose service-role keys or learner records to unauthorized tools or users.',
    ],
    prerequisites: ['Phase 0 Foundation', 'Phase 1 Database Target Confirmation'],
  },
};