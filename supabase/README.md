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

## Review & Apply Order (Supabase SQL Editor or CLI)

1. Run `0001` → `0002` → `0003` (skip any already applied and verified in your project).
2. Run `tests/0001_identity_rls_isolation_test.sql` → confirm `PASS 1`–`PASS 6`.
3. Run `0004` → `0005` → `0006` (each wrapped in `begin; ... commit;`).
4. Run `tests/0002_academic_rls_isolation_test.sql` → confirm `PASS 1`–`PASS 12`. Because both test scripts end with `rollback;`, zero synthetic data stays in your database.

## Planned Next Migrations

- `0007` — Excel Template Lab metadata & private storage bucket policies (Phase 3)
- `0008` — Policy Registry & immutable Grading Configurations (Phase 5)
- `0009` — Hybrid Assessments (numerical, descriptive, rubric, competency) (Phases 6–7)
- `0010` — Results, Revisions, Reports & Audit Logs (Phases 7–8)
