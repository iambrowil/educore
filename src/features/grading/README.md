# EduCore grading calculation engine

The calculation module is deliberately pure: it accepts an approved configuration definition and supplied assessment evidence, then returns a deterministic result. It does not read student records, write grades, publish results, or infer school policy.

## Supported numeric methods

- `weighted_components`: each component percentage is multiplied by its configured weight. All component weights must be present, within 0–100, and total 100%.
- `total_points`: total earned points divided by total possible points. Component weights are not used.
- `rubric_aggregation`: weighted aggregation of numeric rubric-criterion scores. Each criterion is treated as a component and all criterion weights must total 100%.

Scores must be supplied exactly once for every configured component. Missing, duplicate, unknown, negative, non-finite, and over-maximum scores are rejected.

## Non-numeric evidence

- `evaluateCompetencies` counts mastered, developing, and not-yet-mastered competencies. Its mastery percentage is descriptive evidence, not a report-card grade.
- `collectDescriptiveEvidence` preserves criterion comments without converting them into numbers.

## Transmutation

`applyTransmutation` accepts an explicit table of raw-score ranges and grade values. It validates range bounds, coverage for the requested score, and overlap. **No DepEd or school transmutation table is bundled.** A school must configure and approve the exact applicable table before using this function.

## Deliberate boundaries

- The module does not decide DepEd component percentages, grading-period policy, minimum passing marks, transmutation, rounding, or special-case rules.
- The module does not execute Excel formulas/macros or import spreadsheet-calculated values.
- The module does not fetch data or persist results.
- Only the calculation functions are implemented at this stage. Connecting them to gradebook submissions requires a separate server/database workflow that verifies the published configuration version, class offering assignment, teacher authorization, and audit trail.
