# EduCore Database Migrations (Supabase PostgreSQL)

This folder holds incremental, numbered PostgreSQL migrations for EduCore. Apply them in strict numeric order.

## Phase 1B Migrations (Identity, Multi-Tenancy & RLS Core)

| File | Purpose |
| :--- | :--- |
| `migrations/0001_extensions_and_private_security.sql` | Enables `pgcrypto`, creates the non-exposed `private` schema, and defines shared timestamp, immutability, and `school_id` lock triggers. |
| `migrations/0002_identity_schools_and_rbac.sql` | Creates `schools`, `profiles`, `school_memberships`, `permissions`, hybrid global/school `role_definitions`, `role_permissions`, `membership_roles`, scope-guard triggers, and idempotent baseline seeds (7 roles + 21 permission codes). |
| `migrations/0003_rls_helpers_and_identity_policies.sql` | Defines private `SECURITY DEFINER` RLS helper functions and enables default-deny Row Level Security policies across all Migration 0002 tables. |
| `tests/0001_identity_rls_isolation_test.sql` | Self-rolling-back verification script using synthetic UUIDs to test cross-school isolation, global role protection, and privilege escalation guards. |

## How to Apply in Supabase

1. Open your Supabase project dashboard → **SQL Editor** (or use the Supabase CLI with `supabase db push`).
2. Run migrations strictly in order:
   - `0001_extensions_and_private_security.sql`
   - `0002_identity_schools_and_rbac.sql`
   - `0003_rls_helpers_and_identity_policies.sql`
3. Run `tests/0001_identity_rls_isolation_test.sql` in the SQL Editor and confirm you see **`PASS 1` through `PASS 6`** in the notices/output. Because the test ends with `rollback;`, no synthetic test data stays in your database.

## Next Planned Migrations

- `0004` — Academic Calendar & Curriculum (`school_years`, configurable `academic_periods`, `grade_levels`, `curricula`, `curriculum_versions`, `learning_areas`, `sections`)
- `0005` — People, Assignments & Flexible Enrollments (`teacher_profiles`, login-ready `student_profiles` & `guardian_profiles`, `student_guardians`, `class_offerings`, `teacher_assignments`, `student_section_enrollments`, `student_subject_enrollments`)
- `0006` — Academic RLS Policies (`is_assigned_teacher`, `is_section_adviser`) & Isolation Tests
- `0007–0010` — Template Lab, Policy Registry & Immutable Grading Configs, Hybrid Assessments, Results & Audit Logs (aligned with Phases 3–8)
