# G0 security-definer source review — first tranche

**Status:** source-code review only; no SQL executed and no database changes.
**Reviewed:** 2026-12-31
**Working branch:** `feature/roster-persistence-foundation`
**Source branches reviewed:** `feature/roster-intake-approval`, `feat/wp2-school-admin-lifecycle`, `feat/pdf-ecr-grade-consolidation-current`.

## Scope and limits

This is the first source-level tranche, not a claim that all 21 authenticated-callable public SECURITY DEFINER functions have been fully reviewed. It covers the roster RPC family, the applied WP2 RPC-hardening migration, and the central ECR review/edit/verify/file-access functions. Preview catalog findings are recorded separately in `governance-roster-migration-dependency-map.md`.

SECURITY DEFINER is not itself a vulnerability. These functions execute with owner privileges, so their bodies and EXECUTE ACLs form the effective authorization boundary. All recommendations below require additive migrations and negative tests; do not edit or replay migrations already applied to preview.

## 1. Roster RPC family — source: roster 0042/0043

| Function | Current source behavior | Decision |
|---|---|---|
| `set_section_roster_editor(uuid,uuid,boolean)` | Any holder of `academics.manage` can grant/revoke adviser roster editing. | **Rewrite.** Only Owner-issued explicit roster-edit delegation may grant/revoke. Require licensed school, active Owner actor, exact section and eligible active Teacher/adviser, reason, idempotency, and audit. |
| `my_roster_sections(uuid)` | Returns active sections for which `can_edit_section_roster` is true. | **Rewrite/retain concept.** Require active licensed membership and explicit roster-edit capability; keep response limited to authorized section IDs. |
| `create_roster_import(...)` | Checks roster editor helper, validates section/year/grade and 1–500 rows, verifies each parsed row quotes source text, creates batch/rows/event. | **Rewrite/retain workflow.** Add central license check, explicit capability, strict JSON field/type/length validation, and source/evidence size bounds. Keep atomic event creation. |
| `attach_roster_import_file(...)` | Checks batch editor, draft/PDF state, path prefix and object existence; creates file metadata/event. | **Rewrite.** Add license check, verify authenticated uploader owns the object or trusted upload path, enforce bucket/path/content metadata and immutable source, audit file access. Client-provided SHA-256 is not proof of file bytes. |
| `update_roster_import_row(...)` | Uses batch/row locks and optimistic version; advisers can correct names/skip; `academics.manage` holders can resolve identity. | **Rewrite.** Keep locking/versioning and adviser redaction. Identity resolution must be a separately granted capability; validate resolution enum, prevent invalid transitions, require reason for overrides, and keep school/batch/row consistency checks. |
| `roster_import_matches(uuid)` | Advisers see match existence only; `academics.manage` holders see student ID/number/name. | **Rewrite/retain redaction.** Gate identity details with explicit identity-resolution permission; license and batch state required. Avoid exposing unnecessary identity data. |
| `submit_roster_import(uuid)` | Authorized roster editor submits after source PDF attachment and name confirmation checks; records event. | **Rewrite/retain.** Add license/capability checks and ensure submission cannot be repeated or bypass review state. |
| `cancel_roster_import(uuid,text)` | Editor can cancel draft; `academics.manage` can cancel submitted draft; reason required. | **Rewrite/retain.** Add license and explicit cancel/review authority, state-transition checks, reason normalization, immutable audit. |
| `approve_roster_import(uuid)` | Any `academics.manage` holder can create student identities and active section enrollments in one transaction; rejects existing active enrollment in a different section and enforces section capacity. | **Replace before pilot use.** Approval is an identity/enrollment write, not merely draft approval. Requires explicit Owner-approved roster approval capability, licensed school, transfer/reassignment workflow, duplicate and concurrency protections, full audit, and a separately approved enrollment side-effect design. Do not expose this function as-is. |
| `get_roster_import_rows(uuid)` | Redacts student number, existing student ID, and override reason unless caller has `academics.manage`; direct authenticated SELECT on rows revoked. | **Rewrite/retain redaction.** Keep RPC-only read boundary, but use explicit identity-resolution permission, license-aware checks, and field-level minimization. |

### Roster helper findings

- `private.can_edit_section_roster` currently accepts either `academics.manage` or an adviser with a row in `section_roster_editors`. The adviser branch checks active profile, membership, employment and current adviser assignment; it does not explicitly require the Teacher role or an Owner-issued capability.
- `private.can_edit_roster_batch` delegates to that helper and inherits its authority.
- Preview catalog review found the related `private.has_permission` helper includes a platform-super-admin bypass. The roster helper therefore inherits that bypass for the Admin path.
- The roster functions pin `search_path` and revoke PUBLIC/anon EXECUTE, granting authenticated EXECUTE. That is a sound ACL pattern to preserve, but does not cure broad authorization semantics.
- The roster Storage policies call `private.can_access_roster_object(name)`; the inspected policy expressions did not visibly include a central license check. Reconcile bucket/path/school/batch checks and licensing in the shared access layer.

## 2. WP2 RPC hardening migration — source: WP2 0033

- `public.revise_computed_result(uuid,text,numeric,numeric,text,jsonb,jsonb,text,text)`: authenticated EXECUTE is revoked from PUBLIC, anon, and authenticated. **Retain this restriction** for the legacy computed-grade engine. Do not restore it as a workaround for manual already-calculated-grade entry.
- `private.audit_section_enrollment()`: trigger-only SECURITY DEFINER function writes an audit row for enrollment INSERT/UPDATE/DELETE, including actor (nullable for service/maintenance), school, target, and old/new status. Direct EXECUTE is revoked from PUBLIC, anon, and authenticated. **Retain the audit concept after review** of event completeness and service-actor semantics. Keep it trigger-only; do not grant ordinary RPC EXECUTE.
- This migration does not by itself prove that preview has applied 0033. The preview migration-history query did not show this migration; catalog still showed authenticated EXECUTE on `revise_computed_result`. Preserve that discrepancy as a G0/G2 action.

## 3. ECR subject editor and correction functions — source: ECR 0033

- `private.is_ecr_subject_editor(uuid,uuid)`: checks active profile/membership, active teacher profile, and primary/co-teacher/substitute offering assignment. It does **not** check that the membership currently has the ordinary Teacher role or a specific Owner-granted ECR capability; it also has no license check and no explicit school super-admin exclusion. **Rewrite** to require licensed school, active Teacher membership, exact active subject assignment and permitted assignment role.
- `public.revise_ecr_subject_grade_record(uuid,jsonb,jsonb,text,text)`: allows either `results.revise` or subject-editor assignment to revise a record; it writes the actor into `verified_by`/ `verified_at` and resolves open correction requests. **Do not use as-is.** It conflates editor and verifier, lets an Admin with the legacy permission revise, and does not implement three distinct actors. Replace with separate authorization, edit, and verification transitions.
- `public.create_manual_ecr_grade_record(uuid,uuid,jsonb,jsonb,text,text)`: allows `results.revise` or subject-editor assignment; creates a record immediately as `verified` with `verified_by = actor`. **Replace.** Manual entry must create an unverified/pending record; require a distinct authorized verifier, with no self-verification. Validate active enrollment and exact school/offering/student relationship as current source does.

## 4. ECR review and verification — source: ECR 0038/0039

- `public.review_ecr_extracted_row(...)`: allows `results.revise` Admin or subject editor to review/match rows, writes `reviewed_by`, and records an immutable row revision. It checks the learner belongs to the active section roster. **Retain evidence/revision concept, rewrite authority.** Review must be scoped to a licensed school and permitted Teacher assignment or explicitly delegated reviewer; preserve row-level audit and enrollment matching.
- `public.get_ecr_review_roster(uuid)`: returns learner identity fields after checking Admin `results.revise` or subject editor. **Rewrite.** Add license, active Teacher role/capability, exact offering scope, and minimal identity projection.
- `public.verify_ecr_submission(uuid,text)` (ECR 0038): allows either Admin with `results.revise` or the subject editor to verify. It promotes all matched rows to canonical grade records and sets `verified_by = auth.uid()`. **Reject as-is.** It permits an editor/submitter to self-verify and lacks the required three-person authorization/edit/verify separation.
- ECR 0039 adds `p_replace_existing`; an Admin with `results.revise` may supersede existing verified/corrected records and verify replacements. **Reject as-is.** It remains an Admin override, not a separately authorized correction; replacement must pass the same three-person correction workflow and preserve the previous record as immutable history.
- These functions check status, duplicate matching, row review, and conflict conditions. Preserve those validations where correct, but add concurrency/uniqueness protection at the database level and actor separation.

## 5. ECR PDF access — source: ECR 0040

- `public.get_ecr_submission_file_access(uuid)`: permits school result readers/finalizers/revisers, assigned subject editor, or section adviser with advisory read permission. **Rewrite.** Add license gating, support-case-scoped access if applicable, exact assignment/advisory scope, and an append-only access event before returning storage metadata.
- `public.get_adviser_ecr_submission_files(uuid,uuid,uuid)`: checks caller permission and section adviser relationship, then returns submission metadata. **Rewrite.** Verify the section, academic period, school and every joined record are consistent; apply license and minimal metadata rules.
- Signed URL generation remains server-side; never expose service-role credentials or public bucket access.

## 6. Cross-cutting disposition

### Preserve as design patterns
- Revoke PUBLIC/anon EXECUTE and grant only the intended authenticated RPCs.
- Keep direct table writes revoked for sensitive roster/ECR evidence tables.
- Preserve optimistic row versioning, deterministic lock order, immutable event/revision history, source-line evidence, duplicate detection, and atomic transactions.
- Keep trigger-only audit functions non-callable as ordinary RPCs.
- Keep ECR original PDFs private and signed URLs server-generated.

### Rewrite before pilot use
- All roster authorization helpers/RPCs to use explicit Owner-issued capabilities and central license-aware school scope.
- All ECR editor/review/verify/correction functions to use the approved Owner permission model and three-person correction workflow.
- Storage access policies/helpers to enforce license, bucket, path, school, object and support-case scope consistently.
- Legacy grade RPC grants and role mappings to prevent the old computed-grade workflow from being reactivated accidentally.

### Revoke/disable from client API
- Legacy `revise_computed_result` remains revoked from authenticated.
- Do not expose old ECR `verify_ecr_submission`, `revise_ecr_subject_grade_record`, or `create_manual_ecr_grade_record` signatures as active client entry points after the replacement workflow exists.
- Do not expose `approve_roster_import` as currently implemented before the new roster approval and enrollment boundary is ready.

## 7. Mandatory negative tests for this tranche

1. Suspended/unlicensed school: every roster/ECR RPC and Storage read/write denied.
2. Platform super-admin without a support case: no school-scoped roster/ECR access or mutation.
3. Admin without explicit Owner-issued roster/identity/grade capability: cannot grant roster editor, resolve identity, approve enrollment, edit or verify grades.
4. Adviser without explicit roster delegation: cannot read or mutate roster draft.
5. Former adviser or inactive Teacher: all roster access revoked immediately; historical events remain.
6. Cross-school batch, row, student, offering, section, and Storage path IDs: denied without data leakage.
7. Manual ECR entry: creator cannot verify; record remains pending until a distinct authorized verifier approves.
8. Grade correction: authorizer, editor, verifier are three distinct actors; every pairwise collision is rejected.
9. Verified grade: direct table update, old RPC, replacement RPC and platform support path cannot alter it outside the authorized correction lifecycle.
10. PDF access: unlicensed school, wrong assignment, wrong advisory section, or out-of-case support actor denied; access logged.
11. Roster approval: duplicate student, active enrollment in another section, capacity race, concurrent approval and stale batch state all fail atomically.
12. Legacy grade engine: authenticated callers cannot invoke revoked computed-grade submission/revision/publish paths outside the approved new workflow.

## 8. Owner/Admin appointment source review — WP2 0031

- `public.request_school_admin_appointment(uuid,uuid,text)`: requires `memberships.admin_appoint`, active school and active target membership, reason, and writes request/event. **Retire as an active workflow; preserve existing rows/events.** The two-person requester/approver model is superseded by the approved single-Owner grant lifecycle. Replace with Owner-only Admin appointment RPCs, single-use invitation semantics where applicable, and auditable grant/revoke/suspend.
- `public.approve_school_admin_appointment(uuid,text)`: prevents self-approval, locks appointment/school/target membership, checks expiry/status, and assigns the global `school_admin` role. **Do not reuse unchanged.** Owner is the only authority for Admin appointments; this legacy two-person flow must not be repurposed or left callable as a parallel route.
- `private.prevent_generic_school_admin_assignment()`: trigger blocks generic assignment of the protected `school_admin` role unless tied to a valid approved appointment; permits pure deactivation. **Preserve the protected-role invariant, rewrite its source of authority.** Future guard must require an Owner-authorized grant record and prohibit generic Admin assignment; keep history immutable.
- `private.guard_last_school_admin()`: serializes removal decisions on the school row and prevents removal of the last active school_admin. **Replace with Owner anti-lockout invariant.** Exactly one active Owner must exist, and Owner cannot be suspended/demoted/deleted while owner. Recovery is platform-owner/delegated developer only. Preserve locking/anti-lockout intent but do not equate Owner with school_admin.
- `private.prevent_school_membership_identity_change()`: prevents changing the profile identity attached to a membership. **Retain.** It protects historical identity linkage and is consistent with ending an old membership and creating a new one instead of transferring its identity.
- `private.prevent_school_admin_appointment_event_mutation()`: append-only appointment event trigger. **Retain pattern** for legacy history and future governance events; ensure trigger function is not callable as an ordinary RPC.

The WP2 0031 migration also grants the legacy `memberships.admin_appoint` permission to global `school_admin` and `super_admin` roles. This is incompatible with the Owner-only rule. The preview's existing `school_admin_appointments` and event rows must remain as historical records; retire the old request/approval RPCs and remove their active grants only in a reviewed additive migration after app callers are updated.

## 9. Legacy computed-grade and report functions — base 0010/0012

- `public.revise_computed_result(...)`: writes a caller-supplied score, final grade, descriptor, competency summary, snapshot, checksum, and engine version to a finalized computed result, with reason/revision/audit records. The trigger checks a matching revision snapshot. **Keep client EXECUTE revoked** and retire from the selected pilot API. This is the old computed/transmutation engine, not the approved already-calculated ECR workflow.
- `private.protect_finalized_result()`: protects finalized computed results by requiring `results.revise` and a matching immutable `result_revisions` row. **Retain only during legacy compatibility.** It is not a substitute for the new three-person ECR correction guard; replace after all legacy paths are frozen and dependency-tested.
- `private.prepare_report_snapshot()`: verifies authenticated actor matches `generated_by`, validates school consistency for school-year/period/student/offering, computes server-side SHA-256 payload checksum, and timestamps the snapshot. **Retain as an integrity pattern**, but ensure insert authorization requires the proper report/release capability and license state; current earlier policy allowed broad school readers to insert non-official snapshots.
- `private.prevent_mutation()`: shared append-only trigger helper used by audit/revision/event records. **Retain** and keep trigger-only / non-callable from ordinary clients.


## 11. Student enrollment, transfer, and progression RPCs — source: Staff 0024–0029

These functions are present in the older Staff branch and are relevant because roster approval and class reassignment depend on their semantics. Their use of `academics.manage` is not automatically wrong for routine school-admin operations, but the helper currently inherits the platform-super-admin bypass and none of these functions centrally checks school license status.

| Function | Current source behavior | Decision |
|---|---|---|
| `public.create_student_enrollment(...)` | Creates learner identity, optional LRN and optional homeroom enrollment atomically; requires `academics.manage`, and `students.manage_lrn` for LRN; locks section for capacity. | **Retain concept, rewrite authorization.** Keep atomicity and capacity locking. Require active licensed school and explicit school-scoped enrollment permission; validate school year/section and audit identity creation plus placement. LRN remains separately permissioned. |
| `public.assign_existing_student_to_section(uuid,uuid,uuid)` | Requires `academics.manage`; verifies same-school active student/section, no existing active enrollment in that year, capacity lock, then creates enrollment. | **Retain concept, rewrite.** Add license and reasoned/audited placement. Confirm no stale or duplicate active enrollment under concurrency. |
| `public.transfer_student_section(uuid,uuid,uuid)` | Requires `academics.manage`; locks target and source, closes source placement and creates destination placement, preserving history. | **Retain concept, rewrite.** User approved learner transfer as a distinct audited workflow. Require reason, actor, active license, same-school constraints, source/destination validity and a consistent lock order; audit before/after section IDs. |
| `public.record_student_progression(...)` | Requires `academics.manage`; validates source/target school years and grade-level progression, capacity and duplicate target enrollment; writes decision and updates enrollment/student status. | **Retain concept, rewrite.** Add license and explicit progression permission, required reasons for exceptional decisions, immutable decision audit, idempotency/concurrency handling, and no cross-school IDs. |
| `public.record_student_progression_batch(uuid,uuid,jsonb)` | SECURITY INVOKER wrapper validates 1–500 JSON items and unique source enrollment IDs, then calls the single-student RPC in one transaction. | **Retain only after review.** Validate all keys/types/lengths and duplicate student IDs, preserve all-or-nothing semantics, and ensure invoker table/function grants do not create an unintended direct-write path. |

The single progression function is SECURITY DEFINER; the batch wrapper is SECURITY INVOKER. Do not classify every RPC as SECURITY DEFINER solely because it appears in a privileged workflow.

### Legacy grade submission RPCs — source: Staff 0013

- `public.assert_teacher_offering_submission(uuid,uuid)`: checks authenticated caller, `assessments.manage_assigned`, assigned-teacher relationship and no pending submission. **Retire from pilot grade flow.** The pilot is not a computed-grade engine; no legacy submission RPC should become a substitute for ECR filing/manual already-calculated grades.
- `public.submit_grade_batch(uuid,uuid,jsonb)`: requires assigned-teacher permission and validates active offering, one published grading configuration, full learner coverage, unique result IDs and draft results before creating a batch. **Keep authenticated EXECUTE revoked** in the final pilot API. This accepts IDs for computed-result batches, not ECR PDF filing.
- `public.review_grade_submission(uuid,text,text)`: legacy independent review transition. Preview inspection found it requires `results.finalize` and blocks the original submitter, but does not verify reviewer assignment to the offering. **Retire/replace** with the ECR review/three-actor process; never treat `results.finalize` alone as sufficient.
- `public.publish_grade_submission(uuid)`: legacy publication transition. Preview inspection found `results.finalize` is checked but publisher is not additionally required to be assigned to the class offering. **Retire/replace** with explicit Owner-granted grade-release permission and release-scope checks.
- `private.prevent_submitted_grade_evidence_change()`, `private.prevent_submitted_enrollment_change()`, `private.prevent_submitted_configuration_assignment_change()`, and `private.prevent_submitted_result_change()`: lock legacy assessment/configuration/enrollment/computed-result inputs while a batch is submitted. **Keep during compatibility/freeze.** Map all callers before retiring; they do not implement the ECR three-person correction lock.

### Additional negative tests

13. Enrollment, placement, transfer and progression RPCs reject suspended/unlicensed schools and cross-school identifiers.
14. Teacher/class reassignment and learner transfer require reasoned immutable before/after audit records; no direct table update bypass.
15. Bulk progression rejects duplicate learner/source enrollment, malformed JSON, over-capacity and stale concurrent state atomically.
16. Legacy `submit_grade_batch`, `review_grade_submission`, and `publish_grade_submission` are unavailable to ordinary authenticated clients after the pilot freeze; grade release is handled only by the new explicit release capability.

## 12. Remaining G0 work

This review now covers the roster RPC family, Owner/Admin appointment lifecycle, ECR review/edit/verify/file access, and the legacy computed-grade revision/report integrity functions. It still does not complete the preview's 21-function public SECURITY DEFINER inventory. Still required:
- Review student enrollment/progression and legacy grade submit/review/publish RPC definitions and their app call sites.
- Export exact function ACLs (including PUBLIC/inherited grants), owner, language, volatility, security mode, config/search_path and definition into a reviewable matrix.
- Build trigger-to-function dependency graph and classify each trigger as audit, integrity, workflow, or legacy grade engine.
- Reconcile all Storage policy helper definitions and application/API call sites.
- Complete local combined replay and preview-vs-local catalog comparison before drafting G1 SQL.
