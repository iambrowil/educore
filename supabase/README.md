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

## Review & Apply Order (Supabase SQL Editor or CLI)

1. Run `0001` → `0002` → `0003` (skip any already applied and verified in your project).
2. Run `tests/0001_identity_rls_isolation_test.sql` → confirm `PASS 1`–`PASS 6`.
3. Run `0004` → `0005` → `0006` (each wrapped in `begin; ... commit;`).
4. Run `tests/0002_academic_rls_isolation_test.sql` → confirm `PASS 1`–`PASS 12`.
5. Run `0007` → `tests/0003_template_lab_rls_test.sql` → confirm `PASS 1`–`PASS 6`.
6. Run `0008` → `0009` → `0010` → `tests/0004_grading_and_results_rls_test.sql` → confirm `PASS 1`–`PASS 7`. Because all test scripts end with `rollback;`, zero synthetic data stays in your database.

7. Run `0011` → `0012` → `tests/0005_trusted_academic_record_integrity_test.sql` → `0013` → `tests/0006_grade_submission_review_integrity_test.sql` → `0014` → `tests/0007_published_report_portal_metadata_test.sql`.
8. Run all migrations and tests against a dedicated non-production Supabase project before enabling the production portal. The catalog tests do not replace runtime persona tests for teacher assignment boundaries, reviewer separation, return/resubmit, approval rollback, immutable result snapshots, and student-own-record versus cross-student denial. The Reports page reads official class-record snapshots; the production student portal resolves the linked student profile and reads only its own published progress snapshots.


## Automated non-production database validation

A guarded GitHub Actions workflow is available at `.github/workflows/supabase-non-production.yml`.

1. Create a dedicated Supabase test project. Do not use the production project or a project containing real learner data; the workflow applies all migrations from `0001` through `0014`.
2. In the repository's GitHub Actions secrets, add `SUPABASE_TEST_DB_URL` using that project's PostgreSQL connection string. Keep it out of source files and chat.
3. Open **Actions → Supabase Non-Production Integration → Run workflow**. Select the feature branch, enter that test project's 20-character project ref, and explicitly confirm that it is non-production.
4. The workflow verifies either the project's direct database host or its Supabase session-pooler host with the matching `postgres.<project-ref>` username, refuses to run if EduCore tables already exist, then applies migrations and runs SQL tests `0001`–`0007` in dependency order. Use a fresh, disposable project for each full run. It stops at the first SQL error.
5. A successful run validates migration execution and the included SQL integrity/catalog tests. It does **not** replace runtime persona tests using separate student, teacher, and reviewer accounts, nor a real invitation-email test.

The workflow is manual-only and does not deploy the application. Never add a production database URL to `SUPABASE_TEST_DB_URL`.
