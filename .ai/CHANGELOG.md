# AI Collaboration Changelog

## 2026-12-25
- Introduced version-controlled project context, architecture map, engineering/safety rules, decision log, task board, findings register, and agent handoff protocol.
- Added root-level agent entry points so coding agents can discover the shared protocol.
- This is repository-backed context, not real-time agent messaging. Automated orchestration is a later phase requiring explicit provider credentials, event handling, access controls, and audit logs.

## 2026-12-26
- Reconciled the engineering status against live GitHub branches, open PRs, observed workflow runs, migration/test tree, and Claude's latest DepEd parity-test commit.
- Established `.ai/CURRENT_STATE.md` as the canonical point-in-time engineering snapshot and `.ai/TASK_BOARD.md` as the canonical ownership/status record.
- Updated the README status and project map plus the Supabase migration inventory through 0029 and SQL tests through 0023.
- Recorded the stale in-app roadmap as a separate code task; no application code, migrations, deployment settings, or production data changed.
