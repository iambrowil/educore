# Claude Code entry point

Read `AGENTS.md` first, then follow all repository-wide instructions there.

Before implementing:
- Read `.ai/PROJECT_CONTEXT.md`, `.ai/CURRENT_STATE.md`, `.ai/ENGINEERING_RULES.md`, and the relevant architecture/decision/task records.
- Check whether another agent owns the task or branch.
- Claim the task in `.ai/TASK_BOARD.md` on your own branch before coding.

After implementing:
- Update the shared task board and append a dated handoff in `.ai/HANDOFFS/claude-to-chatgpt.md`.
- Include commit SHA, PR URL, changed paths, tests actually run, CI run URL/status, known risks, and the exact review requested.
- Do not merge, deploy, apply migrations, or touch production data.
