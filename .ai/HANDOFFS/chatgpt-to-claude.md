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
