# Agent coordination workflow

## Stage 1 — Shared repository memory

The collaboration-layer PR provides:
- Root agent instructions: AGENTS.md and CLAUDE.md.
- Durable context, rules, decisions, findings, task board, and handoffs under .ai/.
- A GitHub Actions check that validates required shared records.

## Stage 2 — GitHub-mediated coordination

This stage adds:
- A standard pull-request template requiring task ownership, base SHA, verification evidence, safety scope, and a handoff.
- A structured engineering-task issue template.
- A pull-request event workflow that posts or refreshes a coordination checklist comment.

The workflow is deliberately a human/agent coordination aid, not an autonomous Claude or ChatGPT invocation. It does not send source code to an external model, consume model credits, or require provider API keys.

### Event behavior

- Runs when a PR is opened, reopened, or marked ready for review.
- Uses the repository GitHub Actions token with read-only contents and pull-request comment permission.
- Maintains one bot comment per PR using a hidden marker rather than posting duplicates.
- Does not run on every push/synchronize event.

### Activation dependency

GitHub uses the base branch's workflow and template configuration for pull-request events. These files become active for PRs targeting a branch only after this coordination PR is merged into that base branch. Until then, inspect the files in this PR; do not assume the workflow has executed.

### Security notes

- Do not use pull_request_target to execute untrusted pull-request code.
- Do not expose secrets to pull-request workflows.
- Do not add Anthropic/OpenAI credentials or invoke paid model APIs without a separately approved design and explicit secret configuration.
- Do not grant broad repository write permissions.
- Never let an automated comment imply code approval or permission to merge, deploy, or apply migrations.

## Stage 3 — Optional agent orchestration

A true two-way agent system would need an external coordinator that can securely invoke each provider, pass scoped task context, capture results, and create reviewable branches/PRs. Before implementation, decide:
- Provider APIs and model selection.
- Cost limits and rate limits.
- Secret storage and rotation.
- Repository permissions and branch protections.
- Human approval gates for sensitive operations.
- Audit logging, retries, timeouts, and prompt-injection defenses.

No Stage 3 agent invocation is implemented by this PR.