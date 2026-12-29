# SECURITY DEFINER RPC audit

Date: 2026-12-29. Branch: `feat/wp2-school-admin-lifecycle` (PR #29).

## Method and limits

- Read every definition, grant, caller and SQL test for the 11 functions.
- Ran migrations 0001–0033 and the SQL tests on a **local, disposable PostgreSQL 16** with a small Supabase stand-in (`auth.uid()`, roles, storage tables, Supabase-style default grants, `pgcrypto` in `extensions`, and a stand-in `rls_auto_enable`, which no migration creates).
- **Nothing was run on `educore-preview`.** No connector or credentials were available to the auditor. Migration 0033 is **not applied** there.
- The advisor list itself was not available. The 11 names are the `SECURITY DEFINER` functions in `public` that `authenticated` can execute after 0001–0032; the count matches the advisor's.

## Inventory

All 11: owner `postgres`; `search_path` pinned with `pg_temp` last; table references schema-qualified; no `EXECUTE` for `PUBLIC` or `anon`; `authenticated` can execute (until 0033 for `revise_computed_result`). `authenticated` and `anon` have no `CREATE` on `public` locally (confirm on preview). None returns LRN, source files or raw extraction payloads; all return IDs or nothing.

| # | Function | Authorization inside function | Mutates / audit | App caller | Tests before this audit | Class | Severity | Action |
|---|---|---|---|---|---|---|---|---|
| 1 | `revise_computed_result(uuid,text,numeric,numeric,text,jsonb,jsonb,text,text)` | `results.revise` in the result's school | Grade, evidence, checksum / yes | **None** | 0005 (static) | Confirmed integrity gap + legacy | Medium-High | **Restricted in 0033** |
| 2 | `submit_grade_batch(uuid,uuid,jsonb)` | `assessments.manage_assigned` + assigned teacher | Batch, checksums / yes | `server/gradeSubmission.ts` | 0006, 0017, 0018 (static) | Legacy computation; likely broken | Low (security) | Unchanged; retire in WP8 |
| 3 | `assert_teacher_offering_submission(uuid,uuid)` | Same as 2 | Read-only | `server/gradeSubmission.ts` | 0006 (static) | Intentional; legacy | None | Unchanged; retire with 2 |
| 4 | `review_grade_submission(uuid,text,text)` | `results.finalize`; not the submitter | Finalizes results / yes | `GradeSubmissionReviewPage` | 0006, 0017, 0018 (static) | Intentional; legacy | None found | Unchanged |
| 5 | `publish_grade_submission(uuid)` | `results.finalize` | Official snapshots / yes | `GradeSubmissionReviewPage` | 0017, 0018 (static) | Intentional; legacy | None found | Unchanged |
| 6 | `create_student_enrollment(uuid,text,text,text,text,text,text,uuid)` | `academics.manage`; `students.manage_lrn` for LRN; section scoped to school | Learner, LRN, placement / **was none** | `academicService.ts` | 0020 (static) | Audit gap | Medium | Trigger in 0033 |
| 7 | `assign_existing_student_to_section(uuid,uuid,uuid)` | `academics.manage`; learner and section scoped | Placement / **was none** | `academicService.ts` | 0021 (static) | Audit gap | Medium | Trigger in 0033 |
| 8 | `transfer_student_section(uuid,uuid,uuid)` | Same | Placement history / **was none, no actor anywhere** | `academicService.ts` | 0022 (static) | Confirmed audit gap | Medium | Trigger in 0033 |
| 9 | `record_student_progression(uuid,uuid,uuid,uuid,text,uuid,text)` | `academics.manage`; all IDs scoped | Decision (records actor), placement, learner status | `academicService.ts`, batch wrapper | 0019, 0023 (static) | Intentional | Low | Placement changes now also audited |
| 10 | `request_school_admin_appointment(uuid,uuid,text)` | `memberships.admin_appoint` | Request / append-only events | None yet | 0025 (behaviour) | Intentional | Low | Unchanged |
| 11 | `approve_school_admin_appointment(uuid,text)` | `memberships.admin_appoint`; not the requester | Grants `school_admin` / append-only events | None yet | 0025 (behaviour) | Intentional | Low | Unchanged |

Tenant isolation: every function derives or checks the school of the target record before writing. No cross-school write was found; test 0027 exercises other-school callers and mismatched IDs.

## Confirmed gaps

### 1. Direct grade rewrite through `revise_computed_result`
Reproduced locally without 0033: a principal (`results.revise`) calls the RPC through the data API with any values. A finalized 80 became 100, with checksum `aaaa…`, engine version `x` and an invented evidence snapshot. The database does not verify any of them. No screen offers this, and it skips submit/review. Published report snapshots are not updated, so the live result and the official report can disagree. It does require a privileged account, and it writes `result_revisions` and `audit_logs`.

**Decision: B (restrict) now, C (retire) under WP8.** It computes nothing itself, but it overwrites teacher-computed values with whatever the caller sends.

- Writes: `result_revisions`, `computed_results`, `audit_logs`.
- Depends on it: triggers `private.protect_finalized_result` (requires a matching revision) and `private.prevent_submitted_result_change`; test 0005. No frontend, server, job or SQL caller. `src/data/databaseData.ts` only describes `result_revisions`.
- **Consequence:** after 0033 no client can correct a finalized legacy result until a replacement correction flow exists. If schools need that now, do not apply part 1 of 0033.
- Retirement sequence: (1) revoke execute (0033); (2) build the PDF-ECR correction flow; (3) confirm no rows depend on the old path; (4) drop the function only, keeping `result_revisions`, `computed_results`, snapshots, triggers and read policies.

### 2. Section placement changes left no audit record
Reproduced: assigning and transferring a learner wrote zero `audit_logs` rows. 0033 adds a trigger on `student_section_enrollments` (actor, learner, section, old and new status; no names or LRN). Changes made before 0033 cannot be reconstructed.

## Potential issues and observations (not changed)

| Item | Detail | Suggested work |
|---|---|---|
| `submit_grade_batch` calls `public.digest` | Migration 0023 fixed this for snapshots only. With `pgcrypto` in `extensions`, the call has no target, so submission should fail. Inferred from the definition and catalog; not executed end to end. | Verify on preview; fix only if the legacy flow must survive |
| Server computes grades | `server/gradeSubmission.ts` calculates grades, which conflicts with the product rule | WP8 retirement |
| `private.has_permission` ignores `schools.status` | A suspended school's staff keep access. Affects RLS generally | Separate decision |
| Existence oracle | RPCs 4, 5, 11 and 1 return "not found" (`P0002`) before "not authorized" for a random UUID | Low; harmonize later |
| Appointment approval | Does not re-check that the requester still holds the permission, or that the target profile is active (48-hour expiry limits this) | WP2 follow-up |
| Direct table writes | `academics.manage` can write or delete enrollments outside the RPCs, bypassing capacity checks and erasing history (deletes are now audited) | Revoke direct writes once the app is confirmed to use RPCs only |
| Enrollment actor for learner creation | A learner created without a section is still not audited | Extend audit to `student_profiles` |
| Null arguments | A null decision in RPCs 4 and 9 passes the `not in` check and fails later on a constraint | Low |

## Tests

| Test | What it is | Local result |
|---|---|---|
| `0027_security_definer_rpc_behaviour_test.sql` (new) | Behaviour: anonymous, wrong role, other school, mismatched IDs, authorized paths, revision blocked, audit rows | PASS (22 notices) |
| `0005` (edited) | Its assertion that `authenticated` can execute the revision RPC now only asserts `anon` cannot | PASS |
| `0005`–`0026` on the full schema | Existing | PASS |
| `0001`–`0004` on the full schema | Existing | **FAIL**: fixtures assign `school_admin` directly, which 0031 forbids |
| `0001`–`0004` at their own migration checkpoint | Existing | PASS |

Not covered: successful `submit_grade_batch` and `publish_grade_submission` calls; advisers reading raw ECR data (those tables are not on this branch).

`.github/workflows/supabase-non-production.yml` does not apply 0030–0033 or run tests 0024–0027.

## Applying and rolling back 0033

Apply to `educore-preview` only, then run `0027`. It changes no rows. Rollback:

```sql
grant execute on function public.revise_computed_result(uuid,text,numeric,numeric,text,jsonb,jsonb,text,text) to authenticated;
drop trigger trg_audit_section_enrollments on public.student_section_enrollments;
```
