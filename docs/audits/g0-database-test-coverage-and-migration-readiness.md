# G0 Database Test Coverage and Migration Readiness Gap Analysis

**Status:** Read-only repository and preview-catalog review; no tests executed.  
**Reviewed:** 2026-12-31  
**Branch:** `feature/roster-persistence-foundation`  
**Preview:** `educore-preview` (`jhtltjzucpzkxjzmozmn`)  
**No changes:** No SQL, app code, workflow, database, or environment settings were changed. No workflow was dispatched. No merge or deployment occurred.

## 1. Executive assessment

**Current result: NOT READY for a combined migration or pilot persistence release.**

The branch contains five SQL verification scripts covering the original foundation through migration 0012, and five TypeScript test files for selected app/server helpers. The existing SQL tests are synthetic and rollback-based, which is a good baseline. However, they do not cover the approved Owner/license/support governance model, roster persistence, ECR PDF/correction workflow, storage authorization, or the security hardening identified in the G0 catalog audit.

A more immediate issue was found: the current `supabase-non-production.yml` workflow references migration files 0013 and 0014 and SQL tests 0006 and 0007, but **none of those four files exists on this branch**. The workflow therefore cannot complete its declared migration/test sequence from this branch as checked. It also has no automatic trigger; it is manual `workflow_dispatch` only.

The current CI workflow runs only for pull requests/pushes targeting `main`, `fix/**`, and `test/**`. The active audit branch `feature/roster-persistence-foundation` is not included in those patterns, so commits on this branch do not automatically run that CI workflow.

## 2. Existing SQL test inventory

The branch's `supabase/tests` directory contains exactly these five scripts:

| Test | Existing coverage | Important gaps |
|---|---|---|
| `0001_identity_rls_isolation_test.sql` | Synthetic two-school identity/RLS isolation; cross-school membership and role assignment rejection; global role protection; attempted platform-role self-assignment rejection. | Does not test Owner lifecycle, Admin appointment, generic assignment of Principal/protected academic roles, support case scope, license gating, or direct ACL/default-privilege boundaries. |
| `0002_academic_rls_isolation_test.sql` | Academic calendars, curriculum scope, school-year relationships, student/LRN and guardian data, duplicate homeroom enrollment, flexible subject enrollment, multi-persona RLS. | Does not comprehensively test reasoned learner transfer, teacher reassignment, concurrency, audited atomic enrollment RPCs, explicit Owner-issued roster delegation, or license suspension. |
| `0003_template_lab_rls_test.sql` | Legacy Excel template table/RLS and Storage path parsing/role access. | Excel template feature is deprioritized; no roster PDF upload/download, ECR PDF storage, signed access, file ownership, malware/type/size boundary, or license suspension tests. |
| `0004_grading_and_results_rls_test.sql` | Grading configuration approval/immutability, cross-school read isolation, audit-log append-only behavior. | Tests the legacy grade/configuration model; no three-person ECR correction, self-verification denial, verified-grade lock, source-PDF evidence integrity, release visibility, or grade correction audit chain. |
| `0005_trusted_academic_record_integrity_test.sql` | Catalog/ACL assertions for direct revision/audit insert restrictions, SECURITY DEFINER revision RPC, report policy fields, report snapshot trigger presence. | It asserts authenticated execution of legacy `revise_computed_result`; this must be revisited because the pilot is not a computed-grade revision engine. No end-to-end actor authorization or report license/release enforcement. |

All five scripts use synthetic fixture values and transaction rollback. The test scripts are not proof of a complete preview-compatible migration chain; they were written for particular migration states and several assert legacy behavior that conflicts with approved product/governance decisions.

## 3. Existing application test inventory

The branch contains five Vitest files:

- `tests/apiGuards.test.ts`
- `tests/calculationEngine.test.ts`
- `tests/developerAuth.test.ts`
- `tests/serverAuth.test.ts`
- `tests/templateInspector.test.ts`

These are selected unit/helper tests, not database integration tests. The app's calculation-engine and Excel template tests are legacy/deprioritized product areas and should not be treated as pilot readiness evidence.

**Known contradictory test:** `tests/serverAuth.test.ts` explicitly expects an active platform role with no school permission mapping to pass `templates.manage`. This encodes the platform-role bypass that conflicts with the approved no-super-admin-bypass and case-bound support-access model. Replace with a negative test when the server authorization change is implemented.

The existing test set does not establish:
- licensed vs suspended school behavior across every protected API;
- local-only development bypass vs deployed preview/staging;
- report body school ownership/release validation;
- Owner-only Admin appointment and special-permission grants;
- teacher-only role revocation with membership/history retained;
- support case-bound, read-only, time-limited access;
- ECR file access and extraction-review boundaries.

## 4. Workflow readiness findings

### 4.1 Non-production SQL workflow has missing files

The workflow `.github/workflows/supabase-non-production.yml` references the following sequence:
- migrations `0001` through `0014`;
- SQL tests `0001` through `0007`.

The checked-out branch contains only migrations `0001` through `0012` and tests `0001` through `0005`. The following referenced files are absent:
- `supabase/migrations/0013_teacher_grade_submission_review.sql`
- `supabase/migrations/0014_published_report_portal_metadata.sql`
- `supabase/tests/0006_grade_submission_review_integrity_test.sql`
- `supabase/tests/0007_published_report_portal_metadata_test.sql`

Therefore, this workflow's current file sequence is not executable from this branch as checked. Do not dispatch it. Repair the workflow/file inventory or select a branch with a verified matching migration/test set first. This is a repository consistency finding, not a database failure.

The workflow is manual-only and requires a dedicated non-production project ref, explicit confirmation, and `SUPABASE_TEST_DB_URL`. It refuses an already initialized EduCore database. Those safety checks should be retained.

### 4.2 App CI does not automatically cover this branch

`.github/workflows/ci.yml` triggers on pull requests and pushes to `main`, `fix/**`, and `test/**`. The current `feature/roster-persistence-foundation` branch is not covered by those branch patterns. CI runs npm tests, TypeScript checking, and frontend build when triggered, but this branch is not automatically included under the current trigger filters.

### 4.3 No current combined replay proves readiness

The earlier local replay evidence applies only to migrations 0001–0029 on a separate local-replay branch and is not a combined replay of the current preview schema plus WP1/WP2, roster, ECR, Staff, and governance work. The current audit branch itself contains only the base 0001–0012 migration directory. Do not infer that branch-level docs or isolated tests establish a complete replay.

## 5. Preview-state coverage gaps

Read-only preview catalog inspection previously confirmed:
- roster import tables and RPCs exist, but their current app screen is in-memory and does not call the persistence RPCs or upload/download files;
- ECR submission/extracted-row/subject-grade/correction/revision tables are absent from the preview;
- school ownership and license tables are absent from the preview;
- 21 public SECURITY DEFINER functions are executable by authenticated users, and authenticated has USAGE on the `private` schema;
- broad table/sequence grants and default ACLs remain;
- `private.has_permission` and `private.has_school_membership` still include a platform super-admin bypass;
- legacy grade submit/review/publish/revise RPC execution remains in preview;
- roster Storage policies do not visibly include the central license gate.

These are not covered by the five current SQL tests. They need explicit negative tests against a disposable combined schema before pilot activation.

## 6. Required new test suites

The following test groups are release blockers. They should be authored against the final approved schema and run in a fresh disposable Supabase project, not against production or the existing shared preview.

### A. Governance and authorization
1. Exactly one active Owner per school; cannot suspend/demote/delete the Owner.
2. Owner invitation is single-use, expires after seven days, and cannot be replayed.
3. Only Owner can appoint/remove/suspend Admin or grant/revoke Coordinator, grade-release, and correction permissions.
4. Admin cannot self-elevate or assign protected roles/permissions to another member.
5. Ownership transfer to an active same-school Admin; previous Owner remains Admin.
6. Recovery requires platform owner/delegated developer, evidence, reason, and audit; school Admin cannot self-recover ownership.
7. Teacher revocation removes only the delegated Teacher role assignment; membership, unrelated roles, and history remain intact.
8. No platform-super-admin bypass to school RPCs; support access is case-bound, scoped, read-only, time-limited, and audited.
9. License suspension blocks database RPCs, API routes, and Storage access while preserving data; restore/revocation permissions are enforced.

### B. Roster and enrollment
1. Draft creation, bulk paste parsing, row correction/version locking, submission, approval, cancellation, and immutable event history.
2. Duplicate names/identifiers, ambiguous matches, unexpected/missing roster rows, and cross-school identity collisions.
3. Approval creates student identity, section placement, and enrollment atomically; any failure rolls back all writes.
4. Concurrent approval or duplicate submission cannot create duplicate active placement.
5. Learner transfer and teacher reassignment require reason, permission, and audit; school_id remains immutable.
6. Adviser roster editing works only with explicit Owner-issued delegation; revocation takes effect immediately.
7. Sensitive identity/LRN fields are withheld from unauthorized roles and from ordinary adviser read models.
8. Roster PDF upload/download checks file type/size, school/batch path, role, batch state, and license.

### C. ECR and grade integrity
1. PDF submission is tied to the correct school, subject, period, assigned teacher, and source evidence.
2. Extracted records remain draft/unapproved until review; source-page evidence is retained.
3. Manual entry/revision requires explicit authority and a reason; no grade calculation/transmutation is introduced.
4. Correction authorization, editing, and independent verification require three distinct actors.
5. Subject teacher cannot verify own submission or correction; Owner cannot occupy two roles in one correction.
6. Verified grade records cannot be altered by client DML, Admin shortcuts, platform roles, or direct privileged calls.
7. Revision history is append-only and preserves prior values, reason, actors, timestamps, and source evidence.
8. Release authority controls student/guardian visibility; unreleased results remain hidden.
9. ECR PDF read/download access is school-scoped, permission-checked, license-gated, and audited.

### D. Database and server hardening
1. Authenticated/anon cannot use the `private` schema or execute internal helpers directly.
2. Table ACL tests reject TRUNCATE, REFERENCES, TRIGGER, and unintended direct DML; only exact intended RPCs are executable.
3. Default ACL tests cover both postgres and supabase_admin object owners.
4. Trigger-only SECURITY DEFINER functions remain callable through legitimate triggers but not directly by client roles.
5. All SECURITY DEFINER functions have pinned search_path, explicit authorization, and narrow EXECUTE grants.
6. School license checks are consistently applied to RLS/RPC, Storage, and Express API boundaries.
7. Server preview bypass is explicit/local-only; deployed preview/staging requires authentication and school permissions.
8. Report export validates every record belongs to the requested school and is released/visible to the requester.

### E. Migration and compatibility
1. Fresh replay of the canonical migration sequence succeeds from an empty disposable project.
2. Upgrade replay from the exact preview migration/schema state succeeds without editing or renumbering applied migrations.
3. Existing preview-applied migration history and manually applied SQL are reconciled before migration sequencing.
4. Legacy grade RPCs are frozen without breaking historical record reads or compatibility triggers.
5. Legacy triggers are retired only after historical records are closed/archived and no app/RPC/policy/test path depends on them.
6. A complete schema/RLS/ACL/Storage assertion suite runs after both fresh replay and upgrade replay.

## 7. Readiness gates

| Gate | Current status | Required evidence |
|---|---|---|
| Base identity/academic RLS | Partial baseline | Existing tests 0001–0002 plus new Owner/role/transfer tests |
| Legacy grading/configuration | Partial, outdated | Replace contradictory assertions; retain compatibility tests while records exist |
| Roster persistence | Not ready | End-to-end RPC, transaction, identity redaction, Storage, delegation and license tests |
| ECR workflow | Not ready | ECR schema plus three-person correction, evidence, release and file-access tests |
| Owner/license/support governance | Not ready | Governance schema and negative authorization tests |
| DB least-privilege ACLs | Not ready | Table/sequence/function/default ACL tests and trigger-only execution tests |
| Server/API authorization | Not ready | Platform bypass removal, license gate, explicit preview mode, report payload validation tests |
| Canonical migration replay | Not ready | Repair missing 0013/0014 and 0006/0007 references; then fresh and upgrade replay |
| CI branch coverage | Not ready | Ensure feature branches/PRs receive app CI and DB validation runs only on dedicated non-production targets |

## 8. Recommended order

1. Repair the workflow inventory mismatch and CI branch coverage. Keep the SQL workflow manual and dedicated-non-production-only.
2. Freeze the migration baseline and reconcile all branch migration histories with the preview's actual applied history. Never rewrite applied migrations.
3. Finalize the governance and license foundation before exposing new persistence RPCs.
4. Correct platform-role bypass, private-schema exposure, ACL/default privileges, and API license enforcement.
5. Implement roster RPC authorization/atomicity and complete roster tests.
6. Implement ECR evidence/correction/verification/release schema and complete ECR tests.
7. Add report and Storage tests; then perform fresh and preview-upgrade replays on disposable targets.
8. Only after every gate passes should a draft implementation PR be considered. Merge, deployment, and hosted migration remain separate approvals.

## 9. Related G0 documents

- `docs/audits/g0-preview-privilege-trigger-snapshot.md`
- `docs/audits/g0-database-trigger-function-dependency-review.md`
- `docs/audits/g0-application-database-caller-map.md`
- `docs/audits/g0-server-api-authorization-and-automation-review.md`
- `docs/architecture/governance-foundation-contract.md`

This is a readiness assessment only. It does not authorize implementation, workflow dispatch, SQL application, merge, or deployment.
