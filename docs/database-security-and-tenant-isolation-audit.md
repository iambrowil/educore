# Database security and tenant isolation audit

Date: 2026-12-29 (Asia/Manila). Branch `feat/wp2-school-admin-lifecycle` (migrations 0001-0033 + new 0043). ECR tables reviewed on PR #19 (`feat/pdf-ecr-grade-consolidation-current`, 0001-0041), read-only.

**Environment:** every result below is from a local PostgreSQL 16 with an emulated Supabase `auth`/`storage` layer and default grants. **Nothing was run on `educore-preview` or any hosted project** (no access from this session). Builds on `security-definer-rpc-audit.md`.

## Summary

Cross-school isolation held in the tests run. The weaknesses are **inside** a school (what a school administrator can do) and in the unmerged ECR workflow.

| ID | Sev | Status | Finding |
|---|---|---|---|
| F1 | P1 | Confirmed, fixed (0043) | A school admin could see the platform owner's membership and suspend it, removing super-admin powers. |
| F2 | P1 | Confirmed, fixed (0043) | A school admin could give themself `principal` and gain `results.finalize`, `results.revise`. |
| F3 | P2 | Confirmed, fixed (0043) | A school admin could reactivate their own inactive school. |
| F4 | P2 | Confirmed, fixed (0043) | Membership and role changes wrote no audit entry. |
| F5 | P1 | Confirmed by code (PR #19), open | No independent verification: the assigned teacher can verify their own ECR submission. |
| F6 | P1 | Confirmed by code (PR #19), open | External AI: the whole ECR PDF can be sent to Google Gemini under one server-wide flag (`ECR_GEMINI_EXTRACTION_ENABLED`, default false). No per-school opt-in, approver, terms version or revocation. **Keep it off.** |
| F7 | P2 | Confirmed by code (PR #19), open | Every section adviser can open original subject ECR PDFs. `product-scope-pdf-records.md` allows this; a later brief says only when specifically permitted. Owner decision. No download audit entry was found. |
| F8 | P2 | Confirmed by code (PR #19), open | No release/publish step for ECR grades; `revise_ecr_subject_grade_record` changes a verified value and re-marks it verified by the reviser, with no reapproval. Revision history is kept. |
| F9 | P3 | Local only, verify hosted | `anon` keeps table privileges on the `ecr_*` tables under default grants (RLS still returns no rows). PR #19 tests 0027 and 0036 fail for this reason. Fix: explicit `revoke`. |

## Table / RLS inventory

Cells show the permissions or helper checks named in permissive policies (`row rule` = another condition; `none` = no client policy). Restrictive policies added by 0043 are not listed.

| Table | School scope | RLS enabled | SELECT | INSERT | UPDATE | DELETE | Findings |
|---|---|---|---|---|---|---|---|
| academic_periods | school_id | yes | academics.manage, academics.read, results.finalize | academics.manage | academics.manage | academics.manage |  |
| assessment_items | school_id | yes | assessments.read_school, is_assigned_teacher | assessments.manage_assigned, is_assigned_teacher | assessments.manage_assigned, is_assigned_teacher | none |  |
| assessment_scores | school_id | yes | is_assigned_teacher, results.read_school | assessments.manage_assigned, is_assigned_teacher | assessments.manage_assigned, is_assigned_teacher | none |  |
| audit_logs | school_id | yes | audit.read, is_super_admin | none | none | none | Append-only; no client writes. |
| class_offerings | school_id | yes | academics.manage, is_assigned_teacher, is_authorized_guardian, is_section_adviser, is_student_self, results.read_school, results.finalize | academics.manage | academics.manage | academics.manage |  |
| computed_results | school_id | yes | is_assigned_teacher, is_section_adviser, results.read_advisory, results.read_school, results.finalize | assessments.manage_assigned, is_assigned_teacher | assessments.manage_assigned, is_assigned_teacher, results.finalize, results.revise | none | Legacy grade computation; see RPC audit. |
| configuration_assignments | school_id | yes | academics.manage, grading.approve, is_assigned_teacher | academics.manage, grading.approve | none | none |  |
| curricula | school_id | yes | academics.read | academics.manage, is_super_admin | academics.manage, is_super_admin | none |  |
| curriculum_versions | school_id | yes | academics.read | academics.manage, is_super_admin | academics.manage, is_super_admin | none |  |
| excel_template_findings | school_id | yes | grading.approve, policies.read, templates.manage | templates.manage | none | none |  |
| excel_template_sheets | school_id | yes | grading.approve, policies.read, templates.manage | templates.manage | none | none |  |
| excel_template_versions | school_id | yes | grading.approve, policies.read, templates.manage | templates.manage | templates.manage | none |  |
| excel_templates | school_id | yes | grading.approve, policies.read, templates.manage | templates.manage | templates.manage | none |  |
| grade_levels | school_id | yes | academics.manage, academics.read | academics.manage | academics.manage | academics.manage |  |
| grade_submission_batches | school_id | yes | is_assigned_teacher, results.finalize, results.read_school | none | none | none |  |
| grade_submission_events | school_id | yes | is_assigned_teacher, results.finalize, results.read_school | none | none | none |  |
| grading_config_approvals | school_id | yes | audit.read, grading.approve, grading.draft | grading.approve | none | none |  |
| grading_configuration_versions | school_id | yes | grading.approve, grading.draft, grading.read_assigned, policies.read | grading.draft | grading.approve, grading.draft | none |  |
| grading_configurations | school_id | yes | grading.approve, grading.draft, grading.read_assigned, policies.read | grading.draft | grading.approve, grading.draft | none |  |
| grading_policies | school_id | yes | has_school_membership | is_super_admin, policies.manage | is_super_admin, policies.manage | none |  |
| guardian_profiles | school_id | yes | academics.manage, results.read_school | academics.manage | academics.manage | academics.manage |  |
| learning_areas | school_id | yes | academics.manage, academics.read, results.finalize | academics.manage | academics.manage | academics.manage |  |
| membership_roles | school_id | yes | audit.read, memberships.manage | is_super_admin, memberships.manage | is_super_admin, memberships.manage | none | F1, F2, F4. Fixed in 0043. |
| permissions | global/identity | yes | is_super_admin, row rule | is_super_admin | is_super_admin | is_super_admin |  |
| profiles | global/identity | yes | audit.read, is_super_admin, memberships.manage | is_super_admin | is_super_admin | none | Platform owner hidden in 0043. |
| report_snapshots | school_id | yes | is_assigned_teacher, is_authorized_guardian, is_student_self, results.read_school, results.finalize | is_assigned_teacher, results.read_school | none | none |  |
| result_revisions | school_id | yes | audit.read, results.read_school, results.revise | none | none | none |  |
| role_definitions | school_id | yes | has_school_membership | is_super_admin, roles.manage | is_super_admin, roles.manage | none |  |
| role_permissions | global/identity | yes | has_school_membership | is_super_admin, roles.manage | none | is_super_admin, roles.manage |  |
| school_admin_appointment_events | school_id | yes | audit.read | none | none | none |  |
| school_admin_appointments | school_id | yes | memberships.admin_appoint | none | none | none |  |
| school_announcements | school_id | yes | has_school_membership | academics.manage, school.manage | none | none |  |
| school_chat_messages | school_id | yes | has_school_membership | has_school_membership | none | none |  |
| school_memberships | school_id | yes | audit.read, memberships.manage | memberships.manage | memberships.manage | none | F1, F4. Fixed in 0043. |
| school_report_formats | school_id | yes | school.manage, has_school_membership | school.manage | school.manage | school.manage |  |
| school_years | school_id | yes | academics.manage, academics.read | academics.manage | academics.manage | academics.manage |  |
| schools | global/identity | yes | has_school_membership | is_super_admin | school.manage | none | F3. Fixed in 0043. |
| sections | school_id | yes | academics.manage, is_assigned_teacher, is_section_adviser, results.read_school, results.finalize | academics.manage | academics.manage | academics.manage |  |
| student_guardians | school_id | yes | academics.manage, is_authorized_guardian, is_student_self, results.read_school | academics.manage | academics.manage | academics.manage |  |
| student_identifiers | school_id | yes | is_authorized_guardian, is_student_self, students.read_lrn | students.manage_lrn | students.manage_lrn | none | LRN needs students.read_lrn; unique per school. Cross-school denied. |
| student_profiles | school_id | yes | academics.manage, is_authorized_guardian, is_staff_linked_to_student, is_student_self, results.read_school, results.finalize | academics.manage | academics.manage | academics.manage | Cross-school denied (tested). Unique student number per school. |
| student_progression_decisions | school_id | yes | academics.manage, academics.read | none | none | none |  |
| student_section_enrollments | school_id | yes | academics.manage, is_authorized_guardian, is_section_adviser, is_student_self, results.read_school | academics.manage | academics.manage | academics.manage | Cross-school denied; one active placement per year; audited (0033). |
| student_subject_enrollments | school_id | yes | academics.manage, is_assigned_teacher, is_authorized_guardian, is_student_self, results.read_school | academics.manage | academics.manage | academics.manage |  |
| teacher_assignments | school_id | yes | academics.manage, is_assigned_teacher, results.read_school | academics.manage | academics.manage | academics.manage |  |
| teacher_profiles | school_id | yes | academics.manage, results.read_school | academics.manage | academics.manage | academics.manage |  |
| template_interpretation_mappings | school_id | yes | templates.manage, grading.approve, policies.read | templates.manage | templates.manage | templates.manage |  |

### ECR tables (PR #19, not merged)

| Table | School scope | RLS enabled | SELECT | INSERT | UPDATE | DELETE | Findings |
|---|---|---|---|---|---|---|---|
| ecr_extracted_rows | school_id | yes | is_ecr_subject_editor, results.finalize, results.read_school, results.revise | none | none | none | PR #19. Holds name, number, LRN, raw payload. F6. |
| ecr_extraction_row_revisions | school_id | yes | is_assigned_teacher, results.finalize, results.read_school | none | none | none |  |
| ecr_grade_correction_requests | school_id | yes | is_assigned_teacher, results.finalize, results.read_school | none | none | none |  |
| ecr_grade_record_revisions | school_id | yes | is_assigned_teacher, results.finalize, results.read_school | none | none | none |  |
| ecr_subject_grade_records | school_id | yes | is_assigned_teacher, is_section_adviser, results.finalize, results.read_advisory, results.read_school | none | none | none |  |
| ecr_submissions | school_id | yes | is_ecr_subject_editor, results.finalize, results.read_school, results.revise | none | none | none | PR #19. F5, F7. |

Writes to ECR tables go only through SECURITY DEFINER RPCs or the server's service role.

## Tenant isolation

Test 0037 acts as a School B member holding principal, teacher, adviser and every non-protected permission, against School A rows in 25 tables: select returned nothing; update and delete affected nothing or were denied; inserts were rejected. Some inserts were rejected by a parent-visibility trigger before RLS was reached. Tables without a School A fixture row (assessments, templates, guardians, approvals, progression, teacher assignments and a few others) are covered by policy reading only.

Only view: `student_profiles_with_lrn`, `security_invoker=true`. Some foreign keys omit `school_id` (`membership_roles`/role, `curriculum_versions`, `learning_areas`, `grading_configurations`/policy, `report_snapshots`); the ones checked have guard triggers. `grading_policies` and `school_report_formats` have update policies but no school-lock trigger (theoretical; RLS still requires permission in the target school).

## Roles and escalation

- Held: protected permissions cannot be added to custom roles; `school_admin` cannot be assigned outside the two-person flow; a deactivated profile cannot reactivate itself; permissions are evaluated on each query (no database-side cache).
- **0043 residual risk:** an administrator can still give `principal` to *another* account, including one they control. Closing that needs a two-person rule for every protected role. **Decision for Wil.**
- `grading.approve` is not protected, so an admin can grant it to themself through a custom role. Decide whether it should be.
- `has_permission` ignores `schools.status`: members of an inactive school keep database access (the Express API does block it). Deferred: needs a decision on what inactive means.
- Adding an existing profile id to your school exposes that profile's name and email to you (requires knowing the UUID).

## Student identity

Student number and LRN are unique per school; one active section placement per school year. Cross-school profile changes were denied. No automatic merge or name-based identity was found in the database. PR #19 extraction proposes name matches but requires a human review of each row before verification. Not tested: transfers/year transitions beyond the RPC audit, and the roster-import branch (separate, newer commits there are unreviewed; its test numbers 0024/0025 collide with WP1/WP2).

## ECR lifecycle and storage (PR #19)

- `ecr-documents`: private, 20 MB, PDF only, no client storage policy; uploads via server after a database authorization RPC; `%PDF-` signature check; server-generated path; `upsert: false`; signed URL 60 s.
- `educore-templates`: private; path's first segment is the school id; readable with templates/approval/policy permissions; no client update or delete.
- Verification requires every row reviewed. Replacing existing verified grades is administrator-only. Partial-replacement behaviour was not executed; it belongs to the workflow audit.
- `extracted_lrn` is readable by subject editors without `students.read_lrn` (their own uploaded document contains it). A custom role with `results.read_school` would also read it.
- No grade calculation was added by this audit.

## Audit integrity

`audit_logs` has no client insert/update/delete and an immutability trigger. Now covered: enrollment placement (0033), memberships, role assignments, school status/dual-approval (0043). Not covered: student profile and LRN edits, permission changes on custom roles, document access. The database owner/service role can still disable triggers; that is inherent.

## AI and privacy

On this branch `@google/genai` is a dependency but no code calls it. PR #19: see F6.

## Frontend versus database

The database is the boundary and route guards only hide screens. Known mismatch: school status (above). A route-by-route comparison was **not** done; it is part of the workflow audit. The API skips authentication for template inspection and report building when `NODE_ENV` is not `production`.

## Changes and tests

`0043_hide_platform_owner_and_audit_role_changes.sql`, `0037_tenant_isolation_and_access_change_test.sql` (numbers chosen to avoid PR #19 and roster branch numbers). Rollback: drop the three restrictive policies and the `*_0043` triggers.

Side effect: a school with memberships changes now accumulates audit rows, and `audit_logs.school_id` is `ON DELETE RESTRICT`, so such a school cannot be hard-deleted.

| Run (local) | Result |
|---|---|
| 34 migrations on a fresh database | applied |
| SQL tests 0005-0027 and 0037 | 24 pass |
| SQL tests 0001-0004 on the full schema | 4 fail (old fixtures assign `school_admin` directly, blocked by 0031; not caused by 0043) |
| 0037 without 0043 | fails (the test detects F1) |
| PR #19 schema, 36 tests | 34 pass, 0027 and 0036 fail (F9) |

Not tested: attendance (no tables exist); private document download through real Storage.

## Roadmap

- **P0:** none found.
- **P1:** apply and test 0030-0033 and 0043 on `educore-preview`; before PR #19 merges: independent verification (F5), per-school AI opt-in or remove the provider path (F6).
- **P2:** release/reapproval step (F8); adviser PDF permission and download audit (F7); two-person rule for protected roles (decision); audit student/LRN and custom-role permission changes.
- **P3:** revoke `anon` on ECR tables (F9); school-status semantics; school-lock triggers; repair tests 0001-0004.
