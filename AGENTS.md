# EduCore — Instructions for AI coding agents

Before changing code, read:
1. `.ai/PROJECT_CONTEXT.md`
2. `.ai/CURRENT_STATE.md`
3. `.ai/ENGINEERING_RULES.md`
4. `.ai/ARCHITECTURE.md`
5. Relevant entries in `.ai/DECISIONS.md`, `.ai/FINDINGS.md`, and `.ai/TASK_BOARD.md`

## Collaboration protocol
- Treat the repository and its committed records as the shared source of truth. Chat transcripts are not authoritative when they conflict with code, migrations, tests, or accepted decisions.
- Before starting, record the task, owner, branch, baseline commit, scope, and acceptance criteria in `.ai/TASK_BOARD.md`.
- Work on a dedicated branch. Do not commit directly to `main` or `feature/school-operations-workspace`.
- Do not edit another agent's active branch or files. Coordinate through a handoff and a new branch.
- After work, update the task status and add a handoff under `.ai/HANDOFFS/` with changed files, commit SHA, tests actually run, results, known gaps, and the next requested action.
- Distinguish verified facts, hypotheses, and recommendations. Cite file paths, migration numbers, test names, and commit SHAs.
- Never claim a test passed unless it was run and its result was observed.
- Never store credentials, API keys, tokens, service-role secrets, personal student data, or production records in these files, issues, commits, or logs.

## Safety boundaries
- Do not merge pull requests, deploy, trigger production workflows, apply database migrations, modify production data, or perform destructive Git operations without explicit project-owner authorization.
- Treat database migrations, RLS, authentication, authorization, grade publication, and student records as high-risk. Prefer reviewable code changes and tests; explain required manual/non-production validation.
- Do not weaken RLS, bypass permission checks, expose service-role credentials, or add client-side secrets.
- Preserve school isolation and historical grade/snapshot reproducibility.
- If requirements conflict or a change could affect live data/security, stop before the risky action and document the issue.

## Completion checklist
- [ ] Read the shared context and current task board.
- [ ] Confirmed branch and baseline.
- [ ] Updated task ownership/status.
- [ ] Added/updated tests appropriate to the change.
- [ ] Ran and reported relevant tests, type-check, and build.
- [ ] Reviewed diff for security, data integrity, accessibility, and regressions.
- [ ] Published a handoff with exact commit and CI references.
