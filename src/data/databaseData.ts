import type { DatabaseDomain } from '../types/blueprint';

export const DATABASE_DOMAINS: DatabaseDomain[] = [
  {
    id: 'identity',
    title: 'School & Identity',
    shortTitle: 'Identity',
    targetPhase: 'Phase 1',
    summary:
      'Establishes schools as isolated tenants, user profiles, school memberships, and flexible role definitions that can expand without rewriting authorization logic.',
    ownershipRule: 'Every membership links one user profile to one specific school_id.',
    keyConstraints: [
      'UUID primary keys on all entity tables to avoid exposing sequential record counts.',
      'Flexible role_definitions and membership_roles tables instead of a single hardcoded role column.',
      'Account activation and deactivation preserve historical authorship for grades and audit logs.',
    ],
    tables: [
      { name: 'schools', purpose: 'Tenant root representing each school deployment.', isolationKey: 'id (UUID root)', historyPolicy: 'Archive only' },
      { name: 'profiles', purpose: 'User display profile linked to auth identity.', isolationKey: 'auth_user_id', historyPolicy: 'Soft deactivate' },
      { name: 'school_memberships', purpose: 'Connects a user profile to a school with active status.', isolationKey: 'school_id', historyPolicy: 'Effective dates' },
      { name: 'role_definitions', purpose: 'Configurable role names and permission sets.', isolationKey: 'school_id (or global)', historyPolicy: 'Versioned' },
      { name: 'membership_roles', purpose: 'Assigns one or more roles to a school membership.', isolationKey: 'school_id', historyPolicy: 'Start/end dates' },
    ],
  },
  {
    id: 'academic',
    title: 'Academic Structure',
    shortTitle: 'Academic',
    targetPhase: 'Phase 2',
    summary:
      'Models school years, flexible academic periods (not hardcoded to four quarters), curricula, grade levels, learning areas, sections, enrollments, and teaching assignments.',
    ownershipRule: 'Every academic record carries school_id and uses composite foreign keys (school_id, ref_id).',
    keyConstraints: [
      'A school year owns its own academic_periods rows—supporting 3-term, 4-quarter, or custom approved calendars.',
      'Student transfers and section changes create new enrollment timeline records without erasing prior terms.',
      'Teacher assignments define exact access scope for gradebook authorization.',
    ],
    tables: [
      { name: 'school_years', purpose: 'Defines each academic year and calendar status.', isolationKey: 'school_id', historyPolicy: 'Lock when closed' },
      { name: 'academic_periods', purpose: 'Configurable terms, quarters, or semesters per school year.', isolationKey: 'school_id', historyPolicy: 'Retain per year' },
      { name: 'grade_levels', purpose: 'K–12 grade levels (Elementary, JHS, SHS).', isolationKey: 'school_id', historyPolicy: 'Archive only' },
      { name: 'curricula & curriculum_versions', purpose: 'Tracks applicable curriculum updates over time.', isolationKey: 'school_id', historyPolicy: 'Versioned' },
      { name: 'learning_areas', purpose: 'Subjects or learning areas tied to curriculum version.', isolationKey: 'school_id', historyPolicy: 'Archive only' },
      { name: 'sections', purpose: 'Class sections per school year and grade level.', isolationKey: 'school_id', historyPolicy: 'Archive only' },
      { name: 'teacher_assignments', purpose: 'Assigns teachers to sections, subjects, or advisory roles.', isolationKey: 'school_id', historyPolicy: 'Effective dates' },
      { name: 'student_enrollments', purpose: 'Tracks each student’s enrollment, section, and transfer history.', isolationKey: 'school_id', historyPolicy: 'Timeline preserved' },
    ],
  },
  {
    id: 'templates',
    title: 'Template Management',
    shortTitle: 'Templates',
    targetPhase: 'Phases 3–4',
    summary:
      'Stores metadata for uploaded Excel workbooks, worksheet inspection outputs, detected fields, manual administrator mappings, and observed formula text.',
    ownershipRule: 'Original uploaded .xlsx files live in private storage scoped by school_id.',
    keyConstraints: [
      'Original uploaded workbooks are immutable once saved; re-uploads create new template file versions.',
      'Formula observations store plain text only—never executable expressions.',
      'Mapping records explicitly track whether a link came from detection, AI suggestion, or manual admin correction.',
    ],
    tables: [
      { name: 'grading_templates', purpose: 'Logical container for a school’s uploaded workbook template.', isolationKey: 'school_id', historyPolicy: 'Versioned' },
      { name: 'template_files', purpose: 'Private storage path, checksum, uploader, and version.', isolationKey: 'school_id', historyPolicy: 'Immutable' },
      { name: 'template_analyses', purpose: 'Analysis run metadata, warnings, and review state.', isolationKey: 'school_id', historyPolicy: 'Append-only runs' },
      { name: 'template_worksheets', purpose: 'Detected worksheet names, dimensions, and hidden flags.', isolationKey: 'school_id', historyPolicy: 'Per analysis' },
      { name: 'template_fields & mappings', purpose: 'Detected headers, ranges, confidence levels, and admin overrides.', isolationKey: 'school_id', historyPolicy: 'Audited edits' },
      { name: 'template_formula_observations', purpose: 'Read-only text log of formulas found during inspection.', isolationKey: 'school_id', historyPolicy: 'Immutable snapshot' },
    ],
  },
  {
    id: 'grading',
    title: 'Grading Configuration',
    shortTitle: 'Grading Config',
    targetPhase: 'Phase 5',
    summary:
      'Separates authoritative policy issuances from school-approved grading configurations, calculation rules, transmutation/conversion scales, and approval signatures.',
    ownershipRule: 'Only administrator-approved configurations may be published or assigned to sections.',
    keyConstraints: [
      'Published grading_configurations are immutable; policy updates require creating a new version.',
      'Policy registry tracks issuing authority, issuance number, effective dates, and superseded issuances.',
      'Configurations link explicitly to compatible school years, grade levels, and academic periods.',
    ],
    tables: [
      { name: 'grading_policies', purpose: 'Policy registry separating official issuances from school adaptations.', isolationKey: 'school_id (or shared ref)', historyPolicy: 'Superseded flag' },
      { name: 'grading_configurations', purpose: 'Versioned rule set (draft → review → approved → archived).', isolationKey: 'school_id', historyPolicy: 'Immutable once published' },
      { name: 'grading_components', purpose: 'Weighted or unweighted assessment categories.', isolationKey: 'school_id', historyPolicy: 'Snapshot per version' },
      { name: 'calculation_definitions & rules', purpose: 'Explicit, supported calculation operations and rounding rules.', isolationKey: 'school_id', historyPolicy: 'Snapshot per version' },
      { name: 'grading_scales & levels', purpose: 'Conversion tables, descriptive labels, and mastery bands.', isolationKey: 'school_id', historyPolicy: 'Snapshot per version' },
      { name: 'configuration_approvals', purpose: 'Records reviewer, decision, timestamp, and rationale.', isolationKey: 'school_id', historyPolicy: 'Append-only' },
      { name: 'grading_assignments', purpose: 'Connects an approved config version to a section and subject.', isolationKey: 'school_id', historyPolicy: 'Locked per period' },
    ],
  },
  {
    id: 'assessment',
    title: 'Assessment Evidence',
    shortTitle: 'Assessment',
    targetPhase: 'Phases 6–7',
    summary:
      'Captures classroom assessment activities and learner evidence across all four compatible approaches: numerical, descriptive, rubric-based, and competency-based.',
    ownershipRule: 'Scoped to school_id, academic_period_id, and authorized teacher assignment.',
    keyConstraints: [
      'Scores are validated server-side against each activity’s maximum possible score.',
      'Missing scores, authorized exemptions, and accommodations are explicitly modeled—not disguised as zeros.',
      'One activity can simultaneously attach a rubric, a learning competency, and a numerical score.',
    ],
    tables: [
      { name: 'assessment_activities', purpose: 'Teacher-created activities tied to approved components.', isolationKey: 'school_id', historyPolicy: 'Soft archive' },
      { name: 'student_scores', purpose: 'Numerical raw scores, missing flags, and exemption codes.', isolationKey: 'school_id', historyPolicy: 'Audited revisions' },
      { name: 'competencies & evidence', purpose: 'Learning competencies, mastery indicators, and evidence notes.', isolationKey: 'school_id', historyPolicy: 'Preserved per period' },
      { name: 'rubrics, criteria & evaluations', purpose: 'Rubric definitions, performance levels, and learner evaluations.', isolationKey: 'school_id', historyPolicy: 'Versioned definitions' },
      { name: 'descriptive_observations & feedback', purpose: 'Narrative observations and progress summaries.', isolationKey: 'school_id', historyPolicy: 'Preserved per period' },
    ],
  },
  {
    id: 'results',
    title: 'Results & Audit Records',
    shortTitle: 'Results & Audit',
    targetPhase: 'Phases 7–8',
    summary:
      'Stores deterministically computed period results, itemized breakdowns, authorized post-finalization revisions, generated report snapshots, and system-wide audit logs.',
    ownershipRule: 'Every result row points to the exact grading_configuration_id version used to compute it.',
    keyConstraints: [
      'Updating next year’s grading configuration never alters existing grade_results rows.',
      'Authorized corrections after finalization create linked result_revisions with reason and actor.',
      'Audit logs are append-only to satisfy academic traceability and privacy accountability.',
    ],
    tables: [
      { name: 'grade_results', purpose: 'Final computed period outcome with config version link.', isolationKey: 'school_id', historyPolicy: 'Immutable when finalized' },
      { name: 'grade_result_details', purpose: 'Itemized component totals used to reproduce the result.', isolationKey: 'school_id', historyPolicy: 'Immutable snapshot' },
      { name: 'result_revisions', purpose: 'Authorized post-finalization corrections with reason log.', isolationKey: 'school_id', historyPolicy: 'Append-only' },
      { name: 'generated_reports', purpose: 'Snapshots of issued class records and learner reports.', isolationKey: 'school_id', historyPolicy: 'Reproducible snapshot' },
      { name: 'audit_logs', purpose: 'Append-only history of sensitive reads, edits, and approvals.', isolationKey: 'school_id', historyPolicy: 'Append-only' },
    ],
  },
];

export const DB_CORE_INVARIANTS = [
  {
    title: 'Composite Tenant Foreign Keys',
    detail:
      'Child tables reference parent tables using both school_id and the parent UUID so database constraints physically reject cross-school links.',
  },
  {
    title: 'No Destructive History Deletes',
    detail:
      'Academic years, enrollments, sections, and approved grading configurations are archived or locked—never wiped—preserving multi-year learner histories.',
  },
  {
    title: 'Incremental SQL Migrations',
    detail:
      'Beginning in Phase 1, schema changes will be delivered as small, numbered, reviewable migration files rather than one unstructured SQL script.',
  },
  {
    title: 'Synthetic Development Data Only',
    detail:
      'In accordance with the Philippine Data Privacy Act of 2012 (RA 10173), development and testing use synthetic records exclusively.',
  },
];
