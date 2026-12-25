# EduCore — AI Task Board

Update this board when claiming, changing, or completing work. One active owner per task. Every task must identify its branch and baseline SHA. Current statuses were refreshed against GitHub on 2026-12-26; refresh again before acting.

| ID | Task | Owner | Status | Branch / baseline | Acceptance criteria |
|---|---|---|---|---|---|
| T-001 | DepEd calculation-engine parity | Claude | Test baseline committed; implementation unresolved | `test/engine-parity-deped-tle` @ `0e7ecb1def62ca0fe87ea4bacd29ebdc57ccce59` | Fix lower-bound lookup and DepEd rounding sequence; retain the 87-case fixture; remove `.fails` only after fixes; deterministic fuzz parity; full tests/typecheck/build; handoff with PR/CI evidence. |
| T-002 | Independent grade-submission workflow security/integrity review | ChatGPT | Queued | Start from refreshed `feature/school-operations-workspace` @ `9b729e1` | Review server flow, migrations 0013–0023, RLS, submit/review/approve/return/resubmit/publish, enrollment linkage, snapshot integrity and concurrency; findings with evidence; no migration. |
| T-003 | Subject-enrollment eligibility design | ChatGPT | Investigation | Start from refreshed feature branch | Trace enrollment write/read/grading paths; propose type-aware transactional validation preserving valid exceptions; no schema changes. |
| T-004 | Deterministic lock ordering for bulk progression | ChatGPT | Proposed / not authorized | Requires new migration; no implementation branch | Confirm/reproduce deadlock scenario and test plan; no migration or code change without explicit authorization. |
| T-005 | Shared AI collaboration context | ChatGPT | Review | PR #14: `chore/ai-collaboration-layer` @ `ba6e623` | Review root instructions, context accuracy, source-of-truth rules and context-check workflow; no merge. |
| T-006 | GitHub-mediated PR coordination | ChatGPT | Review | PR #15: `feat/agent-pr-coordination` @ `28ea3ab`, stacked on #14 | Review least-privilege permissions, event behavior, comment idempotency and activation sequence; no autonomous model invocation; no merge. |
| T-007 | Claude handoff validation gate | ChatGPT | Review | PR #16: `feat/agent-handoff-automation` @ `7dd19c4`, based on #14 | Review branch filters, required handoff fields, workflow activation and skip behavior; no merge. |
| T-008 | Documentation reconciliation | ChatGPT | In progress | `docs/reconcile-engineering-baseline-2026-12-26` from PR #15 head `28ea3ab` | Reconcile README, canonical current state, task board, findings, decisions, changelog and Supabase migration guide; documentation-only; verify diffs; no code changes or merge. |

## Open application PRs (not yet merged into the implementation baseline)

- PR #9 — section CSV export placement/spreadsheet safety; push CI passed at `234c1ecc`.
- PR #10 — package metadata/start script; no workflow run returned for current head `45147535` during the 2026-12-26 refresh; verify before relying on it.
- PR #11 — CI trigger coverage for feature-targeted PRs; push CI passed at `a5649bce`.
- PR #12 — enrollment issue CSV safety; push CI passed at `36ab9d7`.
- PR #13 — progression CSV line endings; push CI passed at `7636068`.

## Task lifecycle

- `queued` → `in progress` → `review` → `done` or `blocked`.
- A task claim must include one owner, branch, baseline commit, scope and acceptance criteria.
- If blocked, state the exact dependency and smallest next action.
- Do not mark complete based only on code generation; require observed checks and review.
- A green CI run verifies only the checks in that workflow; it does not establish production readiness or full user acceptance.
