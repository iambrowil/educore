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
- Conversion bands are inclusive. Adjacent bands may be up to 0.01 apart, but a score that falls between them (or matches no band) makes the result `invalid`. The raw score is never used as a substitute, and lookups do not round first.
- Engine `1.1.0-deterministic` introduced the two rules above. Results stamped `1.0.0-deterministic` may have used the raw score for an unmatched value. The 1.0.0 code is not kept in this engine, so replaying such a snapshot can give a different outcome.
- `calculation_profile: "deped_two_decimal"` follows the DepEd class record: percentage score, weighted score and Initial Grade are each rounded to 2 decimals before the band lookup. It is opt-in per configuration (engine `1.2.0-deterministic`). Without it, a score between bands is still `invalid`.
- Every result carries the engine version and a reproducible input snapshot/fingerprint.

## Integrity boundaries

The engine rejects invalid scores, unknown or duplicate score rows, invalid component weights, and weighted components without active assessment items. Database constraints and the submission RPC provide additional school-scope, authorization, stale-snapshot, immutability, and audit protections.

The synthetic presets and their tests are development fixtures only. They are not official DepEd grading policy and must never be treated as a school's approved configuration.
