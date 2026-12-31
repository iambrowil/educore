# G0 preview privilege and trigger catalog snapshot

**Status:** read-only catalog inspection; no SQL writes, migrations, policy changes, or application changes.
**Project:** `educore-preview` (`jhtltjzucpzkxjzmozmn`)
**Inspection date:** 2026-12-31
**Working documentation branch:** `feature/roster-persistence-foundation`

## Executive findings

The preview's current privilege model is materially broader than the intended EduCore governance model. RLS being enabled on every public table is positive, but it does not neutralize broad table privileges, private-schema callable helpers, or SECURITY DEFINER RPCs with incomplete business authorization.

| Finding | Observed preview state | Disposition |
|---|---|---|
| Public RLS | 52/52 ordinary public tables have RLS enabled; 0/52 have FORCE RLS. | Keep RLS; evaluate FORCE RLS per owner/service execution path and test carefully. |
| Public SECURITY DEFINER | 22 total; 21 executable by authenticated; 0 executable by anon. | Review all 21 as public privileged APIs; revoke or replace legacy routes. |
| Private SECURITY DEFINER | 13 total; all 13 executable by authenticated. | **High priority:** authenticated has USAGE on `private`; schema naming is not a security boundary. |
| Private schema usage | anon=false, authenticated=true, service_role=true. | Restrict schema USAGE to trusted roles where possible; expose narrow public RPCs only. |
| Function defaults | Both `postgres` and `supabase_admin` have broad public-schema defaults for functions, tables, and sequences. | Correct defaults for app-owned objects additively; explicitly grant intended privileges. |
| Table/sequence ACLs | anon/authenticated have broad direct grants, including TRUNCATE, REFERENCES, TRIGGER, MAINTAIN and sequence USAGE/UPDATE. | Revoke excess direct privileges; RLS does not replace object-level least privilege. |
| Trigger inventory | 96 non-internal triggers across 43 public tables, all enabled; 32 trigger functions. | Preserve integrity triggers; map and replace legacy workflow triggers only after dependency proof. |
| SECURITY DEFINER trigger functions | `guard_last_school_admin` and `prepare_report_snapshot` have default PUBLIC EXECUTE ACL; authenticated can reach private schema. | Revoke direct execute; trigger-only functions should not be client-callable. |

## 1. Function security and ACL matrix

### SECURITY DEFINER counts

| Schema | Total | Authenticated EXECUTE | anon EXECUTE |
|---|---:|---:|---:|
| public | 22 | 21 | 0 |
| private | 13 | 13 | 2 |

All inspected SECURITY DEFINER functions have a pinned `proconfig` search_path. This is good hardening, but does not compensate for broad EXECUTE or missing authorization inside the function.

### Authenticated-callable public SECURITY DEFINER functions

The preview catalog returned these 21 functions with authenticated EXECUTE:

| Function | Current pilot disposition |
|---|---|
| `approve_roster_import(uuid)` | Disable/replace before pilot; current approval creates identities and enrollments using broad `academics.manage`. |
| `approve_school_admin_appointment(uuid,text)` | Retire as active workflow; conflicts with Owner-only Admin appointment authority. Preserve appointment history. |
| `assert_teacher_offering_submission(uuid,uuid)` | Retire from pilot computed-grade workflow. |
| `assign_existing_student_to_section(uuid,uuid,uuid)` | Rewrite for licensed-school and explicit placement authority; preserve atomic capacity safeguards. |
| `attach_roster_import_file(...)` | Rewrite with licensed scope and object ownership/path validation. |
| `cancel_roster_import(uuid,text)` | Rewrite with explicit capability and audited state transition. |
| `create_roster_import(...)` | Rewrite with explicit roster capability, license gate and strict payload validation. |
| `create_student_enrollment(...)` | Rewrite with explicit enrollment authority, license gate and audit. |
| `get_roster_import_rows(uuid)` | Retain RPC-only read pattern; rewrite field-level authorization and license gate. |
| `my_roster_sections(uuid)` | Rewrite to return only explicitly delegated roster-edit sections. |
| `publish_grade_submission(uuid)` | Retire legacy route; replace with Owner-granted grade-release capability. |
| `record_student_progression(...)` | Rewrite with explicit progression authority, license and audited decision. |
| `record_student_progression_batch(...)` | SECURITY INVOKER, not SECURITY DEFINER; retain only after invoker grants and atomic batch semantics are tested. |
| `request_school_admin_appointment(...)` | Retire legacy two-person workflow; preserve existing request/event rows. |
| `review_grade_submission(...)` | Retire/replace legacy review; new ECR process has distinct authorization/edit/verification actors. |
| `revise_computed_result(...)` | Authenticated EXECUTE remains in preview despite the WP2 hardening migration being absent from migration history. Keep revoked in target state. |
| `roster_import_matches(uuid)` | Rewrite identity disclosure to explicit capability and license-aware scope. |
| `set_section_roster_editor(uuid,uuid,boolean)` | Rewrite so only Owner-issued delegation can grant/revoke. |
| `submit_grade_batch(...)` | Legacy computed-grade workflow; disable for pilot after caller compatibility is addressed. |
| `submit_roster_import(uuid)` | Rewrite with explicit roster capability and license gate. |
| `transfer_student_section(...)` | Rewrite with reasoned/audited transfer authority and license gate. |
| `update_roster_import_row(...)` | Rewrite with explicit roster/identity capabilities and strict state validation. |

The catalog also contains `rls_auto_enable()`, a SECURITY DEFINER function not executable by anon or authenticated; do not confuse it with an app RPC.

### Private SECURITY DEFINER functions

Authenticated has USAGE on `private`, and EXECUTE on all 13 SECURITY DEFINER functions:

- `can_access_roster_object(text)`
- `can_edit_roster_batch(uuid,uuid)`
- `can_edit_section_roster(uuid,uuid)`
- `guard_last_school_admin()`
- `has_permission(uuid,text)`
- `has_school_membership(uuid)`
- `is_assigned_teacher(uuid,uuid)`
- `is_authorized_guardian(uuid,uuid)`
- `is_section_adviser(uuid,uuid)`
- `is_staff_linked_to_student(uuid,uuid)`
- `is_student_self(uuid,uuid)`
- `is_super_admin()`
- `prepare_report_snapshot()`

The first three and the authorization helpers are callable by authenticated users as direct SQL RPC targets because the schema is usable and EXECUTE is granted. Some return booleans and may be intended as policy helpers, but direct client access can create an authorization oracle and makes future helper semantics part of the exposed API. The two trigger functions should not be directly executable as client functions even though Postgres will reject a normal direct call to a trigger-returning function.

**Target design:** keep authorization helpers in a schema with no client USAGE; grant EXECUTE only to narrowly scoped trusted function owners/roles as required. Expose intentional operations through small public RPCs that validate `auth.uid()`, school license, membership, capability, object ownership, and audit requirements. Do not blindly revoke helper execute without first mapping every policy/function caller.

anon has no USAGE on `private`, so the two helper functions with inherited PUBLIC EXECUTE are not directly resolvable by anon through normal schema access. Their PUBLIC ACLs should still be removed.

## 2. Default ACLs — root cause

The catalog contains broad default ACLs for objects created by **both** `postgres` and `supabase_admin` in `public`:

| Object type | Default recipients | Privileges observed |
|---|---|---|
| Tables (`r`) | anon, authenticated, service_role | DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
| Sequences (`S`) | anon, authenticated, service_role | SELECT, UPDATE, USAGE |
| Functions (`f`) | anon, authenticated, service_role | EXECUTE |

This is the root cause of overly broad default grants for future objects. Some migrations later narrow ACLs, but a future object can inherit broad privileges unless explicitly corrected.

### Existing object ACL observations

Catalog aggregation over public relations/sequences showed anon and authenticated grants on many objects:

| Grantee | SELECT | INSERT | UPDATE | DELETE | TRUNCATE | REFERENCES | TRIGGER | MAINTAIN |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| anon | 47 | 40 | 44 | 42 | 45 | 45 | 45 | 45 |
| authenticated | 54 | 40 | 44 | 42 | 45 | 45 | 45 | 45 |

The relation aggregation includes public tables, partitioned tables, sequences and views/materialized views; the counts are object grants, not a claim that each table has every privilege. Existing ACLs vary: roster migrations narrowed selected tables, while other base tables retain broad grants.

RLS controls row access for applicable DML. It does not make broad TRUNCATE, REFERENCES, TRIGGER, MAINTAIN or sequence privileges appropriate. Remove unnecessary grants and grant only required SELECT/INSERT/UPDATE/DELETE on specific objects after mapping the application and service-role paths.

### Required default-privilege remediation

1. Inspect and explicitly alter defaults for both `postgres` and `supabase_admin` in `public`.
2. New tables: no anon grants; authenticated only the exact DML needed, with RLS and narrow policies.
3. New sequences: no anon/authenticated USAGE or UPDATE by default; grant only where a verified client workflow needs it.
4. New functions: revoke default PUBLIC/anon/authenticated EXECUTE; grant exact RPCs deliberately.
5. Do not change Supabase-managed schemas or blindly change defaults for objects not owned by the app.
6. Verify defaults and actual object ACLs after the additive migration; test migrations creating new tables, sequences and functions.

## 3. RLS and schema usage

- Public ordinary tables: 52; RLS enabled on all 52.
- FORCE ROW LEVEL SECURITY: 0/52.
- Public schema USAGE: anon, authenticated and service_role.
- Private schema USAGE: authenticated and service_role; anon has none.

The absence of FORCE RLS is not automatically a defect: table owners and BYPASSRLS roles behave differently, and SECURITY DEFINER functions often execute as postgres. Decide FORCE RLS table-by-table after confirming owner, service-role, trigger, migration and RPC behavior. Do not turn it on globally as a quick fix.

The more immediate defect is private schema USAGE for authenticated combined with direct EXECUTE on SECURITY DEFINER helper functions.

## 4. Trigger-to-function dependency graph

Current live catalog: **96 non-internal triggers**, attached to **43 public tables**, calling **32 functions**. All 96 are enabled. The earlier count of 129 trigger-event rows in the broader catalog audit counted trigger events/metadata differently; this query specifically counted non-internal trigger objects.

### Trigger function classes

| Class | Trigger functions / attached purpose | Disposition |
|---|---|---|
| Tenant/school identity integrity | `prevent_school_id_change` (28 table triggers) | Preserve. Prevents changing a row's school identity after creation. |
| Membership identity integrity | `prevent_school_membership_identity_change` | Preserve. Membership identity link should remain immutable. |
| Append-only audit/evidence | `prevent_mutation` (audit_logs, grade_submission_events, report_snapshots, result_revisions, roster_import_events, roster_import_files) | Preserve; ensure event tables remain append-only and trigger helper is not client-callable. |
| Admin/role governance | `guard_last_school_admin` (membership_roles, profiles, school_memberships), `prevent_generic_school_admin_assignment`, `protect_global_school_admin_role`, `protect_profile_admin_fields` | Rewrite around exactly one Owner, Owner-only Admin grants, and platform recovery; preserve anti-lockout and protected-role intent. |
| Legacy computed-grade freeze/integrity | `prevent_submitted_configuration_assignment_change`, `prevent_submitted_enrollment_change`, `prevent_submitted_grade_evidence_change`, `prevent_submitted_result_change`, `protect_finalized_result` | Preserve during compatibility/freeze. Replace only after legacy workflow is retired and dependency tests pass. |
| Report integrity | SECURITY DEFINER `prepare_report_snapshot` | Preserve checksum/actor/school consistency validation; add explicit report/release authorization and license gate at the write boundary. |
| Academic/assessment domain integrity | `validate_academic_period_bounds`, `validate_assessment_score_bounds`, `validate_class_offering_year`, `validate_section_enrollment_year` | Preserve and test. |
| Curriculum/configuration/role scope | `enforce_curriculum_version_scope`, `enforce_grading_config_approval_separation`, `enforce_grading_config_policy_scope`, `enforce_grading_config_submission_integrity`, `enforce_learning_area_curriculum_scope`, `enforce_membership_role_scope`, `enforce_published_config_assignment`, `enforce_role_permission_scope`, `enforce_school_announcement_author`, `enforce_template_mapping_reviewer` | Preserve only after verifying approved role/capability semantics; role-scope trigger must reject Admin assignment of protected roles/permissions. |
| Template integrity | `protect_grading_config_version`, `protect_template_version_identity`, `validate_template_finding_sheet` | Preserve as integrity controls; review relevance as Excel mapping is deprioritized, but do not drop until no active paths depend on them. |
| Housekeeping | `set_updated_at` (30 table triggers) | Preserve. |

### SECURITY DEFINER trigger functions

- `guard_last_school_admin()` is SECURITY DEFINER and attached to three governance tables.
- `prepare_report_snapshot()` is SECURITY DEFINER and attached to report_snapshots.
- Both currently have default ACLs that include PUBLIC EXECUTE; authenticated can use the private schema. Revoke direct EXECUTE from client roles and PUBLIC while preserving trigger execution. Confirm trigger behavior in tests after privilege cleanup.

### Trigger dependencies that block immediate retirement

The legacy grade triggers are still attached to `computed_results`, assessment evidence, subject enrollment and configuration assignments. Even if the pilot stops exposing legacy grade RPCs, these triggers may still protect existing records or be invoked by service/migration paths. Freeze client entry points first; retain compatibility triggers until the old tables and application callers are demonstrably retired.

## 5. Required negative tests

1. Authenticated client cannot resolve/call any private helper directly; intended public RPCs still work.
2. anon cannot call any private helper; PUBLIC EXECUTE is absent from trigger-only helpers.
3. Authenticated cannot call legacy `revise_computed_result`, `submit_grade_batch`, `review_grade_submission`, `publish_grade_submission`, or `approve_school_admin_appointment` after the compatibility transition.
4. Explicitly authorized roster RPC works only for an active licensed school and delegated actor; all other actors fail.
5. A school suspension immediately denies RPC and Storage access without deleting data.
6. No client role has TRUNCATE, MAINTAIN, REFERENCES or TRIGGER on application tables unless a specific reviewed requirement exists.
7. Client roles cannot advance audit/event sequences directly.
8. New table/sequence/function created by both app object-owner roles receives least-privilege defaults.
9. Trigger-only audit and integrity triggers still execute when legitimate transactions occur after EXECUTE revocation.
10. Existing membership/Owner anti-lockout, audit immutability, report checksum and legacy grade freeze tests continue to pass.


## 7. Storage policies and application integration

### Preview Storage policy catalog

The preview has four authenticated-only policies on `storage.objects`:

| Policy | Operation | Current check | Required disposition |
|---|---|---|---|
| `educore_rosters_storage_insert` | INSERT | Bucket = `educore-rosters`; `private.can_access_roster_object(name)`; matching batch must be draft and source_kind=pdf. | Rewrite with central license check, uploader/object ownership validation, exact path validation and explicit roster delegation. |
| `educore_rosters_storage_select` | SELECT | Bucket = `educore-rosters`; `private.can_access_roster_object(name)`. | Rewrite with license check and explicit section/batch access; consider whether a current adviser editor grant should confer access to historical PDFs after the roster is approved. |
| `educore_templates_storage_insert` | INSERT | Bucket = `educore-templates`; first path segment parses as school UUID; `templates.manage`. | Add license and Owner-approved template-management scope; validate expected path structure and uploader. |
| `educore_templates_storage_select` | SELECT | Bucket/path school match plus `templates.manage`, `grading.approve`, or `policies.read`. | Add license; confirm least-privilege read roles and school scoping. |

### Helper implementation findings

- `private.can_access_roster_object(text)` is SECURITY DEFINER. It parses school ID from path segment 1, batch ID from segment 2, matches a roster batch, then calls `private.can_edit_section_roster` for the batch section.
- It does not check central school license state, and it does not check batch status for SELECT. The INSERT policy adds a separate draft/PDF check. Decide whether historic approved/cancelled source PDFs remain readable by a currently delegated editor, and express that decision explicitly.
- `private.storage_path_school_id(text)` only parses a UUID from the first path segment. It is not authorization; the policy's `has_permission` is the authorization check.
- `private.has_permission` and `private.has_school_membership` both OR in `private.is_super_admin()`. This is incompatible with the approved model where platform support has no standing school-scoped access and must use a case-bound support grant.
- The roster object helper is directly callable by authenticated because of private schema USAGE and its EXECUTE grant. It should not remain a client-facing boolean oracle after schema hardening.

### Bucket metadata and app integration

Previously inspected bucket metadata:
- `educore-rosters`: private, 10 MiB file limit, PDF-only.
- `educore-templates`: private, 10 MiB file limit, XLSX-only.

The roster persistence branch contains the database RPC/storage design, but the current Admin roster pilot PR is explicitly in-memory and does not yet call these RPCs or persist roster files. The existing ECR template helper in `src/features/school/ecrTemplateStorage.ts` uses browser `localStorage` for template assignment metadata and data URLs; it is not a Supabase Storage integration. Therefore, the SQL policies cannot be considered end-to-end tested against a live app upload/download flow yet.

**Integration gate:** before enabling roster persistence, implement and test the client upload path, then call the attachment RPC only after successful upload; handle failed RPC cleanup safely; generate signed download URLs server-side or through an authorized Storage client request; and test the same user flows against license suspension and revoked section delegation. Never put service-role keys in the browser.

### Additional negative tests

11. Roster PDF upload and download fail immediately when the school is suspended, even if the user retains an old section-editor row.
12. A path with a mismatched school ID, batch ID, bucket, or source kind is denied.
13. A caller cannot attach another user's object by submitting a guessed path or client-provided checksum.
14. A former adviser loses access when delegation is revoked, including previously approved batches, unless an explicit archival-read permission exists.
15. Template upload/download is blocked for suspended schools and for actors without the specific template permission.
16. The browser app cannot invoke service-role credentials; all signed URL and storage access follows authenticated user policies.

## 8. G0 conclusions and next gate

The catalog confirms that the preview is not yet a secure pilot baseline. The most urgent issues are:
1. authenticated access to `private` schema and direct EXECUTE on private SECURITY DEFINER helpers;
2. broad default ACLs for both postgres and supabase_admin;
3. broad existing table/sequence grants;
4. legacy public privileged RPCs still executable by authenticated;
5. old Admin appointment authority and roster approval authority remain reachable;
6. no central license gate is evident in the inspected roster/storage paths.

**Do not apply an emergency blanket revoke.** First map application calls, RLS policy references, function-to-function dependencies, service role requirements, and object owners. Then draft one additive, dependency-ordered privilege migration plus negative tests on a disposable combined replay. Preserve already-applied migration history and existing appointment/audit data.

This document is a review artifact only. It does not authorize or perform SQL, migration, merge, or deployment changes.
