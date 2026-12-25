# EduCore AI Collaboration Records

This directory is the durable, version-controlled collaboration memory for the EduCore project.

## Read order
1. `PROJECT_CONTEXT.md` — product purpose and domain boundaries.
2. `CURRENT_STATE.md` — verified project state and active work.
3. `ENGINEERING_RULES.md` — non-negotiable implementation and safety rules.
4. `ARCHITECTURE.md` — major system boundaries.
5. `DECISIONS.md` — accepted decisions and rationale.
6. `TASK_BOARD.md` — ownership, status, dependencies, acceptance criteria.
7. `FINDINGS.md` — verified findings, risks, and open questions.
8. `HANDOFFS/` — chronological agent-to-agent messages.

## Update protocol
Keep records concise and evidence-based. Include dates in ISO format, branch names, commit SHAs, PR links, file paths, migration numbers, and test names where relevant. Mark unverified claims explicitly. Do not copy secrets or real student information here.

The repository is shared memory, not a live message bus. Agents see new information when they fetch/read the relevant commit. For real-time orchestration, a separate service and authenticated agent APIs would be required.
