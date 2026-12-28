import type { ArchitectureLayer, DataFlowStep } from '../types/blueprint';

export const ARCHITECTURE_LAYERS: ArchitectureLayer[] = [
  {
    id: 'client-shell',
    label: 'Browser & Tablet Client',
    shortTitle: 'React + Vite Client',
    zone: 'untrusted',
    zoneLabel: 'Untrusted Zone',
    phase: 'Active foundation',
    summary:
      'The role-aware interface used by school administrators, principals, teachers, advisers, and students on supported devices.',
    beginnerAnalogy:
      'The school front desk: users can submit requests and view permitted records, but the interface cannot grant itself access to the records vault.',
    responsibilities: [
      'Render responsive school workflows for roster intake, ECR review, records, reports, and school operations.',
      'Validate form inputs for usability before sending requests to trusted services.',
      'Display role-appropriate screens while relying on backend and database enforcement.',
      'Keep browser storage limited to harmless UI preferences and non-sensitive state.',
    ],
    securityRules: [
      'Hiding a button in React is never treated as security; every protected action is checked server-side.',
      'Never include service-role keys, database passwords, or private API secrets in client code.',
      'Do not persist identifiable learner records in browser storage without a reviewed requirement.',
    ],
    communicatesWith: ['Trusted API over HTTPS with authenticated requests'],
    technologies: ['React', 'TypeScript', 'Vite', 'Tailwind CSS', 'React Router'],
  },
  {
    id: 'express-api',
    label: 'School Workflow API',
    shortTitle: 'Backend & Domain Services',
    zone: 'server',
    zoneLabel: 'Trusted Server Zone',
    phase: 'Planned · Incremental delivery',
    summary:
      'Coordinates identity, permissions, roster imports, PDF processing, review workflows, grade consolidation, reports, exports, and audit events.',
    beginnerAnalogy:
      'The registrar’s office: it verifies who is asking, checks their authority, and coordinates the correct workflow before records are changed or released.',
    responsibilities: [
      'Verify authenticated user tokens, active school membership, and scoped permissions.',
      'Validate payloads and file metadata before processing or persistence.',
      'Coordinate PDF extraction as an untrusted draft followed by human review.',
      'Enforce grade-revision, approval, release, export, and deletion permissions.',
      'Record auditable events for sensitive changes and decisions.',
    ],
    securityRules: [
      'Fail closed when identity, school scope, or permission is missing.',
      'Keep service credentials and private AI keys inside trusted server environments.',
      'Treat OCR, parser, and AI output as untrusted input until reviewed.',
      'Never calculate, recalculate, convert, or transmute official grades.',
    ],
    communicatesWith: [
      'Browser & Tablet Client',
      'PDF/OCR Processing Service',
      'Supabase Auth, PostgreSQL + RLS, and Private Storage',
      'Optional external AI service only after school opt-in and privacy review',
    ],
    technologies: ['Node.js', 'Express', 'TypeScript', 'Zod', 'Background Jobs'],
  },
  {
    id: 'pdf-processing',
    label: 'PDF & Document Processing',
    shortTitle: 'OCR · Extraction · Evidence',
    zone: 'server',
    zoneLabel: 'Trusted Server Zone',
    phase: 'Planned · ECR Digitization',
    summary:
      'Processes completed teacher ECR PDFs and optional roster PDFs, extracting candidate fields and preserving page/row evidence for human verification.',
    beginnerAnalogy:
      'A careful clerk reads a scanned document and drafts a transcription, while the teacher or authorized reviewer checks it against the original before it becomes an official record.',
    responsibilities: [
      'Validate PDF type, size, integrity, and school-scoped ownership.',
      'Preserve original source files and record processing/version metadata.',
      'Extract names and values with page, row, and bounding evidence where available.',
      'Flag ambiguous names, duplicates, missing fields, and conflicting context.',
      'Support correction and approval without silently guessing.',
    ],
    securityRules: [
      'Original PDFs remain private and are never replaced by OCR output.',
      'Extracted values remain pending until authorized human review.',
      'Do not send identifiable learner data to external AI services by default.',
      'Processing artifacts may be cleaned only when required source and audit evidence remain intact.',
    ],
    communicatesWith: ['School Workflow API', 'Private File Storage', 'Human Review Workspace'],
    technologies: ['PDF Parsing', 'OCR', 'Document Layout Analysis', 'Private Storage'],
  },
  {
    id: 'data-platform',
    label: 'School Data & Records Platform',
    shortTitle: 'PostgreSQL · Auth · Storage',
    zone: 'data',
    zoneLabel: 'Data & Storage Zone',
    phase: 'Database foundation and staged expansion',
    summary:
      'Stores school-isolated identities, academic structures, enrollment history, verified records, source documents, permissions, and audit history.',
    beginnerAnalogy:
      'A secure records room with a separate locked cabinet for every school and a register showing who accessed or changed each record.',
    responsibilities: [
      'Manage authentication identities and school memberships.',
      'Enforce school_id isolation through RLS and relational constraints.',
      'Preserve student identity and multi-year enrollment history.',
      'Store original ECR PDFs, roster sources, generated documents, and exports in private storage.',
      'Track versions, review states, approvals, releases, and audit events.',
    ],
    securityRules: [
      'Enable and test RLS on tenant-owned tables and storage objects.',
      'Never expose service-role credentials to the browser.',
      'Apply least-privilege policies to raw extraction data, source evidence, and exports.',
      'Use synthetic learner records in development and tests.',
    ],
    communicatesWith: ['Trusted API', 'Controlled Auth Client Flows', 'Private Storage'],
    technologies: ['Supabase PostgreSQL', 'Row Level Security', 'Supabase Auth', 'Supabase Storage'],
  },
  {
    id: 'ai-boundary',
    label: 'Optional External AI Boundary',
    shortTitle: 'Opt-in AI Assistance',
    zone: 'external-ai',
    zoneLabel: 'Restricted External Boundary',
    phase: 'Optional · Not required for core workflows',
    summary:
      'An optional service may assist with document classification or extraction suggestions only after explicit school opt-in and privacy review.',
    beginnerAnalogy:
      'An outside specialist who may help with a narrowly defined task only after the school approves what information can be shared.',
    responsibilities: [
      'Offer optional suggestions for difficult document layouts or field classification.',
      'Return draft suggestions with uncertainty indicators for human review.',
      'Keep the core workflow functional when external AI is disabled or unavailable.',
    ],
    securityRules: [
      'External AI processing of identifiable learner information is disabled by default.',
      'No learner data is sent without explicit school authorization and privacy review.',
      'AI never approves records, revises grades, releases reports, or calculates grades.',
    ],
    communicatesWith: ['Trusted API only, when explicitly enabled'],
    technologies: ['Optional provider adapter', 'Redaction controls', 'Audit logging'],
  },
];

export const MAIN_DATA_FLOW: DataFlowStep[] = [
  {
    id: 1,
    title: 'Roster Intake & Enrollment Review',
    from: 'School Administrator',
    to: 'Draft Student Roster',
    description:
      'An administrator pastes a roster or optionally uploads a PDF. EduCore parses surname-first and other selected formats into editable draft fields, flags ambiguity and duplicates, and waits for review and approval.',
    guardrail: 'Imported data never enrolls learners automatically; source evidence and corrections remain traceable.',
  },
  {
    id: 2,
    title: 'Completed ECR PDF Intake',
    from: 'Subject Teacher',
    to: 'Private Source Archive & Draft Extraction',
    description:
      'The teacher uploads a completed ECR PDF for an assigned subject, section, school year, and period. EduCore preserves the original and extracts existing teacher-entered values with source-page evidence.',
    guardrail: 'EduCore does not compute or change grades; extracted values remain pending review.',
  },
  {
    id: 3,
    title: 'Human Verification & Grade Consolidation',
    from: 'Teacher / Authorized Reviewer',
    to: 'Verified Consolidated Records',
    description:
      'Reviewers compare extracted values with the original PDF and approved roster. Authorized subject teachers or administrators correct subject values; advisers can view and flag issues but cannot directly revise them.',
    guardrail: 'Only verified values enter consolidation; approval and release remain controlled by authorized administrators.',
  },
  {
    id: 4,
    title: 'Reports, School-Year Export & Archival',
    from: 'Approved School Records',
    to: 'Reports & Downloadable Archive',
    description:
      'EduCore generates permitted reports and school-year export packages with manifests. Admins can export at school-year closing or while preparing the next school year, then download and store packages wherever the school chooses.',
    guardrail: 'Export is not deletion; retention review, legal holds, and authorized deletion approval are separate controls.',
  },
];

export const TRUST_ZONES = [
  {
    id: 'untrusted',
    title: 'Untrusted Zone',
    description: 'User devices, browsers, and tablets. Everything here can be inspected or modified by the user.',
  },
  {
    id: 'server',
    title: 'Trusted Server Zone',
    description: 'Authenticated school workflows, file validation, PDF extraction orchestration, permission checks, and audit events.',
  },
  {
    id: 'data',
    title: 'Data & Storage Zone',
    description: 'School-isolated PostgreSQL, authentication, private source documents, generated files, and audit metadata.',
  },
  {
    id: 'external-ai',
    title: 'Restricted External Boundary',
    description: 'Optional, school-authorized AI assistance only; disabled by default for identifiable learner information.',
  },
] as const;