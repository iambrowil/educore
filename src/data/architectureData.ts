import type { ArchitectureLayer, DataFlowStep } from '../types/blueprint';

export const ARCHITECTURE_LAYERS: ArchitectureLayer[] = [
  {
    id: 'client-shell',
    label: 'Browser & Tablet Client',
    shortTitle: 'React + Vite Client',
    zone: 'untrusted',
    zoneLabel: 'Untrusted Zone',
    phase: 'Active in Phase 0',
    summary:
      'The interactive interface used by administrators, principals, teachers, advisers, students, and parents on tablets and desktop computers.',
    beginnerAnalogy:
      'Think of this as the school front desk counter. Visitors can see forms and submit requests, but they are never allowed to walk straight into the filing vault behind the desk.',
    responsibilities: [
      'Render responsive, accessible views optimized for tablet portrait and desktop screens.',
      'Validate form inputs early for smooth feedback before sending requests to the API.',
      'Display role-appropriate screens while trusting the backend to enforce real access rules.',
      'Store only harmless UI preferences locally—never passwords, private keys, or official grade authority.',
    ],
    securityRules: [
      'Hiding a button in React is never treated as security; the backend and database verify every request.',
      'Never include service-role keys, database passwords, or private API secrets in client code.',
      'Avoid storing identifiable student records permanently in browser storage.',
    ],
    communicatesWith: ['Express REST API (HTTPS + Bearer token starting Phase 1)'],
    technologies: ['React 19', 'TypeScript', 'Vite', 'Tailwind CSS', 'React Router'],
  },
  {
    id: 'express-api',
    label: 'Node.js & Express REST API',
    shortTitle: 'Backend API Gateway',
    zone: 'server',
    zoneLabel: 'Trusted Server Zone',
    phase: 'Planned · Phase 1',
    summary:
      'A single, modular backend service that receives client requests, verifies identity and school membership, validates inputs, and coordinates domain workflows.',
    beginnerAnalogy:
      'Like the school registrar verifying your ID card, checking whether you teach that section, and confirming your request form is filled out properly before opening any record.',
    responsibilities: [
      'Verify authenticated user tokens on every protected endpoint.',
      'Check active school membership, role permissions, and assigned classes.',
      'Validate every incoming payload using Zod schemas before touching domain logic.',
      'Write append-only audit logs for sensitive changes such as grade revisions or approvals.',
    ],
    securityRules: [
      'Fail closed: reject requests immediately if identity, school scope, or role permission is missing.',
      'Keep secret keys strictly inside server environment variables.',
      'Validate file types, sizes, and worksheet limits on uploaded Excel workbooks.',
    ],
    communicatesWith: [
      'Browser & Tablet Client',
      'Excel Template Lab (read-only inspector)',
      'Deterministic Calculation Engine',
      'Supabase Auth, PostgreSQL + RLS, and Private Storage',
    ],
    technologies: ['Node.js', 'Express', 'TypeScript', 'Zod'],
  },
  {
    id: 'excel-lab',
    label: 'Excel Template Lab',
    shortTitle: 'Read-Only Inspector',
    zone: 'server',
    zoneLabel: 'Trusted Server Zone',
    phase: 'Planned · Phases 3–4',
    summary:
      'Inspects uploaded .xlsx grading templates to extract worksheet names, headers, merged cells, score ranges, and observed formulas as structured review data.',
    beginnerAnalogy:
      'Like photocopying a paper grade sheet and highlighting its boxes with a marker—never letting the paper sheet run instructions inside the school office.',
    responsibilities: [
      'Validate uploaded .xlsx file integrity and save the original workbook in private storage.',
      'Read multiple worksheets, hidden rows/columns, headers, and merged cell regions.',
      'Record observed formulas as plain text descriptions for human inspection.',
      'Assign confidence indicators and flag unsupported or ambiguous cells.',
    ],
    securityRules: [
      'Never execute arbitrary Excel formulas or macros from uploaded files.',
      'Uploaded Excel files are structural inputs only—never automatically active policy rules.',
      'Every interpreted mapping requires explicit administrator review and approval.',
    ],
    communicatesWith: ['Express REST API', 'Private File Storage', 'Optional External AI Boundary'],
    technologies: ['ExcelJS (read-only)', 'Zod', 'Private Storage'],
  },
  {
    id: 'calc-engine',
    label: 'Deterministic Calculation Engine',
    shortTitle: 'Pure Grading Engine',
    zone: 'server',
    zoneLabel: 'Trusted Server Zone',
    phase: 'Planned · Phase 6',
    summary:
      'A pure TypeScript calculation module that computes scores and grades exclusively from administrator-approved, versioned grading configurations.',
    beginnerAnalogy:
      'A sealed scientific calculator locked to the exact rulebook signed by the principal for that school year—given the same inputs, it always produces the exact same answer.',
    responsibilities: [
      'Validate entered scores against highest possible scores and approved exemptions.',
      'Execute only explicitly supported, unit-tested calculation operations.',
      'Support numerical, descriptive, rubric-based, and competency-based assessments together.',
      'Attach the exact configuration version reference to every computed result.',
    ],
    securityRules: [
      'Never call an AI model to compute or finalize official student grades.',
      'Never mutate a published grading configuration or silently overwrite finalized grades.',
      'Verify every operation with automated unit tests before releasing to teachers.',
    ],
    communicatesWith: ['Express REST API', 'PostgreSQL (approved configs & results)'],
    technologies: ['Pure TypeScript', 'Vitest unit test suite'],
  },
  {
    id: 'data-platform',
    label: 'Supabase Data & Auth Platform',
    shortTitle: 'PostgreSQL · Auth · Storage',
    zone: 'data',
    zoneLabel: 'Data & Storage Zone',
    phase: 'Planned · Phase 1',
    summary:
      'Holds user authentication, multi-tenant PostgreSQL tables protected by Row Level Security (RLS), and private file storage for uploaded templates and official policy documents.',
    beginnerAnalogy:
      'The fireproof records room where every school has its own locked cabinet—even if someone uses the wrong key, the lock refuses to open another school’s drawer.',
    responsibilities: [
      'Manage secure sign-in, password recovery, and session revocation.',
      'Enforce school-level tenant isolation directly inside PostgreSQL via RLS policies.',
      'Preserve composite foreign keys (school_id + entity_id) to block cross-school linking.',
      'Store original .xlsx files and policy issuance PDFs inside private, access-controlled buckets.',
    ],
    securityRules: [
      'Keep Row Level Security enabled on every tenant-owned table.',
      'Do not expose the service-role key outside trusted server routines.',
      'Note: AI Studio does not provision Supabase natively; Phase 1 can connect your own Supabase project or evaluate AI Studio Cloud SQL PostgreSQL.',
    ],
    communicatesWith: ['Express REST API', 'Controlled Auth Client Flows'],
    technologies: ['Supabase PostgreSQL', 'Row Level Security', 'Supabase Auth', 'Supabase Storage'],
  },
  {
    id: 'ai-boundary',
    label: 'Optional AI Interpretation Boundary',
    shortTitle: 'Redacted Structure Assist',
    zone: 'external-ai',
    zoneLabel: 'Restricted External Boundary',
    phase: 'Optional · Phase 4',
    summary:
      'May optionally help administrators map ambiguous Excel template column headers and labels to EduCore’s internal schema—strictly as draft suggestions.',
    beginnerAnalogy:
      'Like asking a consultant to look at a blank template form with all student names removed and suggest what each column heading might mean.',
    responsibilities: [
      'Suggest candidate mappings for unrecognized headers or assessment component labels.',
      'Attach uncertainty/confidence notes so administrators review every suggestion.',
    ],
    securityRules: [
      'Never send identifiable student names, learner numbers, or grades to external AI tools (RA 10173).',
      'Never allow AI output to publish a configuration automatically.',
      'Never allow AI to compute, adjust, or approve official student grades.',
    ],
    communicatesWith: ['Excel Template Lab (anonymized structure text only)'],
    technologies: ['Server-side Gemini API proxy (strictly redacted payloads)'],
  },
];

export const MAIN_DATA_FLOW: DataFlowStep[] = [
  {
    id: 1,
    title: 'Template Upload & Inspection',
    from: 'School Administrator',
    to: 'Excel Template Lab',
    description:
      'An administrator uploads an .xlsx workbook. The server validates it, saves the original copy in private storage, and reads headers, ranges, and formula text without executing macros.',
    guardrail: 'No uploaded workbook becomes active automatically.',
  },
  {
    id: 2,
    title: 'Mapping, Review & Approval',
    from: 'Draft Interpretation',
    to: 'Published Configuration',
    description:
      'The administrator reviews detected components, corrects any uncertain mappings, links the applicable policy reference, and formally approves an immutable configuration version.',
    guardrail: 'Approval requires authorized role permission and audit logging.',
  },
  {
    id: 3,
    title: 'Dynamic Gradebook Assignment',
    from: 'Published Configuration',
    to: 'Teacher Gradebook',
    description:
      'When assigned to a section, learning area, and academic period, EduCore generates the digital gradebook fields directly from that approved configuration version.',
    guardrail: 'Teachers only access sections and subjects assigned to them.',
  },
  {
    id: 4,
    title: 'Deterministic Computation & Record Preservation',
    from: 'Validated Scores & Evidence',
    to: 'Grade Results & Reports',
    description:
      'The deterministic calculation engine computes results using the locked configuration version. Finalized results and reports keep their exact historical link even if rules change next year.',
    guardrail: 'Corrections create versioned revisions—never silent overwrites.',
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
    description: 'Node.js/Express API, read-only Excel inspection, and pure deterministic grading calculations.',
  },
  {
    id: 'data',
    title: 'Data & Storage Zone',
    description: 'PostgreSQL with Row Level Security, authentication sessions, and private file buckets.',
  },
  {
    id: 'external-ai',
    title: 'Restricted External Boundary',
    description: 'Optional future Phase 4 AI helper receiving only blank, anonymized template structures—never student data.',
  },
] as const;
