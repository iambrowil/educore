# G0 Database Trigger and Function Dependency Review

**Status:** Read-only source/catalog review; design findings only.  
**Reviewed:** 2026-12-31  
**Target:** Supabase preview project `educore-preview` (`jhtltjzucpzkxjzmozmn`) and branch `feature/roster-persistence-foundation`.  
**No changes:** No SQL was written or applied, no trigger/function was altered, no tests or workflows were dispatched, and no deployment/merge occurred.

## 1. Executive result

The live preview catalog currently contains 96 non-internal triggers on 43 public tables, all enabled, invoking 32 trigger functions. The trigger graph falls into five practical groups:

1. **Preserve:** tenant identity, academic-year/period consistency, assessment score bounds, immutable audit/evidence, timestamps, and report snapshot integrity.
2. **Rewrite around approved governance:** last-school-admin guards, role assignment protections, and membership/profile administration. The target model is exactly one Owner, Owner-only Admin appointment, and no platform-super-admin bypass.
3. **Compatibility-only / retire later:** triggers that lock assessment evidence, enrollment, configuration assignment, and computed results while a legacy `grade_submission_batches` row is submitted.
4. **Review/deprioritize:** Excel template and grading-engine configuration triggers. They are not part of the pilot workflow, but cannot be removed until existing records and all app/RPC dependencies are proven unused.
5. **Unknown until test coverage is verified:** any trigger whose behavior depends on direct DML, privileged RPCs, or migrations not represented in the preview.

The central operational warning is that removing the old grade submission UI/RPCs does **not** make its database triggers safe to drop. They still protect existing computed-result and assessment records and can still affect admin/teacher operations or migration/service paths.

## 2. Trigger dependency matrix

| Table(s) | Trigger function(s) | What it protects/does | Target disposition |
|---|---|---|---|
| Most school-scoped academic, identity, assessment, enrollment and configuration tables | `prevent_school_id_change` | Prevents changing a record's school after creation. | **Preserve.** Keep tenant identity immutable; test any approved transfer as a new audited relationship, not school_id mutation. |
| `academic_periods`, `class_offerings`, `student_section_enrollments` | `validate_academic_period_bounds`, `validate_class_offering_year`, `validate_section_enrollment_year` | Enforces school-year/date alignment across periods, sections and learner placement. | **Preserve.** These are core roster/academic integrity controls. Add negative tests for cross-year and cross-school references. |
| `assessment_scores` | `validate_assessment_score_bounds` | Rejects numerical scores above maximum and clears numeric values for missing/excused/exempt statuses. | **Preserve conditionally.** Legacy score entry is out of pilot, but integrity is valuable for retained historical records. |
| `audit_logs`, `grade_submission_events`, `roster_import_events`, `roster_import_files`, `result_revisions`, `report_snapshots` | `prevent_mutation` and appointment-event immutability helper | Makes audit/evidence/history rows append-only. | **Preserve.** No hard-delete or in-place editing of governance/audit history. Ensure only intended append RPCs can create events. |
| `school_memberships`, `membership_roles`, `profiles` | `guard_last_school_admin` | Prevents deactivation/removal of the last active school_admin; currently built around the old Admin model. | **Rewrite.** Preserve anti-lockout intent, but enforce exactly one active Owner and an audited platform recovery path. Do not simply remove the guard. |
| `membership_roles`, `role_definitions`, `role_permissions`, `profiles` | `enforce_membership_role_scope`, `prevent_generic_school_admin_assignment`, `protect_global_school_admin_role`, `protect_profile_admin_fields`, `enforce_role_permission_scope` | Protects role scope and sensitive role/profile attributes. | **Rewrite/extend.** Must block generic assignment of protected roles and special academic permissions; Owner-only grants/revokes; no school Admin self-elevation. |
| `computed_results` | `protect_finalized_result` | Locks finalized/revised computed grades unless `results.revise` and a matching immutable `result_revisions` snapshot exist. | **Compatibility-only; replace before legacy retirement.** It is coupled to the computed-grade engine and does not implement the approved three-person ECR correction process. |
| `assessment_items`, `assessment_scores` | `prevent_submitted_grade_evidence_change` | Locks assessment evidence while the related class offering has a submitted legacy grade batch. | **Compatibility-only.** Keep during freeze/transition; later remove only with proof no legacy batch or app path depends on it. |
| `computed_results` | `prevent_submitted_result_change` | Locks results associated with submitted legacy batches; includes independent reviewer checks for that workflow. | **Compatibility-only.** Does not replace three-person correction/verification. Retain until legacy results are archived/retired. |
| `student_subject_enrollments` | `prevent_submitted_enrollment_change` | Locks subject enrollment while the associated class offering is under legacy review. | **Compatibility-only, then likely rewrite.** The pilot still needs reasoned/audited teacher and learner reassignment, not blanket locks tied to grade-batch status. |
| `configuration_assignments` | `prevent_submitted_configuration_assignment_change` | Locks grading configuration assignment while a legacy batch is submitted. | **Compatibility-only.** Keep until legacy batches are closed and configuration lifecycle is deliberately retired. |
| `report_snapshots` | SECURITY DEFINER `prepare_report_snapshot` plus `prevent_mutation` | Verifies actor matches auth.uid(), checks school ownership of referenced entities, enriches labels and computes SHA-256 checksum; then makes snapshot immutable. | **Preserve integrity, rewrite authorization boundary.** Add explicit report-generation/release permission and license checks at the RPC/API boundary. |
| `school_years`, `sections`, `class_offerings`, `teacher_assignments`, learner/guardian tables and other mutable entities | `set_updated_at` | Maintains timestamps. | **Preserve.** Low-risk housekeeping trigger; include in migration smoke tests. |
| Curriculum, learning-area, grading-policy/configuration tables | `enforce_curriculum_version_scope`, `enforce_learning_area_curriculum_scope`, `enforce_grading_config_approval_separation`, `enforce_grading_config_policy_scope`, `enforce_grading_config_submission_integrity`, `enforce_published_config_assignment`, `protect_grading_config_version` | Enforces cross-record curriculum and grading configuration consistency/approval. | **Review/deprioritize.** Keep while legacy academic configuration remains; do not make it part of the ECR pilot. Reassess after data-retention and app caller inventory. |
| `excel_templates`, `excel_template_versions`, `excel_template_sheets`, `excel_template_findings` | `protect_template_version_identity`, `validate_template_finding_sheet` and school-id/timestamp helpers | Protects legacy Excel template metadata and findings. | **Deprioritize; retire later only.** Excel mapping/upload is no longer product direction, but preserve records and compatibility until all references are removed. |
| `school_announcements` | `enforce_school_announcement_author` | Ensures announcement author/school consistency. | **Preserve** if school announcements remain in product; otherwise retire only after feature/caller review. |

## 3. High-risk legacy dependency chain

The current legacy grade freeze is connected as follows:

- `grade_submission_batches` is the status/control record.
- `assessment_items` and `assessment_scores` use `prevent_submitted_grade_evidence_change`.
- `computed_results` uses `prevent_submitted_result_change` and `protect_finalized_result`.
- `student_subject_enrollments` uses `prevent_submitted_enrollment_change`.
- `configuration_assignments` uses `prevent_submitted_configuration_assignment_change`.
- The legacy RPC family includes `submit_grade_batch`, `review_grade_submission`, `publish_grade_submission`, and `revise_computed_result`.

**Implication:** the legacy entry points should be frozen/disabled deliberately, but triggers should remain during the compatibility period. The new ECR model stores already-calculated teacher results and needs its own source evidence, review, correction authorization, independent verification, immutable revision history, and release controls. Reusing the old computed-result trigger logic would preserve the wrong workflow and would not enforce the three-distinct-person rule.

## 4. Roster and enrollment dependency chain

The live preview includes roster import tables and their immutable event/file triggers, but the current roster app screen is still in-memory and does not call the persistence RPCs or upload files. The database-side roster operations therefore remain privileged APIs without verified end-to-end app integration.

Key relationships:

- `roster_import_batches`, `roster_import_rows`, `roster_import_files`, and `roster_import_events` form the draft/correction/attachment/audit lifecycle.
- `get_roster_import_rows` is the intended redacted read path; its access rules currently depend on the old `academics.manage` model.
- `approve_roster_import` creates learner identity/enrollment effects transactionally, but currently accepts broad `academics.manage` authority.
- `set_section_roster_editor` allows `academics.manage` to grant/revoke section roster editing; target authority is Owner-issued explicit delegation.
- `student_section_enrollments` and `student_subject_enrollments` are also touched by academic/legacy grade workflows. Transfers and teacher reassignment need a reasoned, audited transaction; never update tenant identity to represent a transfer.
- Roster event/file rows are immutable, which is consistent with the required audit trail.

**Disposition:** retain roster audit immutability and cross-year/school constraints. Rewrite roster approval, delegation, transfer, and enrollment RPC authorization before pilot persistence is enabled. Add license gates to every RPC and Storage policy.

## 5. Report and audit dependency chain

- `report_snapshots` has a BEFORE INSERT trigger that validates actor and school-scoped foreign references, derives subject/section/period labels, and computes a checksum.
- A second trigger makes the resulting snapshot immutable.
- `audit_logs`, `grade_submission_events`, roster events/files, result revisions, and school-admin appointment events have immutable-history protections.

These integrity controls are valuable and should not be dropped. However, trigger validation is not a substitute for an authorized report-generation RPC, a school license gate, row visibility/release rules, or a controlled signed-download path. Preserve the trigger and add those checks at the trusted write/read boundaries.

## 6. Function dependency and catalog limitations

The live catalog query returned trigger definitions and their trigger functions. A separate `pg_depend` query can show some SQL-level dependencies, but PostgreSQL does not reliably record table/function references embedded inside PL/pgSQL function bodies as catalog dependencies. Therefore, the dependency graph must combine:

1. Trigger-to-function catalog links (verified live).
2. Function-body inspection (verified for key legacy, audit, governance, and report functions).
3. RPC-to-table references from source review (see the G0 SECURITY DEFINER review).
4. RLS/Storage policy references (see the G0 preview privilege snapshot).
5. Application caller map (see the G0 application-to-database caller map).

Do not treat an empty `pg_depend` result as proof a function has no callers. Dynamic SQL, PL/pgSQL bodies, policy expressions, app calls, and migration references require separate inspection.

The live trigger query confirmed all non-internal triggers were enabled. All inspected trigger functions had a pinned `search_path`; this is useful hardening but does not prove authorization correctness. SECURITY DEFINER trigger functions `guard_last_school_admin` and `prepare_report_snapshot` remain privileged execution boundaries and should not be directly callable by client roles. Trigger execution must continue to work after client EXECUTE is revoked.

## 7. Test coverage and gaps

This review did not execute SQL tests or run a test suite. Existing G0 material documents a local replay of migrations 0001–0029 and 23 SQL scripts, but that replay is not a combined replay of the current preview state, WP1/WP2, roster, ECR, or governance branches. The preview's current applied migration history also does not include the ECR tables.

Before any trigger rewrite/retirement, create a disposable combined replay and add tests for:

1. School ID immutability on every tenant-scoped entity.
2. Cross-school and cross-school-year academic period, class offering, section enrollment, and learner placement rejection.
3. Assessment score maximum/status normalization.
4. Append-only audit, roster event/file, report snapshot, and grade evidence history.
5. Report snapshot actor mismatch, cross-school references, checksum stability, and immutability.
6. Exactly-one-Owner anti-lockout, Owner transfer, Owner recovery, Admin appointment, and protected-role assignment rejection.
7. Legacy submitted-batch locks across assessment evidence, computed results, subject enrollments, and configuration assignments while legacy records remain.
8. Three-person ECR correction: authorizer, editor, verifier must be distinct; self-verification and post-verification mutation must fail.
9. Roster approval atomicity, duplicate/transfer conflict handling, concurrency, delegated editor revocation, and license suspension.
10. Trigger-only functions still execute through legitimate DML while direct client EXECUTE is denied.

## 8. Recommended dependency-ordered remediation (not implemented)

1. Inventory all app/RPC/policy/storage callers for every affected table/function.
2. Add the Owner/license/support governance foundation and central license checks first.
3. Replace generic role assignment and legacy Admin guards with Owner-only appointment/transfer/recovery semantics.
4. Replace roster approval/delegation/transfer authorization and prove atomic learner enrollment behavior.
5. Freeze legacy grade RPC entry points after confirming the app has no active callers; retain compatibility triggers.
6. Implement the ECR evidence/correction/review/verification/release workflow with distinct actors and immutable revisions.
7. Migrate report generation to an authorized, licensed RPC/API while retaining snapshot integrity and immutability triggers.
8. Remove legacy triggers only after historical records are closed/archived, all callers are absent, and combined replay plus negative tests pass.
9. Narrow schema/table/sequence/function ACLs and default privileges only after dependency mapping; preserve trigger execution and trusted service paths.

## 9. Related G0 documents

- `docs/audits/g0-preview-privilege-trigger-snapshot.md`
- `docs/audits/g0-security-definer-source-review.md`
- `docs/audits/g0-application-database-caller-map.md`
- `docs/audits/g0-server-api-authorization-and-automation-review.md`
- `docs/architecture/governance-foundation-contract.md`
- `docs/architecture/governance-roster-migration-dependency-map.md`

This is an audit/design artifact only. It does not authorize or perform SQL, migration, application, merge, or deployment changes.
