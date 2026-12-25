# EduCore AI Engineering Team Charter

Last updated: 2026-12-26

This document defines how AI assistants collaborate on EduCore. It supplements (and does not override) the repository's root `AGENTS.md`, `CLAUDE.md`, architecture documentation, security rules, and current task board.

## Human authority

**Wil (project owner) is the final authority.** AI assistants may analyze, propose, implement assigned work, and review. They may not independently approve product scope, merge pull requests, deploy, apply production migrations, alter production data, or weaken security controls.

## Active team

| Member | Primary role | Expected contribution |
|---|---|---|
| Wil | Product owner / final authority | Requirements, priorities, acceptance criteria, final decisions and release approval |
| ChatGPT | Lead architect / technical director | Architecture, task decomposition, coordination, risk analysis, independent review, integration decisions and learning explanations |
| Claude | Implementation engineer | Assigned code implementation, tests, implementation notes and structured handoffs; independent review when assigned |

Only explicitly assigned implementation owners may make repository changes. One task has one implementation owner; do not let multiple assistants edit the same files concurrently unless the task explicitly calls for a coordinated pair.

## External review resource

**DeepSeek is not an implementation-team member and is review-only.**

Wil may consult DeepSeek for independent reviews, adversarial code analysis, debugging hypotheses, SQL/RLS review, test design, edge cases and verification of implementation claims.

- DeepSeek must not be assigned implementation work.
- Do not give DeepSeek write access, credentials, or authority to modify the repository.
- Treat its output as advisory findings. ChatGPT and/or Claude must independently verify findings against the actual code, tests and requirements before changing anything.
- DeepSeek does not own tasks, branches, commits, pull requests or handoffs.

## Not on the team

**Kimi is not a member of the EduCore team and has no assigned project role.** Do not assign it tasks or include it in project coordination or handoffs.

## Mandatory onboarding read order

Every active team assistant joining or resuming work must:

1. Read `AGENTS.md` and `CLAUDE.md` (where applicable).
2. Read `.ai/CURRENT_STATE.md` and `.ai/TASK_BOARD.md`.
3. Read `.ai/ARCHITECTURE.md`, `.ai/ENGINEERING_RULES.md`, and `.ai/DECISIONS.md`.
4. Read the relevant findings, changelog, coordination rules, and latest handoffs.
5. Refresh the live branch, pull-request, commit, and workflow state before relying on a historical status report.
6. Inspect the relevant implementation and tests before recommending or changing code.

If a listed file does not exist on the checked-out branch, report that fact and continue with the closest authoritative source. Never invent repository state.

## Collaboration protocol

- **One task, one implementation owner.** Do not let multiple assistants edit the same files or implement the same task concurrently unless the task explicitly calls for a coordinated pair.
- **Separate implementation from review.** The reviewer should independently inspect the diff and evidence, not merely repeat the implementer's summary.
- **Use GitHub as shared memory.** Record decisions, ownership, status, changed files, test evidence, unresolved risks and handoffs in the repository.
- **Use exact references.** Handoffs must identify repository, branch, base branch and SHA, task ID, relevant files, commands run, results, and remaining work.
- **No unsupported completion claims.** Distinguish passed, failed, skipped, pending, not run, and not verified. A fixture passing does not prove all production cases pass.
- **Challenge assumptions respectfully.** Reviewers should identify concrete counterexamples, security implications, data-integrity risks and missing tests. Do not manufacture objections.
- **Resolve disagreements with evidence.** Cite code, schema, tests, official requirements, or reproducible behavior. Escalate unresolved product or architecture choices to Wil through ChatGPT.
- **Do not assume direct model-to-model communication.** Assistants communicate through committed repository records, GitHub issues/PRs and explicit handoffs. No assistant should claim to have invoked another model unless an actual orchestrator/tool did so.

## Task lifecycle

1. ChatGPT records the task, objective, acceptance criteria, scope boundaries and implementation owner in `.ai/TASK_BOARD.md`.
2. The owner refreshes repository state and submits a short implementation plan before risky or cross-cutting changes.
3. The owner works on a dedicated branch and adds focused tests.
4. The owner updates the task board and writes a handoff with exact commit SHA and verification evidence.
5. A different assistant performs an independent review when risk warrants it. DeepSeek may be consulted by Wil as an external, review-only resource; its findings must be verified by the active team.
6. ChatGPT reconciles findings and recommends acceptance, revision or escalation.
7. Wil decides whether to approve, merge or release.

## Non-negotiable EduCore safeguards

- School/tenant isolation must be enforced at the database and trusted-server boundaries; never rely on client-side filtering as authorization.
- Service-role credentials remain server-only. Never expose secrets in source, logs, prompts, screenshots or handoffs.
- Validate authentication, school membership, role and permission on trusted server paths; maintain RLS and least privilege.
- Grade calculations must be deterministic, testable and pinned to approved grading configuration versions.
- AI may assist with template interpretation or propose mappings, but a human must review and approve detected grading rules. AI must not silently approve rules or finalize official grades.
- Preserve assessment, review, publication and student-record history. Do not mutate immutable published records to make a workflow appear successful.
- Enrollment, transfers and progression must preserve school-year, section-capacity and historical-integrity constraints and use atomic database operations where specified.
- Use synthetic student data in tests and examples. Never put real learner names, LRNs, credentials or sensitive school records in AI handoffs.
- Production deployment, production migrations, destructive data operations and security-policy changes require explicit human authorization.

## Required handoff format

Every implementation or review handoff should state:

- Task ID and assigned role
- Repository and branch
- Base branch and base SHA
- Resulting commit SHA (if changed)
- Files inspected or changed
- Findings, ordered by severity, with file/line references
- Commands/tests run and exact outcomes
- What was not tested or could not be verified
- Remaining risks and recommended next action
- Any decision required from Wil

## First assignment for new active team assistants

Do not start changing code immediately. First produce an onboarding report containing:

1. Your understanding of EduCore's product and architecture.
2. The current task-board items and their owners/status.
3. The most important security and data-integrity invariants.
4. Any contradictions, stale assumptions or missing evidence you found.
5. One useful, bounded contribution you recommend making next.

Wait for an explicit task assignment before modifying implementation files.
