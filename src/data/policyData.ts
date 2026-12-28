import type { AssessmentApproach, PolicyAuthorityTier } from '../types/blueprint';

export const POLICY_AUTHORITY_TIERS: PolicyAuthorityTier[] = [
  {
    rank: 1,
    title: 'Official Policy Requirements',
    authorityLevel: 'External Authority',
    description:
      'Verified DepEd issuances and other applicable official requirements, recorded with source, issuance number, dates, applicability, and superseded status.',
    canPublishDirectly: false,
    exampleInPractice:
      'A policy reference is stored with its source document and verification status; EduCore does not invent requirements or assume an old issuance is still current.',
  },
  {
    rank: 2,
    title: 'School-Approved Policies',
    authorityLevel: 'School Governance',
    description:
      'Documented school-specific rules and procedures approved by the appropriate school authority and applied within relevant official requirements.',
    canPublishDirectly: false,
    exampleInPractice:
      'A school calendar, enrollment procedure, or document-release workflow is linked to the school and effective period.',
  },
  {
    rank: 3,
    title: 'Original Submitted Records',
    authorityLevel: 'Source Evidence',
    description:
      'Teacher-completed ECR PDFs, roster sources, and other original school documents retained as the source of truth for extraction and verification.',
    canPublishDirectly: false,
    exampleInPractice:
      'The original PDF remains preserved; extracted fields link back to page and row evidence and do not replace the source.',
  },
  {
    rank: 4,
    title: 'Automated Extraction Suggestions',
    authorityLevel: 'Unverified Draft',
    description:
      'OCR, parsing, document classification, and optional AI suggestions that identify candidate fields or values for a reviewer.',
    canPublishDirectly: false,
    exampleInPractice:
      'An uncertain learner-name match is flagged for manual correction instead of silently selecting a student.',
  },
  {
    rank: 5,
    title: 'Verified, Approved & Released Records',
    authorityLevel: 'Controlled School Record',
    description:
      'Records that have passed the required human verification, authorization, approval, and release workflow for their intended use.',
    canPublishDirectly: true,
    exampleInPractice:
      'Only authorized verified values enter consolidation; administrators retain approval and grade-release control, with every revision auditable.',
  },
];

export const ASSESSMENT_APPROACHES: AssessmentApproach[] = [
  {
    id: 'numeric-values',
    title: 'Teacher-Computed Numeric Values',
    tagline: 'Extract existing values; do not calculate',
    description:
      'EduCore reads numerical grade values already computed and entered by the responsible teacher in the completed ECR. The extracted value is a candidate record until checked against the original source.',
    keyElements: [
      'Preserve the exact value shown in the source PDF',
      'Capture page, row, learner match, subject, and period evidence',
      'Flag missing, duplicated, or conflicting values',
      'Never apply weights, conversions, rounding, or transmutation',
    ],
    compatibilityNote: 'A verified value may be consolidated or displayed without changing the teacher-issued value.',
    k12Example: 'A final grade printed in a completed subject ECR is extracted and reviewed against the original PDF.',
  },
  {
    id: 'qualitative-values',
    title: 'Descriptive & Qualitative Results',
    tagline: 'Preserve teacher-recorded descriptors',
    description:
      'EduCore can organize descriptive indicators, remarks, and narrative results already recorded in submitted school documents.',
    keyElements: [
      'Preserve original wording and indicator labels',
      'Link values to their source document and page',
      'Flag unreadable or ambiguous text for review',
      'Do not convert narrative judgments into numerical scores',
    ],
    compatibilityNote: 'Qualitative records remain distinct from numeric grade values in consolidated views.',
    k12Example: 'A descriptive indicator in an early-grade report is transcribed and verified without conversion.',
  },
  {
    id: 'rubric-competency-evidence',
    title: 'Rubric & Competency Evidence',
    tagline: 'Store evidence; do not recalculate outcomes',
    description:
      'EduCore may organize rubric or competency information that teachers have already recorded in source documents, preserving the labels and outcomes as submitted.',
    keyElements: [
      'Preserve criterion names and performance descriptors',
      'Retain the teacher-recorded outcome without recalculation',
      'Link evidence to the source document and review state',
      'Flag unsupported or unclear layouts for manual review',
    ],
    compatibilityNote: 'This is document organization and verification, not a rubric scoring engine.',
    k12Example: 'A competency status already marked by a teacher is extracted and checked against the source.',
  },
  {
    id: 'attendance-enrollment',
    title: 'Attendance & Enrollment Records',
    tagline: 'Track school operations and learner history',
    description:
      'EduCore organizes attendance, enrollment, section movement, promotion, retention, graduation, and transfer records with their own dates and approval history.',
    keyElements: [
      'Maintain student identity across school years',
      'Preserve enrollment and section history',
      'Track attendance events with authorized corrections',
      'Retain source and audit information for important changes',
    ],
    compatibilityNote: 'These records support school operations and reporting independently of grade consolidation.',
    k12Example: 'A student’s section transfer is recorded as a new enrollment-history event rather than overwriting the previous year.',
  },
];