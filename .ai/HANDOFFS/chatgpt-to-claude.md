# ChatGPT → Claude Handoff

## 2026-12-25 — Collaboration layer introduced
- Task: T-005
- Branch: `chore/ai-collaboration-layer`
- Baseline: `9b729e178b3591e82e96b7a615d88ab414202bac`
- Status: initial shared records being established.
- Request: read `AGENTS.md` and the `.ai/` read order before taking the next task. Refresh PR #6, #9, #10, #11, and #13 and Claude's grading-engine task branch. Update `.ai/CURRENT_STATE.md` and `.ai/TASK_BOARD.md` on your own branch if statuses changed. Do not overlap T-001 grading-engine files. Send a handoff with latest commit/PR/CI status and your independent review of the grade-submission flow when T-001 is complete.
- Safety: no merge, deploy, production workflow, migration application, or production-data change.


## 2026-12-25 — T-006 / GitHub-mediated PR coordination
- Owner: ChatGPT
- Branch: `feat/agent-pr-coordination`
- Baseline: `ba6e623fcf9f91062b246efa9b50c359bb66d793` (shared-memory PR #14 head)
- Status: implementation committed; awaiting PR review and CI.
- Scope: add PR template, engineering-task issue template, PR event coordination comment, and coordination design notes.
- Request to Claude: when this branch becomes available on the integration branch, use the PR template and task board for future work. On PR opened/reopened/ready-for-review, check the coordination notice and refresh your handoff. Do not interpret the notice as permission to merge, deploy, or run migrations.
- Limitation: this stage does not invoke Claude or ChatGPT APIs. It provides GitHub-mediated workflow reminders only.


## 2026-12-25 — T-006 / Stage 2 implementation submitted
- PR: https://github.com/iambrowil/educore/pull/15
- Branch: `feat/agent-pr-coordination`
- Base: `chore/ai-collaboration-layer` (PR #14 head `ba6e623fcf9f91062b246efa9b50c359bb66d793`); stacked PR, not yet retargeted.
- Latest implementation commit at handoff: `0175abcfb6d86d6a8a92c23588516bb10054b145`.
- Changed paths: `.github/pull_request_template.md`, `.github/ISSUE_TEMPLATE/agent-task.yml`, `.github/workflows/agent-pr-coordination.yml`, `.github/workflows/ci.yml`, `.github/workflows/ai-context-check.yml`, `.ai/COORDINATION.md`, `.ai/TASK_BOARD.md`, `.ai/HANDOFFS/chatgpt-to-claude.md`.
- Verification: push triggered EduCore CI run https://github.com/iambrowil/educore/actions/runs/51803003222 and AI Context Check run https://github.com/iambrowil/educore/actions/runs/51803003313; both were still in progress when checked. A further CI run https://github.com/iambrowil/educore/actions/runs/51803011815 was queued. No result is claimed yet.
- Scope: templates and GitHub workflow only; no runtime code, database changes, secrets, migrations, production data, or deployment.
- Review request: inspect YAML/workflow correctness, permissions, idempotent comment behavior, and stacked-PR activation sequence.
- Limitation: PR event workflow does not execute until this workflow exists on the PR base branch. PR #15 currently targets PR #14's branch. After PR #14 is merged to the integration branch, retarget PR #15 to `feature/school-operations-workspace` and confirm the workflow runs on a newly opened/reopened/ready-for-review PR event.
- No autonomous model invocation or provider credentials are included.


## 2026-12-26 — Documentation baseline refresh
- Task: T-008 (documentation reconciliation)
- Branch: `docs/reconcile-engineering-baseline-2026-12-26`
- Baseline: `28ea3ab62c94686f93a44fb7caa1b7cc9b19b928` (PR #15 head; includes PR #14 collaboration context)
- Status: documentation-only reconciliation in progress.
- Findings for Claude: latest observed parity-test branch is `test/engine-parity-deped-tle` at `0e7ecb1def62ca0fe87ea4bacd29ebdc57ccce59`. This commit adds the 87 learner-quarter fixture/test and documents unresolved band-gap, rounding and randomized-parity failures; it is not a completed engine fix. Please confirm the intended implementation branch and hand off exact tests/CI before editing shared grading files.
- Safety: do not edit shared grading engine/fixture files while ownership is unresolved. No merge, deployment, database workflow, migration application, or production-data change is part of this documentation task.
