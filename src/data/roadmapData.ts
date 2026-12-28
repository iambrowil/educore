import type {
  AccountRequirement,
  ChecklistItem,
  EnvRequirement,
  RoadmapPhase,
} from '../types/blueprint';

export const ROADMAP_PHASES: RoadmapPhase[] = [
  {
    id: 'phase-0', phaseNumber: 0, title: 'Architecture & Project Foundation', status: 'active',
    goal: 'Maintain a reviewed, responsive foundation and keep the product blueprint aligned with approved school workflows.',
    deliverables: ['Tablet-first React, TypeScript, Vite, Tailwind & Router shell', 'Multi-tenant trust-boundary and database strategy', 'Product scope for PDF records, school operations, and role permissions', 'Documented environment placeholders and safe development workflow'],
    exitCriteria: 'Owner reviews the foundation and approves the next implementation milestone.',
  },
  {
    id: 'phase-1', phaseNumber: 1, title: 'Identity, Database & Tenant Security', status: 'planned',
    goal: 'Establish secure authentication, school memberships, role permissions, audit foundations, and database-enforced school isolation.',
    deliverables: ['Reviewed identity and academic ERD', 'Incremental PostgreSQL migrations and protected auth flows', 'RLS and storage policies for school-scoped data', 'Cross-school access tests using synthetic records'],
    exitCriteria: 'Automated tests prove one school cannot read or modify another school’s records.',
    moduleRoute: '/modules/access-policy',
  },
  {
    id: 'phase-2', phaseNumber: 2, title: 'Academic & School Structure', status: 'planned',
    goal: 'Configure school years, academic periods, grade levels, curricula, learning areas, sections, staff, and teaching assignments.',
    deliverables: ['School-specific academic calendars', 'Grade levels, curriculum and subject catalogs', 'Sections, adviser assignments, and teacher workload mapping'],
    exitCriteria: 'Different school years and school configurations can coexist without hardcoded period assumptions.',
    moduleRoute: '/modules/academic-structure',
  },
  {
    id: 'phase-3', phaseNumber: 3, title: 'Student Records & Roster Intake', status: 'planned',
    goal: 'Create persistent student identities and a safe enrollment workflow from pasted rosters or optional PDF roster uploads.',
    deliverables: ['Bulk-paste parser with explicit name-format selection', 'Optional PDF roster extraction into editable draft records', 'Duplicate and ambiguity review, approval, and enrollment history', 'Internal student number plus optional LRN'],
    exitCriteria: 'No imported roster enrolls a learner before review and approval; prior-year history remains linked.',
    moduleRoute: '/modules/records',
  },
  {
    id: 'phase-4', phaseNumber: 4, title: 'Completed ECR PDF Digitization', status: 'planned',
    goal: 'Receive teacher-completed ECR PDFs, preserve originals, and extract existing teacher-entered values with source evidence.',
    deliverables: ['Private PDF upload and integrity metadata', 'Document layout recognition and extraction of existing values', 'Page/row evidence, roster matching, and confidence flags', 'Human correction and review workspace'],
    exitCriteria: 'Every extracted candidate is traceable to its original PDF and remains pending until reviewed.',
    moduleRoute: '/modules/template-lab',
  },
  {
    id: 'phase-5', phaseNumber: 5, title: 'Verification & Grade Consolidation', status: 'planned',
    goal: 'Consolidate only verified teacher-issued values and present them through configurable school-approved templates.',
    deliverables: ['Configurable consolidated template builder with grade/program applicability', 'Subject teacher correction and administrator approval controls', 'Adviser read/flag workflow with no direct subject-grade editing', 'Explicit submitted, extracted, verified, approved, and released states'],
    exitCriteria: 'Consolidated views contain only verified values; no grade computation, conversion, or transmutation occurs.',
    moduleRoute: '/modules/gradebook',
  },
  {
    id: 'phase-6', phaseNumber: 6, title: 'Reports, Documents & Student History', status: 'planned',
    goal: 'Generate reliable school documents and reports from authorized, verified records while preserving student history.',
    deliverables: ['Student profiles and multi-year academic/enrollment history', 'Class lists, grade summaries, grading slips, and printable reports', 'QR-verifiable document references with minimal public disclosure', 'Searchable document organization and access history'],
    exitCriteria: 'Every released report is tied to approved source records and the correct student/school context.',
    moduleRoute: '/modules/records',
  },
  {
    id: 'phase-7', phaseNumber: 7, title: 'Attendance & QR Workflows', status: 'planned',
    goal: 'Support school attendance and secure QR-assisted identity/document workflows without exposing learner data in QR payloads.',
    deliverables: ['QR attendance workflow with anti-replay and authorization controls', 'Student identity QR using opaque references', 'Document verification using revocable server-side tokens', 'Attendance correction and audit history'],
    exitCriteria: 'QR payloads reveal no student personal information and attendance events are permission-checked and auditable.',
  },
  {
    id: 'phase-8', phaseNumber: 8, title: 'School Portals & Communications', status: 'planned',
    goal: 'Expand connected school operations for staff and learners with carefully scoped access.',
    deliverables: ['Role-specific admin, teacher, adviser, and student workspaces', 'Announcements and notifications scoped by school, grade, and section', 'Schedules, calendar, and teacher assignment views', 'Optional parent/guardian portal only after product-owner approval'],
    exitCriteria: 'Each role sees only the records and actions explicitly granted to that account.',
  },
  {
    id: 'phase-9', phaseNumber: 9, title: 'Data Export, Retention & Production Readiness', status: 'planned',
    goal: 'Provide school-controlled school-year exports, safe archival and retention workflows, and a verified production release process.',
    deliverables: ['Exports at school-year closing and during next-year preparation', 'Downloadable packages with manifest, checksums, and audit events', 'Configurable retention review, legal holds, and approved deletion controls', 'Security, performance, backup/recovery, and school acceptance testing'],
    exitCriteria: 'Exports never trigger deletion; historical student records remain protected and the school signs off on release.',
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
    label: 'Review policy authority, source evidence, and four record categories',
    howToVerify: 'Open Policy & Grading and confirm extraction is not grade computation and no invented DepEd rules appear.',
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
    purpose: 'Optional server-side AI provider key only after explicit school opt-in and privacy review; not required for core PDF workflows.',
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
