# EduCore — Current State

Last reviewed: 2026-12-26

## Authoritative baseline

- Default branch: `main` at `e4af3dc513c0dc8381c93798c7d142169d4ee484`.
- Application implementation baseline: `feature/school-operations-workspace` at `9b729e178b3591e82e96b7a615d88ab414202bac`.
- Main application release PR: [#6](https://github.com/iambrowil/educore/pull/6), open and unmerged.
- This file is the canonical engineering status snapshot. Re-fetch GitHub branches, PRs, and workflow runs before relying on it for a new task. README and migration documentation must agree with this file, but neither replaces a live status refresh.

## Architecture in one paragraph

EduCore is a DepEd-aligned K–12 modular monolith. The React/TypeScript/Vite client is an untrusted presentation layer; the Node.js/Express server authenticates callers, enforces school membership and permissions, validates inputs, and performs trusted domain operations; Supabase PostgreSQL, Auth, Storage, database functions, constraints, and RLS enforce persistence integrity and tenant boundaries. Grading calculations are deterministic and version-pinned. Optional AI assistance may propose workbook mappings but must not approve grading rules or calculate/finalize official grades. Read `ARCHITECTURE.md`, `ENGINEERING_RULES.md`, and `PROJECT_CONTEXT.md` for the complete rules.

## Branches and open pull requests (refreshed 2026-12-26)

### Application stream

- PR #6: `feature/school-operations-workspace` at `9b729e178b3591e82e96b7a615d88ab414202bac`, targeting `main`; open/unmerged. This branch contains the current large school-operations implementation.
- PR #9: section masterlist CSV export placement and spreadsheet-safety tests; open. Push CI for head `234c1ecc` passed.
- PR #10: package metadata and start-script alignment; open. No workflow run was returned for head `45147535` during this refresh; status is unverified, not failed.
- PR #11: CI trigger coverage for PRs targeting the school-operations branch; open. Push CI for head `a5649bce` passed.
- PR #12: enrollment issue CSV spreadsheet safety; open. Push CI for head `36ab9d7` passed.
- PR #13: year-end progression CSV line endings; open. Push CI for head `7636068` passed.

These follow-up PRs are not merged into the PR #6 baseline. Review each diff and branch relationship before treating its changes as present in the implementation branch.

### AI collaboration stream

- PR #14: `chore/ai-collaboration-layer` at `ba6e623fcf9f91062b246efa9b50c359bb66d793`, targeting `feature/school-operations-workspace`; open/unmerged. Adds `AGENTS.md`, `CLAUDE.md`, `.ai/` shared context and the AI Context Check workflow. AI Context Check passed.
- PR #15: `feat/agent-pr-coordination` at `28ea3ab62c94686f93a44fb7caa1b7cc9b19b928`, targeting the PR #14 branch; open/unmerged. Adds PR/issue templates, coordination workflow and `.ai/COORDINATION.md`. EduCore CI passed. This is stacked on #14.
- PR #16: `feat/agent-handoff-automation` at `7dd19c403e2acc6c4badfd004b624464f4458e85`, also targeting the PR #14 branch; open/unmerged. Adds a Claude handoff validation workflow. AI Context Check passed; the Claude-only gate was skipped for this non-`claude/*` branch, as designed. PR #16 is separate from PR #15, not stacked on it.

PR #14 is the prerequisite for both #15 and #16. PR #15 and #16 do not depend on each other. Retarget stacked PRs only after their intended base has received the prerequisite changes. None of these PRs is merged.

## Grading-engine parity task

- Claude's branch: `test/engine-parity-deped-tle`.
- Latest branch commit observed: `0e7ecb1def62ca0fe87ea4bacd29ebdc57ccce59`.
- The commit adds `tests/depedParity.test.ts` and a fixture for the 2024–25 Grade 10 TLE DepEd class record (87 learner-quarter results, Q1–Q4; no learner names/LRNs/sections).
- The handoff/test commit reports the 87 fixture quarterly grades match, while three `it.fails` cases document unresolved behavior: lower-bound lookup across transmutation-band gaps, DepEd's intermediate two-decimal rounding sequence, and randomized learner parity. It reports 761 mismatches in a 200,000-case fuzz run, including 300 pass/fail flips.
- This is a parity-test baseline, not evidence that the calculation engine has been fixed. No associated CI run was returned for this commit in the refresh. Do not edit `src/features/grading/calculationEngine.ts`, `calculationTypes.ts`, the grading README, or parity fixtures/tests until Claude's ownership and next implementation handoff are explicitly refreshed.

## Database inventory and validation

- The implementation tree contains migrations `0001`–`0029` and SQL tests `0001`–`0023`.
- `.github/workflows/supabase-non-production.yml` includes guarded application logic through migration `0029`, runs tests through `0023`, and recognizes only explicit recovery checkpoints. It is manual-only and non-production by design.
- PR #6 states that `0001`–`0023` were applied to the dedicated disposable non-production Supabase project. The earlier collaboration handoff reports `0024`–`0029` were also applied there. No live database connection/history was inspected for this update; treat this as reported evidence and verify the actual database migration history before any further application.
- No production migration, production data change, or production database rollout is authorized.

## Deployment and release gates

PR #6 historically reports that the Render preview was behind the implementation branch with auto-deploy disabled, and that production deployment was blocked by missing `DEVELOPER_PASSCODE` and a public Supabase browser key. These are historical PR notes, not a current Render inspection. No production release of the school-operations branch is established by this snapshot.

Before a production release:
- Complete multi-account acceptance tests for assigned/unassigned teachers, reviewer separation, return/resubmission, approval, publication, and invitation delivery.
- Verify student and guardian access with synthetic linked/unlinked accounts and cross-student denial.
- Verify required Render environment values without placing secrets in chat or source control.
- Confirm the production database migration plan and target state.
- Deploy only the explicitly approved commit and verify health after deployment.

## Known documentation drift

- The implementation branch contains phases of work well beyond the original Phase 0 shell, but `src/data/roadmapData.ts` still labels Phase 0 active and Phases 1–9 planned. This is a UI-data/code issue and is intentionally not changed in this documentation-only reconciliation.
- The feature README's project-structure section still described the Phase 0 foundation and future modules; this reconciliation updates that overview.
- The migration README previously stopped at `0021`, although the tree and non-production workflow contain migrations through `0029` and tests through `0023`.
- The package name/start script mismatch is tracked by open PR #10; do not describe it as merged.
- Historical migration-application claims must not be conflated with independently verified live database state.

## Active technical tasks

1. T-001 — Claude: resolve DepEd calculation parity, beginning from the test-only branch/commit above. Confirm implementation branch, baseline, test results and PR before touching shared grading files.
2. T-002 — ChatGPT: independently review grade submission/review/approval/return/resubmission/publication security and data integrity. No schema changes.
3. T-003 — ChatGPT: investigate type-aware subject-enrollment eligibility while preserving regular, irregular, back-subject, remedial and audit paths. No schema changes.
4. T-004 — ChatGPT: investigate deterministic lock ordering for overlapping bulk progression. Potential risk only; not reproduced and no migration authorized.
5. T-005 — ChatGPT: review PR #14 collaboration context.
6. T-006 — ChatGPT: review PR #15 GitHub-mediated coordination.
7. T-007 — ChatGPT: review PR #16 Claude handoff gate and its activation/branch-name behavior.
8. T-008 — ChatGPT: documentation reconciliation on `docs/reconcile-engineering-baseline-2026-12-26`; documentation-only, no code changes, no merge.

## Release and safety boundaries

No merge, deployment, production workflow dispatch, migration application, production-data change, or destructive Git operation is authorized by this status record. Obtain explicit project-owner authorization for those actions. Keep all tests synthetic and all secrets outside source files, handoffs, issues, logs and chat.
