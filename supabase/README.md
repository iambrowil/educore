# EduCore Database Migrations (Supabase PostgreSQL)

This folder holds incremental, numbered PostgreSQL migrations for EduCore. Apply them in strict numeric order and **verify applied migration history before running new files**.

## Pre-Flight Check (Never Assume Applied State)

Before applying `0004`–`0006` in your Supabase project, check which migrations/tables already exist:

```sql
select table_name
from information_schema.tables
where table_schema = 'public'
order by table_name;
```

Confirm `schools`, `profiles`, `school_memberships`, `permissions`, `role_definitions`, `role_permissions`, and `membership_roles` exist before proceeding to Phase 1C (`0004`–`0006`).

---

## Migration Inventory

### Phase 1B — Identity, Multi-Tenancy & RBAC Core

| File | Purpose | Dependencies |
| :--- | :--- | :--- |
| `migrations/0001_extensions_and_private_security.sql` | Enables `pgcrypto`, creates non-exposed `private` schema, and defines timestamp, immutability, and `school_id` lock triggers. | None |
| `migrations/0002_identity_schools_and_rbac.sql` | Creates `schools`, `profiles`, `school_memberships`, `permissions`, hybrid global/school `role_definitions`, `role_permissions`, `membership_roles`, scope-guard triggers, and baseline seeds. | `0001` |
| `migrations/0003_rls_helpers_and_identity_policies.sql` | Adds private RLS helper functions and default-deny policies across all identity/RBAC tables (plus profile admin-field protection). | `0001`, `0002` |
| `tests/0001_identity_rls_isolation_test.sql` | Self-rolling-back synthetic verification (`PASS 1`–`PASS 6`). | `0001`–`0003` |

### Phase 1C — Academic Calendar, Flexible Enrollment & LRN Isolation

| File | Purpose | Dependencies |
| :--- | :--- | :--- |
| `migrations/0004_academic_calendar_and_curriculum.sql` | Creates `school_years`, configurable `academic_periods` (no hardcoded quarters), `grade_levels`, hybrid global/school `curricula` & `curriculum_versions` with scope triggers, `learning_areas`, and `sections`. | `0001`, `0002` |
| `migrations/0005_people_assignments_and_enrollments.sql` | Creates `teacher_profiles` (plus deferred adviser FK on `sections`), `student_profiles` (internal UUID PK + school-issued `student_number`), isolated `student_identifiers` (optional 12-digit DepEd LRN), login-ready `guardian_profiles` & `student_guardians`, `class_offerings`, `teacher_assignments`, `student_section_enrollments`, and `student_subject_enrollments`. | `0001`, `0002`, `0004` |
| `migrations/0006_academic_rls_and_lrn_policies.sql` | Seeds `students.read_lrn` / `students.manage_lrn`, adds teacher/adviser/student/guardian RLS helpers, enables default-deny RLS on all `0004`–`0005` tables, and exposes `security_invoker` view `student_profiles_with_lrn`. | `0001`–`0005` |
| `tests/0002_academic_rls_isolation_test.sql` | Self-rolling-back synthetic verification (`PASS 1`–`PASS 12`) covering 3-term/4-quarter calendars, cross-school guards, irregular SHS enrollment, LRN masking/denial, and Admin, Principal, Teacher, Adviser, Student, and Parent personas. | `0001`–`0006` |

### Phase 3 — Excel Template Lab & Private Storage

| File | Purpose | Dependencies |
| :--- | :--- | :--- |
| `migrations/0007_excel_template_lab_and_storage.sql` | Creates `excel_templates`, immutable `excel_template_versions` (SHA-256 + path immutability trigger), `excel_template_sheets`, `excel_template_findings` (cross-version guard trigger), deny-by-default RLS policies, and the private `educore-templates` storage bucket (`public = false`, 10 MB, `.xlsx` only) with school-prefix storage policies. | `0001`–`0006` |
| `tests/0003_template_lab_rls_test.sql` | Self-rolling-back verification (`PASS 1`–`PASS 6`) covering authorized upload metadata, checksum immutability, cross-school denial, teacher denial, and storage path UUID parsing. | `0001`–`0007` |

### Phase 4–8 — Policies, Immutable Configs, Hybrid Assessments & Results

| File | Purpose | Dependencies |
| :--- | :--- | :--- |
| `migrations/0008_policies_and_grading_configs.sql` | Creates hybrid `grading_policies`, `template_interpretation_mappings`, `grading_configurations`, immutable `grading_configuration_versions` (with optional `schools.require_dual_approval` guard), `grading_config_approvals`, and `configuration_assignments`. | `0001`–`0007` |
| `migrations/0009_hybrid_assessments.sql` | Creates `assessment_items` (numerical, descriptive, rubric, competency) and `assessment_scores` with server-side upper-bound checks and teacher-assigned RLS. | `0001`–`0008` |
| `migrations/0010_results_revisions_and_audit.sql` | Creates `computed_results` (pinned to `config_version_id` + checksum + finalization lock), append-only `result_revisions`, `report_snapshots`, and immutable `audit_logs`. | `0001`–`0009` |
| `tests/0004_grading_and_results_rls_test.sql` | Self-rolling-back verification (`PASS 1`–`PASS 7`) covering draft config, approval requirement, dual-approval enforcement, published immutability, cross-school denial, and append-only audit logs. | `0001`–`0010` |

| `migrations/0011_school_hub_chat_announcements.sql` | Adds school hub announcements and chat persistence. | `0001`–`0010` |
| `migrations/0012_trusted_academic_record_integrity.sql` | Hardens result revision provenance, trusted report snapshot checksums, and direct revision/audit write restrictions. | `0001`–`0011` |
| `migrations/0013_teacher_grade_submission_review.sql` | Adds teacher submission batches, append-only review events, complete-roster checks, live snapshot verification against the published config and saved evidence, database SHA-256 checksums, roster/assessment/config/result locks during review, reviewer separation, atomic approval/finalization, and idempotent publication of immutable class-record and learner-progress snapshots. Authenticated clients cannot write computed results or official snapshots directly; the trusted server calculator and database publication RPC are the controlled paths. | `0001`–`0012` |
| `tests/0005_trusted_academic_record_integrity_test.sql` | Catalog/privilege verification for trusted revisions and report publication. | `0001`–`0012` |
| `tests/0006_grade_submission_review_integrity_test.sql` | Catalog/privilege verification for trusted grade calculation, submission/review/publication RPCs, immutable review events, official-snapshot access, and submitted-evidence locks. | `0001`–`0013` |
| `migrations/0014_published_report_portal_metadata.sql` | Enriches immutable class-record and student-progress snapshots with subject, section, and academic-period labels before calculating their database SHA-256 checksum. | `0001`–`0013` |
| `tests/0007_published_report_portal_metadata_test.sql` | Catalog assertions for the snapshot metadata/checksum trigger and linked-student self-access policies. | `0001`–`0014` |

| `migrations/0015_grade_reviewer_role_boundary.sql` | Removes finalization authority from teacher roles and assigns it to the principal role. | `0001`–`0014` |
| `tests/0008_grade_reviewer_role_boundary_test.sql` | Verifies the intended teacher, school-admin, and principal finalization permission boundaries. | `0001`–`0015` |
| `migrations/0016_grading_config_review_workflow.sql` | Adds explicit draft submission, independent approval, and authorized publication lifecycle controls for grading configurations. | `0001`–`0015` |
| `tests/0009_grading_config_review_workflow_test.sql` | Verifies grading-configuration review policies, triggers, and permissions. | `0001`–`0016` |
| `migrations/0017_template_mapping_identity.sql` | Enforces one interpretation mapping per template version, sheet, row, and column. | `0001`–`0016` |
| `tests/0010_template_mapping_cell_uniqueness_test.sql` | Verifies the template mapping uniqueness constraint. | `0001`–`0017` |
| `migrations/0018_template_mapping_reviewer_attribution.sql` | Requires template-mapping reviewer attribution to match the authenticated user. | `0001`–`0017` |
| `tests/0011_template_mapping_reviewer_attribution_test.sql` | Verifies the reviewer-attribution trigger and policy. | `0001`–`0018` |
| `migrations/0019_grading_config_submission_integrity.sql` | Locks submitted grading definitions and provenance, requires authenticated reviewer decisions, and enforces approval thresholds and valid lifecycle transitions. | `0001`–`0018` |
| `tests/0012_grading_config_submission_integrity_test.sql` | Verifies grading-configuration submission integrity and reviewer identity safeguards. | `0001`–`0019` |
| `migrations/0020_announcement_author_attribution.sql` | Binds announcement author identity to the authenticated publisher and derives the displayed author from the active profile. | `0001`–`0019` |
| `tests/0013_announcement_author_attribution_test.sql` | Verifies announcement author identity, canonical display name, insert policy, and trigger. | `0001`–`0020` |
| `migrations/0021_report_snapshot_draft_insert_boundary.sql` | Reasserts the actor-bound, draft-only report snapshot client insert policy as a forward repair for databases with historical policy drift. | `0001`–`0020` |
| `tests/0014_report_snapshot_draft_insert_boundary_test.sql` | Verifies report snapshot client inserts are actor-bound, draft-only, and teacher-assignment scoped. | `0001`–`0021` |

| `migrations/0022_unpublished_academic_data_staff_only.sql` | Restricts raw assessment evidence and unpublished computed results to authorized staff; students and guardians receive official records through published snapshots. | `0001`–`0021` |
| `migrations/0023_report_snapshot_pgcrypto_schema_fix.sql` | Fixes the report-snapshot checksum trigger to call the `pgcrypto` digest function in the Supabase `extensions` schema. | `0001`–`0022` |
| `migrations/0024_student_progression_decisions.sql` | Adds audited year-end promotion, retention, graduation, and transfer-out decisions while preserving prior-year enrollment history. | `0001`–`0023` |
| `migrations/0025_student_progression_decision_privileges.sql` | Makes progression decisions readable to authenticated users but writable only through the permission-checked database RPC. | `0001`–`0024` |
| `migrations/0026_atomic_student_enrollment.sql` | Creates a student profile, optional protected LRN, and optional homeroom placement in one transaction. | `0001`–`0025` |
| `migrations/0027_existing_student_section_placement.sql` | Adds an atomic, permission-checked RPC for placing an existing learner into a section with capacity and school-year validation. | `0001`–`0026` |
| `migrations/0028_atomic_student_section_transfer.sql` | Adds atomic section transfers while preserving the previous enrollment history and enforcing capacity/tenant checks. | `0001`–`0027` |
| `migrations/0029_atomic_bulk_student_progression.sql` | Adds all-or-nothing bulk student progression using the validated single-student progression RPC. | `0001`–`0028` |
| `tests/0015_unpublished_academic_data_staff_only_test.sql` | Catalog assertions that unpublished assessment evidence and computed results remain staff-only. | `0001`–`0022` |
| `tests/0016_student_guardian_report_snapshot_rls_runtime_test.sql` | Synthetic runtime personas verify students and guardians can read only their linked official report snapshots. | `0001`–`0022` |
| `tests/0017_grade_submission_reviewer_publication_guardrails_test.sql` | Checks assigned-teacher submission, independent reviewer separation, and publication RPC guardrails. | `0001`–`0022` |
| `tests/0018_grade_workflow_state_machine_test.sql` | Checks submitted → returned → resubmitted → approved → published transitions and retry safety. | `0001`–`0022` |
| `tests/0019_student_progression_decisions_test.sql` | Checks progression RPC authorization, tenant boundaries, row locks, capacity, and decision access. | `0001`–`0024` |
| `tests/0020_atomic_student_enrollment_test.sql` | Checks the atomic student-enrollment RPC, permission boundary, optional LRN, placement and capacity safeguards. | `0001`–`0026` |
| `tests/0021_existing_student_section_placement_test.sql` | Checks authorization, active learner/section, duplicate placement, school year and capacity safeguards. | `0001`–`0027` |
| `tests/0022_atomic_student_section_transfer_test.sql` | Checks authorized section transfer, capacity and preservation of enrollment history. | `0001`–`0028` |
| `tests/0023_atomic_bulk_student_progression_test.sql` | Checks all-or-nothing bulk progression RPC authorization, payload validation, caller privilege context and batch bounds. | `0001`–`0029` |

## Review & Apply Order (Supabase SQL Editor or CLI)

1. Run `0001` → `0002` → `0003` (skip any already applied and verified in your project).
2. Run `tests/0001_identity_rls_isolation_test.sql` → confirm `PASS 1`–`PASS 6`.
3. Run `0004` → `0005` → `0006` (each wrapped in `begin; ... commit;`).
4. Run `tests/0002_academic_rls_isolation_test.sql` → confirm `PASS 1`–`PASS 12`.
5. Run `0007` → `tests/0003_template_lab_rls_test.sql` → confirm `PASS 1`–`PASS 6`.
6. Run `0008` → `0009` → `0010` → `tests/0004_grading_and_results_rls_test.sql` → confirm `PASS 1`–`PASS 7`. Because all test scripts end with `rollback;`, zero synthetic data stays in your database.

7. Run `0011` → `0012` → `tests/0005_trusted_academic_record_integrity_test.sql` → `0013` → `tests/0006_grade_submission_review_integrity_test.sql` → `0014` → `tests/0007_published_report_portal_metadata_test.sql`.
8. Run `0015` → `tests/0008_grade_reviewer_role_boundary_test.sql` → `0016` → `tests/0009_grading_config_review_workflow_test.sql` → `0017` → `tests/0010_template_mapping_cell_uniqueness_test.sql` → `0018` → `tests/0011_template_mapping_reviewer_attribution_test.sql` → `0019` → `tests/0012_grading_config_submission_integrity_test.sql` → `0020` → `tests/0013_announcement_author_attribution_test.sql` → `0021` → `tests/0014_report_snapshot_draft_insert_boundary_test.sql`.
9. Apply `0022` and `0023`, then run `tests/0015_unpublished_academic_data_staff_only_test.sql`, `tests/0005_trusted_academic_record_integrity_test.sql`, `tests/0016_student_guardian_report_snapshot_rls_runtime_test.sql`, `tests/0017_grade_submission_reviewer_publication_guardrails_test.sql`, and `tests/0018_grade_workflow_state_machine_test.sql`.
10. Apply `0024` → `0025` → `0026`, then run `tests/0019_student_progression_decisions_test.sql` and `tests/0020_atomic_student_enrollment_test.sql`. Apply `0027` → `tests/0021_existing_student_section_placement_test.sql`, `0028` → `tests/0022_atomic_student_section_transfer_test.sql`, and `0029` → `tests/0023_atomic_bulk_student_progression_test.sql`.
11. Verify the database migration history and current checkpoint before resuming; never reapply migrations blindly.
12. Run all migrations and tests against a dedicated non-production Supabase project before enabling the production portal. The catalog tests do not replace runtime persona tests for teacher assignment boundaries, reviewer separation, return/resubmit, approval rollback, immutable result snapshots, and student-own-record versus cross-student denial. The Reports page reads official class-record snapshots; the production student portal resolves the linked student profile and reads only its own published progress snapshots.


## Automated non-production database validation

A guarded GitHub Actions workflow is available at `.github/workflows/supabase-non-production.yml`.

1. Use a dedicated disposable Supabase test project. Do not use the production project or a project containing real learner data. A fresh database receives the full migration sequence through `0029`; the workflow also supports only its explicitly recognized, catalog-verified recovery checkpoints (after `0010`, `0014`, and `0021`–`0029`).
2. In the repository's GitHub Actions secrets, add `SUPABASE_TEST_DB_URL` using that project's PostgreSQL connection string. Keep it out of source files and chat.
3. Open **Actions → Supabase Non-Production Integration → Run workflow**. Select the feature branch, enter that test project's 20-character project ref, and explicitly confirm that it is non-production.
4. The workflow verifies the selected project ref against the database host and username, requires explicit non-production confirmation, and accepts only a fresh database or a catalog-verified recovery checkpoint recognized by the workflow (after `0010`, `0014`, or `0021`–`0029`). It applies the remaining migrations through `0029` and SQL tests through `0023` in dependency order, stopping at the first SQL error.
5. A successful run validates migration execution and the included SQL integrity/catalog tests. It does **not** replace runtime persona tests using separate student, teacher, and reviewer accounts, nor a real invitation-email test.

The workflow is manual-only and does not deploy the application. Never add a production database URL to `SUPABASE_TEST_DB_URL`.
