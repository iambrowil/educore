# EduCore — Accepted Decisions

Append new decisions; do not silently rewrite history. Each decision should include date, status, context, choice, consequences, and evidence.

## D-001 — School and student identity
- Date: 2026-12-25
- Status: accepted
- Decision: store the school's internal student number and optional LRN as separate identifiers. Keep LRN access permission-gated.
- Consequence: do not collapse LRN into the internal primary identifier or expose it by default.
- Evidence: project-owner requirement recorded in project history; verify current schema before implementation.

## D-002 — Dynamic grading configuration approval
- Date: 2026-12-25
- Status: accepted
- Decision: workbook extraction may propose grading rules, but an authorized administrator must inspect and approve them before activation. A complete, replay-verified extraction may be approved in one explicit admin action; ambiguous or unsupported extraction must block auto-approval.
- Consequence: preserve source workbook evidence, extracted mapping, validation findings, and approval audit trail.

## D-003 — Agent collaboration and source of truth
- Date: 2026-12-25
- Status: accepted as workflow convention
- Decision: committed repository records are the shared durable context. Agents work on separate branches and hand off through versioned records/PRs.
- Consequence: repository records are not a live message bus; automatic agent-to-agent invocation requires a separate orchestrator and credentials.


## D-004 — Canonical engineering status record
- Date: 2026-12-26
- Status: accepted as documentation convention
- Decision: `.ai/CURRENT_STATE.md` is the canonical point-in-time engineering status snapshot; `.ai/TASK_BOARD.md` is the canonical task ownership/status record. README and subsystem guides provide product/setup detail and must not contradict those records.
- Consequence: before starting a task, refresh live branches, PRs and workflow runs; record the baseline SHA and distinguish repository evidence from live database/deployment verification. The UI roadmap is not authoritative until its status source is reconciled.
