# EduCore — Current State

Last reviewed: 2026-12-25
Baseline branch: `feature/school-operations-workspace`
Baseline commit: `9b729e178b3591e82e96b7a615d88ab414202bac`

## Working branches and review queue
The following are known from the project handoff and must be re-fetched before acting:
- PR #6: large school-operations release; open/unmerged. Do not merge without owner review.
- PR #9: section CSV export placement and spreadsheet-safety coverage; CI was reported green at commit `234c1ecc2f26fb3b55ed903c146cbfb55433e5a6`.
- PR #10: package metadata alignment; CI status was not confirmed in the prior review.
- PR #11: CI trigger coverage for feature-branch PRs; CI was reported green at `a5649bce0440377df6f60b454abdaf9b7c043ba6`.
- PR #13: progression CSV line-ending correction; latest known commit `763606863a8cfbf8cab592169b9a4c09a9dd45bb`, CI was reported green.

These are historical handoff facts, not live GitHub status. Always refresh PRs and workflow runs before relying on them.

## Database / release boundary
- Migrations 0024–0029 were reported applied to a disposable non-production environment.
- No production migration is authorized by this record.
- Do not dispatch `.github/workflows/supabase-non-production.yml` unless separately requested.
- Render preview auto-deploy was reported disabled. Verify current service settings before any deployment-related work.
- No merge, deployment, migration, or production-data operation is authorized by this record.

## Active technical investigations
1. Grading engine DepEd parity: Claude was assigned calculation-engine parity work. Avoid overlapping edits to `src/features/grading/calculationEngine.ts`, `calculationTypes.ts`, grading README, and its parity fixtures/tests until the branch/PR is refreshed and ownership is resolved.
2. Grade submission workflow: independently review server-side authorization, enrollment/config/evidence validation, review separation, immutable submitted/published results, and concurrency. No schema changes as part of the review.
3. Subject-enrollment eligibility: the current database definitions were found not to visibly enforce that every subject enrollment has an eligible section/year enrollment. Preserve irregular, back-subject, remedial, and audit pathways when designing a future fix. This is a finding to verify against current code/migrations, not a production exploit claim.
4. Bulk progression: overlapping batch requests may acquire source enrollment locks in caller-provided order. Deterministic ordering should be assessed and addressed through a new migration only after explicit authorization.

## Verification discipline
Refresh repository state, branches, PRs, and CI before treating any status above as current. Update this file when the baseline or major active work changes.
