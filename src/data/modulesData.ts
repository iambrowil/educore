import type { PlannedModuleSpec } from '../types/blueprint';

export const PLANNED_MODULES: Record<string, PlannedModuleSpec> = {
  'academic-structure': {
    id: 'academic-structure',
    title: 'Academic Structure',
    route: '/modules/academic-structure',
    targetPhase: 'Phase 2',
    statusLabel: 'Planned · Not yet built',
    summary:
      'Manages schools, school years, configurable academic periods, grade levels, curricula, learning areas, sections, student enrollments, and teacher assignments without hardcoding four quarters.',
    plannedRoles: ['School Administrator', 'Principal', 'Class Adviser (read scoped)', 'Teacher (read scoped)'],
    coreCapabilities: [
      'School years owning their own academic-period calendar (3-term, 4-quarter, or custom approved periods)',
      'K–12 grade levels, curriculum versions, and subject/learning area catalogs',
      'Sections, advisory assignments, and teacher workload views',
      'Student enrollment timelines supporting transfers without erasing prior academic years',
    ],
    nonNegotiableRules: [
      'Never hardcode academic periods as four quarters.',
      'Archive rather than hard-delete closed years, sections, or past enrollments.',
      'Every record is strictly scoped by school_id using composite foreign keys.',
    ],
    prerequisites: ['Phase 0 Foundation Approval', 'Phase 1 Database, Auth & RLS'],
  },
  'template-lab': {
    id: 'template-lab',
    title: 'Excel Template Lab',
    route: '/modules/template-lab',
    targetPhase: 'Phases 3–5',
    statusLabel: 'Planned · Not yet built',
    summary:
      'Inspects uploaded .xlsx grading templates in private storage, maps detected headers and formulas with confidence indicators, and runs an administrator approval workflow before any rule becomes active.',
    plannedRoles: ['School Administrator', 'Principal (review/approve)', 'Super Administrator'],
    coreCapabilities: [
      'Private .xlsx upload with file validation, checksums, and immutable version history',
      'Read-only ExcelJS inspection of worksheets, merged cells, hidden rows/columns, and formula text',
      'Hybrid mapping interface with confidence indicators, warnings, and manual overrides',
      'Approve, Edit, Reject, Re-analyze, and Save as Draft workflow linked to the policy registry',
    ],
    nonNegotiableRules: [
      'Never execute arbitrary Excel formulas or macros from uploaded workbooks.',
      'Uploaded templates are structural inputs only—never automatically active policy rules.',
      'Published grading configurations are immutable; changes require a new reviewed version.',
    ],
    prerequisites: ['Phase 1 Database & Private Storage', 'Phase 2 Academic Structure'],
  },
  gradebook: {
    id: 'gradebook',
    title: 'Dynamic Gradebook',
    route: '/modules/gradebook',
    targetPhase: 'Phases 6–7',
    statusLabel: 'Planned · Not yet built',
    summary:
      'Generates a clean, tablet-friendly digital gradebook directly from the approved grading configuration assigned to a teacher’s section, subject, and academic period.',
    plannedRoles: ['Teacher (assigned classes only)', 'Class Adviser (advisory view)', 'Principal (review)'],
    coreCapabilities: [
      'Dynamic columns and entry modes built from the approved configuration version',
      'Simultaneous support for numerical scores, descriptive observations, rubrics, and competencies',
      'Server-validated score limits, missing-score indicators, and authorized exemption tracking',
      'Draft save confirmation, finalization locking, and audited revision workflow',
    ],
    nonNegotiableRules: [
      'All official calculations run in a deterministic TypeScript engine—never via AI.',
      'Every computed result stores the exact configuration version reference used.',
      'Teachers can only access classes and learners assigned to them.',
    ],
    prerequisites: ['Phase 5 Approved Configurations', 'Phase 6 Unit-Tested Calculation Engine'],
  },
  records: {
    id: 'records',
    title: 'Records & Reports',
    route: '/modules/records',
    targetPhase: 'Phase 8',
    statusLabel: 'Planned · Not yet built',
    summary:
      'Produces historically reproducible class records, student progress reports, competency summaries, and printable/exportable academic snapshots.',
    plannedRoles: ['School Administrator', 'Principal', 'Class Adviser', 'Student & Parent (own records only)'],
    coreCapabilities: [
      'Student academic histories spanning multiple school years and transfers',
      'Term/period grade summaries and competency progress reports',
      'Printable layouts and structured export generation from locked snapshots',
      'Clear separation between draft previews and finalized official reports',
    ],
    nonNegotiableRules: [
      'Activating a new grading configuration must never alter previously finalized reports.',
      'Students and parents may only access their own linked academic records.',
      'Synthetic learner records only during all development and testing.',
    ],
    prerequisites: ['Phase 2 Enrollment History', 'Phase 7 Finalized Gradebook Results'],
  },
  'access-policy': {
    id: 'access-policy',
    title: 'Access & Policy',
    route: '/modules/access-policy',
    targetPhase: 'Phase 1',
    statusLabel: 'Planned · Not yet built',
    summary:
      'Governs authentication, school memberships, flexible role-based permissions, Row Level Security isolation, audit logs, and the DepEd-aligned policy registry.',
    plannedRoles: ['Super Administrator', 'School Administrator', 'Principal (policy review)'],
    coreCapabilities: [
      'Secure login, logout, password recovery, and account activation/deactivation',
      'Flexible role definitions covering all seven initial EduCore user roles',
      'School-level tenant isolation enforced in backend middleware and PostgreSQL RLS',
      'Policy registry cataloging official issuances, dates, source documents, and superseded status',
    ],
    nonNegotiableRules: [
      'Never rely on frontend button hiding as a security boundary.',
      'Never invent DepEd rules, formulas, or unverified compliance claims.',
      'Never expose service-role keys or personal learner data to unauthorized tools.',
    ],
    prerequisites: ['Phase 0 Approval', 'Phase 1 Database Target Confirmation'],
  },
};
