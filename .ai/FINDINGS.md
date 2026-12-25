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
