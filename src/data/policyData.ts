import type { AssessmentApproach, PolicyAuthorityTier } from '../types/blueprint';

export const POLICY_AUTHORITY_TIERS: PolicyAuthorityTier[] = [
  {
    rank: 1,
    title: 'Official Policy Requirements',
    authorityLevel: 'Highest Authority',
    description:
      'Issued directives such as DepEd Orders, memoranda, and applicable curriculum guidelines stored with issuance number, publication date, effective date, and verification status.',
    canPublishDirectly: false,
    exampleInPractice:
      'Recorded in the policy registry with source PDF and superseded status—never assumed current without verification.',
  },
  {
    rank: 2,
    title: 'School-Approved Adaptations',
    authorityLevel: 'Institutional Policy',
    description:
      'Documented school-specific policies permitted within applicable official guidelines (for example, private-school calendar structures or supplementary formative checks).',
    canPublishDirectly: false,
    exampleInPractice:
      'Tagged clearly as a school adaptation and linked to the school year and grade levels where it applies.',
  },
  {
    rank: 3,
    title: 'Uploaded Workbook Structures',
    authorityLevel: 'Structural Input Only',
    description:
      'Layouts, column headers, merged cells, and formula text read from an uploaded .xlsx template during Template Lab inspection.',
    canPublishDirectly: false,
    exampleInPractice:
      'Treated strictly as a draft reference—even if a formula exists in Excel, EduCore does not trust or execute it automatically.',
  },
  {
    rank: 4,
    title: 'AI-Generated Interpretations',
    authorityLevel: 'Draft Assistance Only',
    description:
      'Optional suggestions proposing how ambiguous spreadsheet headers map to internal EduCore fields, always labeled with confidence and uncertainty notes.',
    canPublishDirectly: false,
    exampleInPractice:
      'Uses anonymized template structure only (no student data) and can never approve rules or calculate official grades.',
  },
  {
    rank: 5,
    title: 'Administrator-Approved Configurations',
    authorityLevel: 'Active System Rule',
    description:
      'The only artifact allowed to drive a live teacher gradebook and deterministic calculation engine—versioned, signed off, and immutable once published.',
    canPublishDirectly: true,
    exampleInPractice:
      'Locks exact grading rules for a school year and academic period so past reports stay reproducible.',
  },
];

export const ASSESSMENT_APPROACHES: AssessmentApproach[] = [
  {
    id: 'numerical',
    title: 'Numerical Grading',
    tagline: 'Structured scores, weights, conversions, and rounding rules',
    description:
      'Supports raw scores, maximum possible scores, percentage scores, configurable component weights, approved grade conversion tables, and explicit precision/rounding settings.',
    keyElements: [
      'Raw score & highest possible score validation',
      'Missing score vs. authorized exemption tracking',
      'Configurable component weights & conversion tables',
      'Deterministic rounding & precision rules',
    ],
    compatibilityNote: 'Can operate independently or aggregate results linked to rubrics and competencies.',
    k12Example: 'A configured term calculation where component weights and conversion scales are loaded from the approved version—never hardcoded in app code.',
  },
  {
    id: 'descriptive',
    title: 'Descriptive Grading',
    tagline: 'Qualitative indicators, observations, and narrative progress',
    description:
      'Captures structured learning indicators, qualitative performance descriptions, teacher observations, and learner progress summaries without forcing a numerical percentage.',
    keyElements: [
      'Configurable learning indicators & scales',
      'Teacher observation notes per period',
      'Strengths and growth narrative feedback',
      'Period-level progress summaries',
    ],
    compatibilityNote: 'Essential for early-grade contexts or holistic learner reporting where narrative judgment matters most.',
    k12Example: 'Early childhood or conduct/values checklists recorded with qualitative indicators and brief teacher observations.',
  },
  {
    id: 'rubric',
    title: 'Rubric-Based Assessment',
    tagline: 'Multi-criterion evaluation with clear performance descriptors',
    description:
      'Evaluates learner outputs against transparent criteria, ordered performance levels, clear descriptors, optional criterion weights, and overall rubric results.',
    keyElements: [
      'Reusable rubric criteria and level descriptors',
      'Optional criterion weighting',
      'Per-criterion score and evaluator comment',
      'Overall rubric outcome calculation',
    ],
    compatibilityNote: 'Can produce a standalone rubric summary or feed directly into a numerical assessment activity.',
    k12Example: 'A science investigatory task or oral presentation scored across research quality, clarity, and evidence use.',
  },
  {
    id: 'competency',
    title: 'Competency-Based Assessment',
    tagline: 'Evidence-backed tracking of mastery against learning targets',
    description:
      'Links classroom activities and learner artifacts directly to defined learning competencies, tracking mastery indicators and targeted feedback over time.',
    keyElements: [
      'Curriculum-linked competency directory',
      'Evidence of learning attachments or notes',
      'Configurable mastery status indicators',
      'Targeted competency progress feedback',
    ],
    compatibilityNote: 'Works seamlessly alongside numerical scores, rubrics, and descriptive narratives on the same activity.',
    k12Example: 'A single classroom task that checks mastery of a target competency, uses a rubric, and feeds an approved score component.',
  },
];
