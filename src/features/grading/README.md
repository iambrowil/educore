# EduCore grading calculation engine

EduCore has one canonical grading engine: `calculationEngine.ts`. Both the trusted server-side grade-submission workflow and the historical snapshot replay use this engine. Keep calculation rules centralized; do not introduce a second implementation for the same gradebook path.

## Trusted submission path

1. The teacher's signed-in request is checked against the active school membership and `assessments.manage_assigned` permission.
2. The server verifies the teacher's assignment to the class offering.
3. It loads exactly one active, published grading-configuration version through the teacher's RLS-scoped Supabase client.
4. It loads the active roster, assessments, and saved evidence; each assessment must belong to the assigned published configuration.
5. `calculateLearnerResult` computes each learner's result on the server.
6. A service-role client writes calculation drafts; the database submission RPC rechecks the live configuration, roster, assessment, and evidence snapshot before creating a submission batch.
7. An independent reviewer approves/finalizes the batch. Publication is a separate operation that creates immutable report snapshots.

The service-role key is server-only. Browser clients cannot write computed results directly.

## Calculation behavior

- Numerical and rubric components are weighted using the weights in the published configuration.
- Missing evidence follows the configuration's explicit `zero`, `exclude`, or `incomplete` policy.
- Entire components that are excused or exempt may have their weight redistributed, with a warning. A weighted component with no active assessment items is invalid.
- Competency evidence produces a descriptive mastery summary, not a fabricated numeric grade.
- Descriptive evidence remains qualitative and is not converted into an average.
- Conversion/transmutation and rounding use only the rules stored in the approved configuration. No default DepEd grading table is silently applied.
- Configs without a calculation profile retain inclusive-range lookup and 4-decimal intermediate precision; unmatched values remain invalid and raw scores are never substituted.
- The opt-in `deped-k12-tle-2024-25` profile version 1 applies Excel-compatible half-up rounding to each component percentage, each weighted contribution, and the initial grade at 2 decimals, then performs an approximate-match lookup by the greatest configured `min_raw` not exceeding the initial grade. This matches the supplied 2024-25 Grade 10 TLE workbook formulas and table structure.
- Profile identity and version are part of the config snapshot/fingerprint. Do not edit a published profile in place; introduce a new version for changed rules. No profile is assigned automatically. A school must explicitly select and approve the profile on a published configuration before official submission.
- Engine `1.2.0-versioned-profiles` adds the opt-in profile while preserving the prior calculation path for configs without profile metadata. Historical 1.0.0 snapshots still require their original engine implementation for guaranteed exact replay.
- Every result carries the engine version and a reproducible input snapshot/fingerprint.

## Integrity boundaries

The engine rejects invalid scores, unknown or duplicate score rows, invalid component weights, and weighted components without active assessment items. Database constraints and the submission RPC provide additional school-scope, authorization, stale-snapshot, immutability, and audit protections.

The synthetic presets and their tests are development fixtures only. They are not official DepEd grading policy and must never be treated as a school's approved configuration.
