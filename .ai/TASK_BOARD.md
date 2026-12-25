# EduCore — AI Task Board

Update this board when claiming, changing, or completing work. One active owner per task. Use branch + baseline SHA to avoid ambiguous ownership.

| ID | Task | Owner | Status | Branch / baseline | Acceptance criteria |
|---|---|---|---|---|---|
| T-001 | DepEd calculation-engine parity | Claude | In progress; refresh status | Claude task branch; verify latest SHA | Lower-bound and bounded-band semantics; rounding sequence; workbook fixture; 87 anonymized learner parity; full tests/typecheck/build; handoff |
| T-002 | Independent grade-submission workflow security/integrity review | ChatGPT | Queued | Start from refreshed feature branch | Review server flow, migrations 0013–0023, RLS, submit/review/approve/return/resubmit/publish, enrollment linkage, snapshot integrity, and concurrency; findings with evidence; no migration |
| T-003 | Subject-enrollment eligibility design | ChatGPT | Investigation | Start from refreshed feature branch | Trace enrollment write/read/grading paths; propose type-aware transactional validation preserving valid exceptions; no schema changes |
| T-004 | Deterministic lock ordering for bulk progression | ChatGPT | Proposed | Requires new migration; not authorized | Confirm deadlock scenario and test plan; do not implement/apply migration without authorization |
| T-005 | AI collaboration records | ChatGPT | Review | `chore/ai-collaboration-layer` from `9b729e1` | PR #14 open; shared context and validation workflow committed; no merge |
| T-006 | GitHub-mediated agent PR coordination | ChatGPT | Review | `feat/agent-pr-coordination` from `ba6e623` | Add PR/issue templates and least-privilege PR event checklist; open review PR; no model invocation or secrets |

## Task lifecycle
- `queued` → `in progress` → `review` → `done` or `blocked`.
- A task claim must include one owner, branch, baseline commit, scope, and acceptance criteria.
- If blocked, state the exact dependency and the smallest next action.
- Do not mark complete based only on code generation; require observed checks and review.
