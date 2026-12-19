import type {
  AccountRequirement,
  ChecklistItem,
  EnvRequirement,
  RoadmapPhase,
} from '../types/blueprint';

export const ROADMAP_PHASES: RoadmapPhase[] = [
  {
    id: 'phase-0',
    phaseNumber: 0,
    title: 'Architecture & Project Foundation',
    status: 'active',
    goal: 'Establish a clean, reviewed architecture, responsive tablet-first app shell, navigation structure, coding conventions, and environment setup before introducing database or auth complexity.',
    deliverables: [
      'System architecture & trust-boundary blueprint',
      'Multi-tenant database design strategy (no SQL migrations yet)',
      'Policy authority & 4-approach assessment model reference',
      'Tablet-first React, TypeScript, Vite, Tailwind & Router shell',
      'Documented environment variable placeholders (.env.example)',
    ],
    exitCriteria: 'Owner reviews layout on tablet/desktop and approves moving to Phase 1.',
  },
  {
    id: 'phase-1',
    phaseNumber: 1,
    title: 'Database & Authentication',
    status: 'planned',
    goal: 'Design the relational ERD, create incremental migrations, configure database and auth, implement school memberships and flexible roles, and verify Row Level Security isolation.',
    deliverables: [
      'Reviewed ERD covering identity & academic foundations',
      'Incremental numbered PostgreSQL migrations',
      'Protected authentication & session flows',
      'RLS policies verified against cross-school access attempts',
    ],
    exitCriteria: 'Automated isolation test proves School A cannot read or write School B records.',
    moduleRoute: '/modules/access-policy',
  },
  {
    id: 'phase-2',
    phaseNumber: 2,
    title: 'Academic Structure',
    status: 'planned',
    goal: 'Manage school years, configurable academic periods, grade levels, curricula, learning areas, sections, teachers, students, enrollments, and teaching assignments.',
    deliverables: [
      'Configurable academic period calendars (3-term, 4-quarter, custom)',
      'Student profiles preserving transfer & enrollment history',
      'Teacher profiles and section/subject assignment matrix',
    ],
    exitCriteria: 'Multiple school years with different period counts coexist cleanly.',
    moduleRoute: '/modules/academic-structure',
  },
  {
    id: 'phase-3',
    phaseNumber: 3,
    title: 'Excel Template Lab',
    status: 'planned',
    goal: 'Build secure, private .xlsx template upload, file validation, worksheet inspection, cell/formula text extraction, and template version management.',
    deliverables: [
      'Private storage upload with checksum & version tracking',
      'Read-only ExcelJS parser inspecting sheets, merges & hidden ranges',
      'Read-only workbook preview & formula text inventory',
    ],
    exitCriteria: 'Uploaded .xlsx workbooks are inspected without executing any macro or formula.',
    moduleRoute: '/modules/template-lab',
  },
  {
    id: 'phase-4',
    phaseNumber: 4,
    title: 'Template Interpretation',
    status: 'planned',
    goal: 'Map detected headers, assessment categories, max scores, and formulas into EduCore’s internal schema with confidence scores, warnings, and manual override controls.',
    deliverables: [
      'Hybrid automatic detection + optional redacted AI suggestion assist',
      'Manual field mapping controls for administrators',
      'Confidence levels and unsupported-formula flagging',
    ],
    exitCriteria: 'Ambiguous or missing headers are flagged for manual review instead of guessed silently.',
    moduleRoute: '/modules/template-lab',
  },
  {
    id: 'phase-5',
    phaseNumber: 5,
    title: 'Configuration Approval & Versioning',
    status: 'planned',
    goal: 'Implement draft validation, administrator review workflow (approve, edit, reject, re-analyze, draft), immutable publishing, and policy registry linking.',
    deliverables: [
      'Policy registry distinguishing official issuances from school adaptations',
      'Immutable published grading configuration versions',
      'Section/subject configuration assignment records',
    ],
    exitCriteria: 'Attempt to mutate a published configuration is rejected by backend and database.',
    moduleRoute: '/modules/template-lab',
  },
  {
    id: 'phase-6',
    phaseNumber: 6,
    title: 'Deterministic Calculation Engine',
    status: 'planned',
    goal: 'Implement pure, unit-tested calculation logic covering numerical, descriptive, rubric-based, and competency-based assessments with full historical reproducibility.',
    deliverables: [
      'Score validation, missing-score & exemption handling',
      'Weighted computation, conversion scales & rounding rules',
      'Unit test suite covering all 15 QA scenarios before live UI wiring',
    ],
    exitCriteria: 'Recomputing a historical period reproduces identical results using its original config version.',
    moduleRoute: '/modules/gradebook',
  },
  {
    id: 'phase-7',
    phaseNumber: 7,
    title: 'Dynamic Teacher Gradebook',
    status: 'planned',
    goal: 'Generate clean, tablet-friendly digital gradebooks directly from assigned approved configurations—no manual spreadsheet building for teachers.',
    deliverables: [
      'Dynamic entry grids driven strictly by approved config definitions',
      'Autosave confirmation, missing-score indicators & draft/finalize flows',
      'Authorized correction workflow with audit history',
    ],
    exitCriteria: 'Teachers only view and edit classes assigned to them; finalization locks entries.',
    moduleRoute: '/modules/gradebook',
  },
  {
    id: 'phase-8',
    phaseNumber: 8,
    title: 'Student Records & Reports',
    status: 'planned',
    goal: 'Generate reproducible class records, student progress reports, academic summaries, competency reports, and printable/exportable views.',
    deliverables: [
      'Multi-year academic history views preserving enrollment timelines',
      'Period, competency & class record report snapshots',
      'Clean tablet/desktop print & export views',
    ],
    exitCriteria: 'Historical reports stay identical after activating next year’s grading rules.',
    moduleRoute: '/modules/records',
  },
  {
    id: 'phase-9',
    phaseNumber: 9,
    title: 'Production Readiness',
    status: 'planned',
    goal: 'Run security audits, database and end-to-end Playwright testing, performance verification, backup/recovery checks, deployment, and school user acceptance testing.',
    deliverables: [
      'Security & RA 10173 privacy review',
      'Vitest + Playwright test coverage on critical workflows',
      'Render deployment, Supabase backups & UAT checklist',
    ],
    exitCriteria: 'All critical QA scenarios pass and school stakeholders sign off for rollout.',
  },
];

export const PHASE_0_CHECKLIST: ChecklistItem[] = [
  {
    id: 'arch-review',
    category: 'Architecture',
    label: 'Inspect the System Architecture & Trust Boundaries diagram',
    howToVerify: 'Open System Architecture and click each layer to review its security rules.',
  },
  {
    id: 'db-review',
    category: 'Architecture',
    label: 'Confirm the multi-tenant database strategy (school_id + composite keys)',
    howToVerify: 'Open Database Strategy and filter across all six planned domains.',
  },
  {
    id: 'policy-review',
    category: 'Architecture',
    label: 'Review the 5 Policy Authority Tiers and 4 Assessment Approaches',
    howToVerify: 'Open Policy & Grading and confirm no invented DepEd formulas appear.',
  },
  {
    id: 'tablet-nav',
    category: 'Foundation UI',
    label: 'Test sidebar collapse and drawer navigation on tablet or narrow view',
    howToVerify: 'Resize viewport below 1024px (or open on a tablet) and tap every link comfortably.',
  },
  {
    id: 'zero-fake',
    category: 'Foundation UI',
    label: 'Verify no fake student records or dead placeholder buttons exist',
    howToVerify: 'Visit the Planned Modules pages—each shows an honest Phase foundation state.',
  },
  {
    id: 'env-ready',
    category: 'Environment',
    label: 'Decide Phase 1 database target (External Supabase vs. AI Studio Cloud SQL)',
    howToVerify: 'Note your preference before replying to approve Phase 1.',
  },
  {
    id: 'repo-ready',
    category: 'Review',
    label: 'Confirm GitHub repository naming and branching plan for future commits',
    howToVerify: 'Keep main branch protected and commit each verified phase incrementally.',
  },
];

export const ENV_REQUIREMENTS: EnvRequirement[] = [
  {
    name: 'VITE_SUPABASE_URL',
    scope: 'Client',
    requiredInPhase: 'Phase 1',
    purpose: 'Public project endpoint for Supabase Auth and client SDK initialization.',
  },
  {
    name: 'VITE_SUPABASE_ANON_KEY',
    scope: 'Client',
    requiredInPhase: 'Phase 1',
    purpose: 'Public anonymous key restricted strictly by PostgreSQL Row Level Security.',
  },
  {
    name: 'SUPABASE_SERVICE_ROLE_KEY',
    scope: 'Server Only',
    requiredInPhase: 'Phase 1',
    purpose: 'Privileged server key for trusted backend tasks. Never prefix with VITE_.',
  },
  {
    name: 'API_PORT / NODE_ENV',
    scope: 'Server Only',
    requiredInPhase: 'Phase 1',
    purpose: 'Controls Express REST API port (3000 in preview) and runtime mode.',
  },
  {
    name: 'GEMINI_API_KEY',
    scope: 'Server Only',
    requiredInPhase: 'Optional · Phase 4',
    purpose: 'Server-side only key if enabling redacted template-header mapping assistance.',
  },
];

export const ACCOUNT_REQUIREMENTS: AccountRequirement[] = [
  {
    service: 'GitHub',
    roleInSystem: 'Source control, phase-by-phase commit history, and code backup.',
    whenNeeded: 'Phase 0 / before Phase 1',
    costTierNote: 'Free tier supports private repositories.',
  },
  {
    service: 'Supabase',
    roleInSystem: 'Target PostgreSQL database, Authentication, Row Level Security, and private Storage.',
    whenNeeded: 'Phase 1 (if staying on Supabase)',
    costTierNote: 'Free tier available for initial development; external to AI Studio.',
  },
  {
    service: 'Render',
    roleInSystem: 'Long-term hosting for the Node/Express API and web deployment.',
    whenNeeded: 'Phase 9 (Production)',
    costTierNote: 'Not needed during local Phase 0–8 development.',
  },
];
