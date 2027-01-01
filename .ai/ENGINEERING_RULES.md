# EduCore — Engineering and Safety Rules

## General
- Prefer small, reviewable, typed changes over broad rewrites.
- Keep domain rules in tested domain/service/database layers, not duplicated in UI components.
- Preserve accessible controls, useful loading/empty/error states, and clear validation messages.
- Validate imports and exports against malformed, duplicate, oversized, and formula-like spreadsheet content.
- Do not log student names, LRN, grades, credentials, tokens, or other sensitive records.

## Data and tenancy
- Every school-owned record and operation must be scoped to the authenticated user's authorized school.
- Validate relationships transactionally. Foreign keys alone do not prove academic eligibility.
- Preserve valid irregular, back-subject, remedial, and audit enrollment paths.
- Use atomic database functions for multi-row state transitions where partial success would corrupt academic records.
- Use deterministic lock ordering for overlapping batch operations; test concurrency against disposable data before claiming race safety.
- Preserve historical records; prefer status transitions and audit events over destructive replacement.

## Grading
- Treat calculation behavior as versioned domain logic.
- Do not change historical calculation semantics silently.
- Preserve calculation inputs, configuration version, engine version, and source evidence needed to reproduce published results.
- Separate intermediate rounding from final display/grade rounding.
- Test boundaries, gaps, invalid values, representative workbook-derived cases, and regression fixtures.
- Never auto-approve ambiguous workbook extraction or silently publish a configuration.

## Security
- Enforce authorization server-side and in RLS/database functions.
- Default to deny for sensitive identifiers and privileged actions.
- Prevent self-approval where reviewer separation is required.
- Protect submitted evidence from mutation and published results from unauthorized edits.
- Never weaken security to make a test or UI flow pass.

## Change and release control
- Do not merge, deploy, run production workflows, apply migrations, or alter production data without explicit project-owner authorization.
- Non-production migration tests do not imply production approval.
- Report exactly which checks ran and which did not.
