# EduCore — Findings and Open Risks

Last reviewed: 2026-12-25. Revalidate against current code before changing behavior.

## F-001 — Subject enrollment eligibility is not visibly enforced at database boundary
- Status: confirmed from reviewed migration definitions; runtime impact not established.
- Observed: student subject enrollment has school-scoped student/offering references and duplicate-active protection. Class offerings validate that their academic period and section belong to the same school year. The reviewed schema did not visibly enforce that the learner has an eligible section enrollment for the offering.
- Risk: subject rosters or grading workflows could include an academically ineligible learner if no downstream guard exists.
- Required design: type-aware validation for regular, irregular, back-subject, remedial, and audit enrollments; transactionally validate school ownership, year, offering state, permission, and duplicate rules.
- Do not force all enrollment types to match the homeroom section. No exploit or production exposure has been demonstrated.

## F-002 — Batch progression lock ordering
- Status: potential concurrency risk; not reproduced.
- Observed: bulk progression was described as processing decisions in caller-provided order while locking source enrollments.
- Risk: two overlapping batches with different input orders could deadlock if each locks the same source rows in reverse order.
- Suggested mitigation: deterministic sort by source enrollment ID before acquiring locks, with real concurrent tests against disposable data.
- No migration authorized; do not label this a confirmed deadlock until reproduced.

## F-003 — Database tests may be catalog assertions rather than runtime simulations
- Status: verified limitation in reviewed test descriptions.
- Observed: some SQL tests assert function definitions, grants, policies, and catalog metadata rather than executing concurrent multi-persona workflows.
- Risk: passing catalog tests alone does not establish runtime race safety or complete role isolation.
- Follow-up: add disposable-database persona and concurrency tests before release claims.

## F-004 — Grading-engine parity
- Status: active investigation assigned to Claude.
- Observed: the previous bounded-band conversion behavior did not match the reviewed DepEd TLE workbook's approximate lower-bound lookup behavior in some gaps; intermediate rounding also differed in sampled comparisons.
- Follow-up: await Claude's fixture-backed parity report and review the implementation/versioning impact. Do not overlap the owned engine files.


## F-005 — Engineering documentation drift
- Status: confirmed on 2026-12-26.
- Observed: `supabase/README.md` ended at migration 0021 while the implementation tree and guarded workflow include migrations 0022–0029 and tests 0015–0023. The feature README also described the Phase 0 directory layout as current. The canonical state/task board did not reflect all open PRs and the exact Claude parity-test branch/commit.
- Risk: agents may apply migrations from stale instructions, duplicate work, or assume code/PRs are integrated when they are not.
- Resolution: reconcile documentation against the live Git tree, open PRs, and observed workflow runs. Keep `.ai/CURRENT_STATE.md` as the canonical engineering snapshot and refresh it before each new task.

## F-006 — In-app roadmap status is stale
- Status: confirmed in source at implementation baseline.
- Observed: `src/data/roadmapData.ts` still marks Phase 0 active and Phases 1–9 planned while the feature branch contains substantial database-backed academic, grading, reporting and progression implementation.
- Risk: the in-app roadmap misrepresents implementation progress.
- Resolution: track a separate code task to derive or update roadmap statuses from verified milestones. This documentation reconciliation does not modify application code.

## F-007 — DepEd parity test branch documents unresolved calculation defects
- Status: confirmed in Claude's latest observed test commit `0e7ecb1def62ca0fe87ea4bacd29ebdc57ccce59`.
- Observed: the test commit adds a 2024–25 Grade 10 TLE fixture covering 87 learner-quarter results. Its handoff reports parity on those fixture quarterly grades but retains `.fails` tests for conversion-band gaps, intermediate rounding and randomized parity; it reports 761 mismatches in 200,000 generated learners, including 300 pass/fail flips.
- Risk: official grades near band boundaries may diverge from the DepEd workbook semantics.
- Resolution: Claude must implement and verify the fix on an explicitly identified branch, then remove the expected-failure markers only when the tests pass. Do not overlap the grading engine files before handoff/ownership refresh.
