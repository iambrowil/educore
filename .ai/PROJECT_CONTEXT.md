# EduCore — Project Context

Last reviewed: 2026-12-25

## Product
EduCore is a DepEd-aligned K–12 student and teacher management system. The initial rollout is single-school, while the architecture should support multiple schools with strict tenant isolation.

Core domains include school setup, academic years/periods, grade levels and sections, student profiles and identifiers, enrollment, class offerings, staff/teacher access, grading, review, approval, and publication.

## Product differentiator: Dynamic Grading Engine
Schools may upload official DepEd Excel/e-class-record templates. EduCore should inspect workbook structure and grading formulas, identify supported rules, and let an authorized administrator inspect and approve the extracted configuration before use.

Required capabilities:
- Hybrid automatic extraction and manual mapping when confidence is insufficient.
- Explicit approval; never silently publish or activate inferred grading rules.
- Numerical, descriptive, rubric-based, and competency-based grading.
- Versioned grading configurations and reproducible historical results.
- Preserve the exact calculation semantics, rounding sequence, and source evidence used for each published result.

Unsupported, ambiguous, stale, or incomplete workbook formulas/cached results must be flagged for review rather than guessed.

## Domain constraints
- Student identity: retain the school's internal student number and optional LRN as distinct concepts. LRN is a sensitive identifier and access must remain explicitly permission-gated.
- Enrollment supports regular, irregular, back-subject, remedial, and audit cases. Do not assume every subject offering must match a student's homeroom section.
- Promotion/retention and section placement must preserve history and support reviewed bulk operations and individual exceptions.
- Grade submission, review, approval, and publication are separate states with auditable authorization.
- School isolation must be enforced in database policies and server-side authorization, not only in UI filters.

## Project-owner collaboration model
- Wil: project owner and final decision-maker.
- ChatGPT: lead architect / technical director and reviewer.
- Claude: implementation engineer / independent reviewer.

Role labels describe intended collaboration, not automatic access or autonomous background execution. All agents must obey `AGENTS.md` and the explicit safety boundaries.
