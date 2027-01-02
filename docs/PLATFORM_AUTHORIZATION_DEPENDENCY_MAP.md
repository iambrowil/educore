# Platform Authorization Dependency Map

**Status:** Read-only audit checkpoint; no remediation applied.  
**Target:** Supabase project `educore-preview` (`jhtltjzucpzkxjzmozmn`)  
**Branch:** `feature/accessible-school-workspace-design`  
**Audit date:** 2027-01-03  
**Purpose:** Map direct and transitive dependencies of the central authorization helpers before changing their semantics.

## 1. Executive finding

The three central helpers are shared authorization infrastructure, not isolated convenience functions:

- `private.is_super_admin()` supplies a platform-wide bypass to school-level checks and appears directly in policies and other helpers.
- `private.has_permission(school_id, permission_code)` is used throughout school RLS, SECURITY DEFINER RPCs, trigger guards, and the existing template-storage policies.
- `private.has_school_membership(school_id)` controls school membership visibility and is used by school-scoped policies.

A change to any helper can affect ordinary school users, platform operators, student/guardian reads, legacy grade paths, roster workflows, and storage access. Do not replace or narrow these functions in place until every caller has an explicit target authorization model and positive/negative regression coverage.

## 2. Fresh catalog counts

The fresh query returned 121 public/storage policies: 117 on 52 public tables and 4 on `storage.objects`.

| Direct policy text match | Policy count |
|---|---:|
| `has_permission(` | 102 |
| `has_school_membership(` | 8 |
| `is_super_admin(` | 18 |
| Distinct policies matching at least one of the three | 114 |
| Total public/storage policies | 121 |

The counts overlap: a policy can call more than one helper. The 114 figure is the union of direct textual matches, not the full transitive authorization surface. Other policies call helpers such as `is_assigned_teacher`, `is_section_adviser`, and `can_edit_section_roster`, which themselves reach the central helpers. The prior broad inventory identified 120/121 policies as direct or transitive dependents; preserve that as the wider historical dependency estimate, not as the direct-match count from this query.

All six central/secondary helper functions inspected below are SECURITY DEFINER, owned by postgres, configured with fixed search paths, and executable by authenticated; none is executable by anon:

| Helper | SECURITY DEFINER | Search path | Authenticated EXECUTE | Anon EXECUTE |
|---|---:|---|---:|---:|
| `private.is_super_admin()` | yes | `public, pg_temp` | yes | no |
| `private.has_permission(uuid,text)` | yes | `public, pg_temp` | yes | no |
| `private.has_school_membership(uuid)` | yes | `public, pg_temp` | yes | no |
| `private.is_assigned_teacher(uuid,uuid)` | yes | `public, pg_temp` | yes | no |
| `private.is_section_adviser(uuid,uuid)` | yes | `public, pg_temp` | yes | no |
| `private.is_staff_linked_to_student(uuid,uuid)` | yes | `public, pg_temp` | yes | no |

Fixed search_path is a useful hardening property, but does not correct semantic overreach or broad EXECUTE grants. Review function body, caller context, and authorization meaning separately.

## 3. Direct function callers

### 3.1 Callers of `private.has_permission()`

The live function-definition scan found these direct callers:

**Private helpers and trigger functions**
- `private.can_edit_section_roster(uuid,uuid)`
- `private.enforce_grading_config_approval_separation()`
- `private.enforce_grading_config_submission_integrity()`
- `private.prevent_submitted_result_change()`
- `private.protect_finalized_result()`

**Public SECURITY DEFINER or invoker RPCs**
- `approve_roster_import(uuid)`
- `approve_school_admin_appointment(uuid,text)`
- `assert_teacher_offering_submission(uuid,uuid)`
- `assign_existing_student_to_section(uuid,uuid,uuid)`
- `cancel_roster_import(uuid,text)`
- `create_student_enrollment(uuid,text,text,text,text,text,text,uuid)`
- `get_roster_import_rows(uuid)`
- `publish_grade_submission(uuid)`
- `record_student_progression(uuid,uuid,uuid,uuid,text,uuid,text)`
- `record_student_progression_batch(uuid,uuid,jsonb)`
- `request_school_admin_appointment(uuid,uuid,text)`
- `review_grade_submission(uuid,text,text)`
- `revise_computed_result(uuid,text,numeric,numeric,text,jsonb,jsonb,text,text)`
- `roster_import_matches(uuid)`
- `set_section_roster_editor(uuid,uuid,boolean)`
- `submit_grade_batch(uuid,uuid,jsonb)`
- `transfer_student_section(uuid,uuid,uuid)`
- `update_roster_import_row(uuid,integer,text,text,text,text,boolean,text,text,uuid,text)`

These include active roster operations, academic enrollment/progression operations, the legacy two-person Admin appointment path, and legacy grade submission/review/publication functions. The legacy grade RPCs remain a separate retirement blocker; their presence in this dependency map is not an endorsement or a reason to preserve their authorization behavior.

### 3.2 Direct callers of `private.is_super_admin()`

The live function-definition scan found:
- `private.is_assigned_teacher(uuid,uuid)`
- `private.is_section_adviser(uuid,uuid)`
- `private.protect_profile_admin_fields()`

In addition, `private.has_permission()` and `private.has_school_membership()` each call `private.is_super_admin()` directly. The direct policy inventory also includes 18 policies with explicit `is_super_admin()` text.

### 3.3 Direct callers of `private.has_school_membership()`

No additional public/private function body was found to call it directly in the current scan. Its direct policy use remains material (8 policies), and it has an internal dependency on `is_super_admin()`.


### 3.4 Caller execution attributes

A second catalog query captured ownership, SECURITY DEFINER status, fixed search_path, and API-role EXECUTE privileges for all 26 direct caller functions listed above.

- All 26 are owned by `postgres`.
- All 26 have an explicit fixed search_path.
- 20 are SECURITY DEFINER; 6 are invoker-security trigger/RPC functions.
- All 26 have authenticated EXECUTE according to the catalog privilege check.
- The five private trigger functions that are invoker-security (`enforce_grading_config_approval_separation`, `enforce_grading_config_submission_integrity`, `prevent_submitted_result_change`, `protect_finalized_result`, and `protect_profile_admin_fields`) also report anon EXECUTE. They are trigger-returning functions and cannot be called as ordinary scalar RPCs, but their unnecessary default API-role EXECUTE grants should still be included in the function-ACL review.
- The remaining 21 direct callers report no anon EXECUTE.

The SECURITY DEFINER status does not by itself establish safe authorization. Each routine must be reviewed for its own actor checks, school/record scope, caller role, trusted write path, and whether it should remain callable by authenticated at all. In particular, the legacy grade RPCs and two-person Admin appointment RPCs are already marked for retirement/replacement under the approved governance plan.


## 4. Policy dependency surface

### 4.1 Direct `has_permission()` policies

There are 102 direct policy expressions containing `has_permission(`: 100 public-table policies and 2 storage policies.

The public policy families include:
- Academic periods, class offerings, grade levels, learning areas, school years, sections, and school metadata.
- Assessment items/scores, computed results, report snapshots, result revisions, and legacy grade-submission records.
- Student profiles, identifiers, guardians, section/subject enrollments, progression decisions, and teacher profiles/assignments.
- Role definitions, role permissions, membership roles, school memberships, appointment history, and audit logs.
- Grading configuration, grading approvals, legacy Excel-template records, and report-format configuration.
- Roster import event visibility and school announcements/chat/report formats.

The two direct storage policies are the `educore-templates` INSERT and SELECT policies. They use `private.has_permission()` for `templates.manage`, `grading.approve`, and `policies.read` checks.

### 4.2 Direct `has_school_membership()` policies

Eight direct policy expressions include this helper. They cover:
- `grading_policies`
- `role_definitions`
- `role_permissions`
- `school_announcements`
- `school_chat_messages`
- `school_report_formats`
- `schools`

The helper currently treats platform super-admin identity as sufficient for the membership check, so these policies inherit the school-level bypass.

### 4.3 Direct `is_super_admin()` policies

Eighteen policy expressions directly include this helper. They affect:
- `audit_logs`
- `curricula`
- `curriculum_versions`
- `grading_policies`
- `membership_roles`
- `permissions`
- `profiles`
- `role_definitions`
- `role_permissions`
- `schools`

These include both read and write operations. The direct helper list is not the full effect: many other policies call `has_permission`, `has_school_membership`, or secondary predicates that call `is_super_admin`.

## 5. Transitive helper paths

The following paths were confirmed in live function and policy definitions:

| Entry point | Dependency chain | Affected surface |
|---|---|---|
| School permission policy or RPC | `has_permission()` → `is_super_admin()` | Broad school-level policy and RPC authorization |
| Membership visibility policy | `has_school_membership()` → `is_super_admin()` | School, role, announcement, chat, report-format and grading-policy visibility |
| Assigned-teacher policy | `is_assigned_teacher()` → `is_super_admin()` | Assessment items/scores, class offerings, computed results, configuration assignments, legacy batch/events, report snapshots, sections, subject enrollments, teacher assignments |
| Adviser policy | `is_section_adviser()` → `is_super_admin()` | Class-offering and section/advisory visibility |
| Staff-linked student policy | `is_staff_linked_to_student()` → (`is_assigned_teacher()` or `is_section_adviser()`) → `is_super_admin()` | Student-profile visibility for assigned teachers and advisers |
| Roster object storage policy | `can_access_roster_object(name)` → `can_edit_section_roster(school_id,section_id)` → `has_permission(school_id,'academics.manage')` | `educore-rosters` object SELECT/INSERT |
| Roster table policies | `can_edit_section_roster()` → `has_permission()` | Roster batch/editor row visibility and edit authority |
| Profile protection trigger | `protect_profile_admin_fields()` → `is_super_admin()` | Profile administrative-field update guard |
| Grading/result integrity triggers | Trigger function → `has_permission()` → `is_super_admin()` | Legacy result protection and grading-configuration approval/submission rules |

### 5.1 Assignment semantics remain a separate critical issue

The existing `is_assigned_teacher()` helper is not a pure read predicate: its result is used by both read and write policies. It currently accepts any active, in-date assignment row without filtering `assignment_role`, and also has a platform super-admin bypass. The approved ECR rule is:
- primary teacher: may file for the assigned offering;
- co-teacher: may file for the assigned offering;
- active, in-date substitute: may file for the assigned offering;
- observer: must not receive ECR write authority.

Do not simply remove the super-admin branch and keep one broad `is_assigned_teacher()` helper. Split read visibility from filing/edit authority, explicitly enforce assignment role and effective dates, and test all assignment types. The same helper currently affects legacy assessment/result policies, so regression coverage must include those existing surfaces as well as the new ECR design.

## 6. Trigger dependency details

Five live triggers invoke functions that directly call one of the central helpers:

| Table | Trigger | Trigger function | Central dependency |
|---|---|---|---|
| `computed_results` | `trg_computed_results_protect` | `private.protect_finalized_result()` | `has_permission()` |
| `computed_results` | `trg_lock_submitted_computed_results` | `private.prevent_submitted_result_change()` | `has_permission()` |
| `grading_config_approvals` | `trg_grading_config_approval_separation` | `private.enforce_grading_config_approval_separation()` | `has_permission()` |
| `grading_configuration_versions` | `trg_grading_config_versions_submission_integrity` | `private.enforce_grading_config_submission_integrity()` | `has_permission()` |
| `profiles` | `trg_profiles_protect_admin_fields` | `private.protect_profile_admin_fields()` | `is_super_admin()` |

Changing the helpers can change trigger acceptance/rejection even where no RLS policy is involved. Trigger tests must assert both allowed transitions and rejected transitions, plus unchanged row state on denial.

## 7. Storage dependency details

There are four live `storage.objects` policies:
- `educore-rosters_storage_insert`
- `educore-rosters_storage_select`
- `educore-templates_storage_insert`
- `educore-templates_storage_select`

The template policies directly call `has_permission()`. The roster policies reach it through `can_access_roster_object()` and `can_edit_section_roster()`. There are no current ECR source-file storage policies or ECR-specific bucket; do not reuse either existing bucket as the ECR source bucket.

Storage policy changes must be tested through the Storage API as well as SQL predicate inspection. Preserve private bucket behavior, school/path binding, and the draft-batch restriction on roster PDF insertion.

## 8. Function and policy review caveats

This scan inspected live `pg_get_functiondef()` output and `pg_policies` expressions, and matched explicit helper calls in stored definitions. It is a strong static dependency map, not a proof of every possible runtime call:
- Dynamic SQL can construct helper calls without a simple textual match.
- Functions can call wrappers that call wrappers; transitive chains require recursive review, not only one-hop text search.
- Application code may call a public RPC without appearing in database function definitions or RLS policy expressions.
- Views, materialized views, scheduled jobs, edge functions, and external service-role paths require separate inventory.
- Supabase-managed Storage behavior also depends on API-level semantics and grants beyond the four app policies.

Before changing central helper behavior, re-run the dependency scan on the exact migration target and supplement it with source-code RPC call-site search, recursive function-call analysis, and integration tests.

## 9. Recommended remediation order

1. **Separate platform identity from school membership.** Create an independent platform-operator authority source; do not auto-convert existing super-admin assignments to Owner or support operator records.
2. **Remove blanket school bypasses.** School-level `has_permission` and `has_school_membership` must require actual school-scoped membership and role. Platform capabilities must be explicit and platform-scoped.
3. **Create case-bound support authorization.** Support access must be explicit, purpose-limited, time-limited, school/resource/action-scoped, attributable, and audited.
4. **Split helper responsibilities.** Separate school permission, membership, teacher read visibility, teacher write/file authority, adviser access, and support access. Avoid reusing one broad predicate for read and write.
5. **Repair role grant authority.** Ensure `has_permission` only resolves permissions that were granted through a valid authority/scope path; custom roles cannot smuggle Owner-only or platform-only capabilities.
6. **Repair membership and role lifecycle.** Replace broad direct table writes with narrow Owner-controlled and explicitly delegated RPCs; preserve the role-only Teacher revocation rule.
7. **Reconcile legacy grading and configuration behavior.** Do not restore legacy grading RPCs; retain the approved retirement stages and test any remaining historical trigger paths.
8. **Harden ACLs independently.** Revoke unnecessary app-role TRUNCATE/TRIGGER/REFERENCES/MAINTAIN and broad direct DML grants only after a table-by-table compatibility review. Test audit writer and trusted trigger paths.
9. **Re-run complete catalog and integration suite.** Compare expected function/policy/trigger/grant inventory after each migration on disposable CI/local DB first.

## 10. Release gates added by this map

- Every direct caller listed in Sections 3 and 6 has an assigned target authority model.
- Every direct and transitive policy path in Sections 4–5 has positive and negative tests.
- Teacher assignment roles are separated into read and write/file predicates; observer is excluded from write authority.
- Storage object paths and bucket restrictions are tested through the Storage API.
- Platform operator with no school membership has no default school data access.
- Support case grants are scoped and expire/revoke correctly.
- Existing legacy data and history remain intact; legacy grade RPCs remain retired in the approved sequence.
- All helper/function changes are rehearsed on a disposable DB built from reconciled migration lineage.

**Boundary:** This report records read-only evidence and recommended repair sequencing. It does not authorize migrations, RPC revocations, data changes, privilege changes, deployments, PRs, or merges.
