# Governance and roster migration dependency map

**Status:** read-only source inventory and proposed sequencing. This document does not authorize or contain executable SQL.
**Reviewed:** 2026-12-31
**Repository:** `iambrowil/educore`
**Working branch:** `feature/roster-persistence-foundation`

## 1. Non-negotiable deployment facts

- The preview migration history supplied by the user contains applied entries for `0030_protected_role_and_permission_boundaries`, `0031_school_admin_appointment_lifecycle`, `0032_restrict_rls_event_trigger_execution`, `0042_roster_import_drafts_and_approval`, and `roster_row_identity_redaction`.
- The preview also has schema objects confirmed by the earlier read-only inspection: roster import tables/RPCs, `school_admin_appointments`, `audit_logs`, and grade submission objects.
- Migration history does not prove that no additional SQL was run manually. Before any preview write, compare catalog state as well as migration history.
- Never edit, rename, or replay an applied migration. Future changes must be additive and must preserve existing records.
- The branch migrations listed below are source candidates, not a safe combined migration chain. Several branches fork from different histories and reuse version numbers.
- No hosted SQL, migration, merge, or deployment is performed by this map.

## 2. Canonical dependency spine

| Layer | Existing source | Reuse decision | Dependency / constraint |
|---|---|---|---|
| Tenant and identity | Base 0002: `schools`, `profiles`, `school_memberships`, `permissions`, `role_definitions`, `role_permissions`, `membership_roles` | Retain tables and tenant keys; harden policies and write paths additively | Most governance objects reference `schools`, `profiles`, and memberships. Do not replace the tenant identity model in the first governance migration. |
| RLS helpers | Base 0003: `private.is_super_admin()`, `private.has_school_membership(uuid)`, `private.has_permission(uuid,text)` | Replace authorization semantics, not table identity | Current membership/permission helpers include platform-super-admin bypass. New school RPCs must not inherit this bypass. Audit all callers before changing helper definitions. |
| Academic structure | Base 0004–0006: school years, periods, grade levels, sections, teacher profiles, offerings, assignments, student profiles/enrollments | Retain; harden role/assignment boundaries | Roster and ECR depend on these identifiers. `teacher_assignments`, `class_offerings`, `sections`, and `student_section_enrollments` are critical foreign-key targets. |
| Audit | Existing `audit_logs` and event-writing patterns | Retain existing history; add governance-specific events/append-only rules | Do not assume all old RPCs emit sufficient events. Actor, school, target, reason, and before/after data must be explicit. |
| ECR source/evidence | ECR 0032: `ecr_submissions`, `ecr_extracted_rows`, `ecr_subject_grade_records`, `ecr_grade_correction_requests`, `ecr_grade_record_revisions` | Retain evidence/revision concepts; replace unsafe write/verify RPCs | Depends on academic assignments, student/enrollment identities, audit, and new correction authorization. |
| Roster intake | Roster 0042: `section_roster_editors`, `roster_import_batches`, `roster_import_rows`, `roster_import_files`, `roster_import_events`, bucket `educore-rosters`; roster 0043: `get_roster_import_rows(uuid)` | Retain workflow/source/evidence concepts; replace permission predicates and approval boundary | Depends on sections, school years, grade levels, student profiles, enrollments, Storage, audit, and license gating. |

## 3. Object-level retain / replace / retire inventory

### 3.1 Identity and role authorization

**Retain as data foundations**
- `public.schools`
- `public.profiles`
- `public.school_memberships`
- `public.permissions`
- `public.role_definitions`
- `public.role_permissions`
- `public.membership_roles`

**Replace or harden**
- `private.is_super_admin()`: remove its use as a school-scoped authorization shortcut. Platform support must use a separate, case-bound access path.
- `private.has_school_membership(uuid)` and `private.has_permission(uuid,text)`: re-specify active membership, license state, Owner/role grants, and explicit school scope. Avoid silently preserving super-admin OR branches.
- Policies created in 0003, especially `school_memberships_insert_admin`, `school_memberships_update_admin`, `membership_roles_insert_admin`, `membership_roles_update_admin`, `role_permissions_insert_scoped`, and `role_permissions_delete_scoped`: replace broad direct writes with narrowly scoped RPCs and deny direct authenticated mutation.
- Base 0002 role-permission seeds: treat legacy permission assignments as data requiring reconciliation. In particular, `principal` has `results.revise`, `teacher` has `results.finalize`, and `school_admin` has broad `academics.manage` / membership capabilities. These do not match the approved Owner-granted special-permission model.
- Base 0006 `teacher_assignments_manage_admin`: replace broad admin/self-assignment path with reasoned, audited assignment changes and no self-assignment.

**Do not adopt unchanged**
- WP1 0030 protects special permission codes, but its role-assignment policy still allows assignment of other privileged role definitions (including Principal) by a school-level manager. It is an incomplete hardening layer.
- WP2 0031 `school_admin_appointments`, `school_admin_appointment_events`, `request_school_admin_appointment`, and `approve_school_admin_appointment`: this two-person request/approval lifecycle conflicts with the approved single-Owner appointment authority. Preserve historical records if already present; retire these RPCs from active use through additive replacement/revocation.
- WP2 0033 `private.audit_section_enrollment()` may be reusable after confirming its exact event payload and trigger behavior. Its `REVOKE EXECUTE` on `public.revise_computed_result` is a useful restriction, but must be reconciled with all grade-write functions and grants.

### 3.2 Teacher revocation and assignment changes

**Do not adopt Staff 0045 as-is**
- `public.remove_staff_access(uuid,text)` suspends a whole `school_memberships` record, not merely an ordinary Teacher role assignment.
- `public.restore_staff_access(uuid,text)` restores membership-level access, which is not the selected group-delegated Teacher-role revocation model.
- Preserve the useful reason-validation and teaching-change audit concepts only after review.
- Candidate reusable operations: `public.reassign_class(uuid,uuid,text,date)`, `public.reassign_advisory(uuid,uuid,text)`, and `private.audit_teaching_change()`. Rework them to enforce the approved Owner/delegation rules, role eligibility, no self-assignment, effective dates, and reasoned audit.
- Existing triggers on `class_offerings`, `sections`, and `teacher_assignments` must be checked for duplicate audit writes before adding replacement triggers.

**Staff 0044**
- `0044_freeze_score_entry_and_grading_rules.sql` revokes direct writes to assessment/computed-result/grading-rule tables and revokes authenticated execution of `submit_grade_batch(uuid,uuid,jsonb)`.
- The direction aligns with the decision to stop score-entry/transmutation, but the replacement must still support authorized manual entry of already-calculated grades. Do not simply restore broad writes or the old batch submission RPC.

### 3.3 ECR and grade integrity

**Retain as evidence model**
- `ecr_submissions`: original submitted ECR/source metadata.
- `ecr_extracted_rows`: extracted evidence requiring review.
- `ecr_subject_grade_records`: subject-grade records for consolidation.
- `ecr_grade_record_revisions`: immutable revision history.
- `ecr_grade_correction_requests`: can be retained only if its state/authorization model is reconciled with the three-person correction rule.

**Replace before production use**
- ECR 0032 `request_ecr_grade_correction`, `revise_ecr_subject_grade_record`, and `create_manual_ecr_grade_record`: old permission model permits broad revise paths and/or self-verification.
- ECR 0033 `private.is_ecr_subject_editor`: assignment-only check must also verify active Teacher role and the correct subject assignment.
- ECR 0038 `review_ecr_extracted_row` and `verify_ecr_submission`: verification must not be performed by the submitting/editor/authorizer.
- ECR 0039 replacement `verify_ecr_submission`: its administrator override must be redesigned; an Admin is not automatically a grade verifier.
- ECR 0040 `get_ecr_submission_file_access` and `get_adviser_ecr_submission_files`: add central license enforcement, support-case scoping where applicable, access logging, and exact school/assignment scope.
- All ECR SECURITY DEFINER functions need function-body authorization, pinned safe search_path, schema-qualified references, and explicit EXECUTE grants. SECURITY DEFINER alone is not proof of safety.

**Required target invariant**
- Correction authorization, grade editing, and independent verification are three distinct actors.
- No actor may authorize and edit the same correction, edit and verify it, or authorize and verify it.
- Verified grades are locked against later direct table updates, RPCs, and platform-super-admin bypasses.
- Owner can act in a grade workflow only when separately granted the relevant permission and never in two roles in the same correction.

### 3.4 Roster

**Retain, subject to policy/RPC replacement**
- `section_roster_editors`
- `roster_import_batches`
- `roster_import_rows`
- `roster_import_files`
- `roster_import_events`
- Private Storage bucket `educore-rosters`
- `get_roster_import_rows(uuid)` redaction concept from roster 0043.

**Replace or harden**
- `private.can_edit_section_roster(uuid,uuid)`: replace broad `academics.manage` / adviser checks with explicit Owner-issued roster-edit delegation and license-aware scope.
- `public.set_section_roster_editor(uuid,uuid,boolean)`: Owner-only grant/revoke; do not let Admins self-delegate or issue the permission.
- `public.create_roster_import`, `attach_roster_import_file`, `update_roster_import_row`, `roster_import_matches`, `submit_roster_import`, `cancel_roster_import`, and `get_roster_import_rows`: preserve validated draft and redaction behavior while switching to the new capability helpers.
- `public.approve_roster_import(uuid)`: approval must not create identities/enrollments until the separately approved workflow, transfer conflict handling, and audit requirements are fully tested. Keep review/approval as a controlled transition, not a blind import.
- Storage policies `educore_rosters_storage_select` and `educore_rosters_storage_insert`: add central license gate, verify path-to-batch school consistency, preserve private immutable source behavior, and ensure access is logged where required.
- Adviser views must never receive student numbers, identity IDs, or override notes unless an explicitly approved permission allows it.

## 4. Branch collision and preview compatibility

| Source | Relevant migrations | Collision / disposition |
|---|---|---|
| Main baseline | 0001–0029 | Canonical foundation candidate. Preview history indicates these were previously applied in the expected base sequence, but confirm full catalog state before replay. |
| WP1 | 0030 protected role boundaries | Preview reports this exact migration as applied. Do not replay or edit. Its role assignment policy is incomplete; supersede additively. |
| WP2 | 0031 Admin appointment lifecycle; 0032 RLS event-trigger restriction; 0033 RPC hardening/enrollment audit | Preview reports 0031 and 0032 applied. 0033 is absent from supplied history. 0031 schema/history must be preserved while its request/approval RPCs are retired. |
| ECR | 0030 grading-engine version enforcement; 0031 engine approval/publication checks; 0032 PDF ECR consolidation; 0033 subject editor permissions; 0038–0040 later workflows | ECR 0030/0031 conflict with the pilot and with Staff 0044 grants; exclude. ECR 0032–0040 are design/source material only until their schema and functions are rebased onto canonical governance. |
| Staff | 0044 score-entry freeze; 0045 staff offboarding/reassignment | 0044 aligns in principle but requires a manual already-calculated-grade replacement path. 0045 whole-membership revocation conflicts with selected Teacher-role-only revocation. |
| Roster | 0042 roster import; 0043 identity redaction | Preview reports both roster functions as applied (0043 appears under migration name `roster_row_identity_redaction`). Preserve their data and source history; harden through additive replacement. |

Do not combine entire branch migration directories. They have divergent migration histories and overlapping numeric versions. The preview's applied migration list is authoritative for what must not be replayed, while the live schema catalog is authoritative for what objects actually exist.

## 5. Proposed additive implementation sequence (not yet executable SQL)

1. **G0 — Compatibility and inventory gate.** Capture a read-only schema snapshot for preview and local baseline: columns, constraints, indexes, RLS enabled/forced flags, policies, triggers, function definitions, function owners, SECURITY DEFINER flags, search_path settings, EXECUTE grants, table grants, and Storage policies. Reconcile manually executed SQL with migration history. No data mutation.
2. **G1 — Governance primitives.** Add canonical Owner identity/ownership, invitation, Admin grant lifecycle, permission delegation, Teacher revocation delegation, and license records. Add only tables/constraints/indexes/events first; no old RPCs redirected yet. Preserve WP2 appointment history as legacy.
3. **G2 — Authorization core.** Add license-aware, school-scoped helper functions and RPC-only identity/role mutation. Remove super-admin bypass from school-scoped paths. Revoke unsafe direct grants only after replacement RPCs and app call sites are ready.
4. **G3 — Role and assignment boundaries.** Reconcile role seeds and protected permission assignment, prohibit Admin self-assignment, implement Owner-issued special permissions, Teacher-only revocation, and reasoned class/adviser reassignment.
5. **G4 — Roster compatibility.** Retarget roster RPCs, RLS, and Storage policies to G2/G3 helpers. Keep source files and row history. Add conflict/transfer checks and avoid enrollment side effects until tests pass.
6. **G5 — ECR and grade correction.** Reconcile ECR tables and evidence; implement three-actor correction authorization/edit/verify; lock verified grades; gate release and file access by license and audit.
7. **G6 — Recovery and support.** Add platform-owner/delegated developer recovery and case-bound, read-only, scoped support grants with expiry and audit.
8. **G7 — Full negative security test suite.** Test direct table writes, RPC calls, storage access, license suspension, cross-school IDs, stale JWTs, inactive memberships, self-assignment, role escalation, owner lifecycle, teacher revocation, transfer/reassignment, three-actor correction, and verified-grade immutability.

## 6. G0 evidence checklist

Before drafting any executable governance migration, collect and retain the following outputs for the preview project and a clean local replay:

- `supabase_migrations.schema_migrations` rows and names.
- Table columns, nullability, defaults, constraints, and foreign keys for identity, membership, academic, roster, ECR, audit, and grade tables.
- All RLS policies (including permissive/restrictive mode, command, roles, USING, WITH CHECK) on those tables.
- Table and sequence privileges for `anon`, `authenticated`, `service_role`, and `PUBLIC`.
- Function signatures, definitions, owners, SECURITY DEFINER/INVOKER, configured search_path, and EXECUTE privileges for every referenced helper/RPC.
- Triggers and trigger functions on memberships, membership roles, profiles, teacher assignments, offerings, sections, roster events/files, ECR revisions, and grade records.
- Storage bucket configuration and all `storage.objects` policies for roster/ECR buckets.
- Existing data counts and orphan checks for any legacy governance tables before planning state conversion. Counts only; no personal data export.
- A diff between preview catalog and the canonical local replay. Any unexplained difference blocks G1.

## 7. Current stop conditions

- Do not write G1/G2 SQL until G0 catalog evidence is complete.
- Do not run SQL in `educore-preview` or production as part of this audit.
- Do not rename or rewrite migrations already recorded in preview.
- Do not merge WP1/WP2/Staff/ECR/Roster branches wholesale.
- Do not drop old appointment, roster, ECR, audit, or grade history tables merely because their workflow is superseded.
- Do not restore old grade-engine or broad grade-write privileges to compensate for Staff 0044.
- Do not treat CI success on an individual branch as proof of combined RLS/security correctness.


## 8. Read-only preview catalog findings (2026-12-31)

**Project checked:** `educore-preview` (`jhtltjzucpzkxjzmozmn`). The following were obtained through read-only catalog/list queries. No SQL writes were issued.

### 8.1 Actual object presence

- Present: `grade_submission_batches`, `grade_submission_events`, roster import tables, `school_admin_appointments`, and `school_admin_appointment_events`.
- Absent in the current preview catalog: `ecr_submissions`, `ecr_extracted_rows`, `ecr_subject_grade_records`, `ecr_grade_correction_requests`, and `ecr_grade_record_revisions`.
- Also absent: `school_ownership` and `school_licenses`.
- This confirms the ECR branch migrations are not represented in the preview schema under those table names. Do not assume the ECR branch is already integrated into preview.
- Row counts (not personal data): `school_admin_appointments` = 2; `school_admin_appointment_events` = 6; `section_roster_editors` = 0; `roster_import_batches`, `roster_import_rows`, `roster_import_files`, and `roster_import_events` = 0.
- Storage buckets: `educore-rosters` is private, 10 MiB limit, PDF-only; `educore-templates` is private, 10 MiB limit, XLSX-only.

### 8.2 Confirmed table-privilege issue

Catalog privilege checks confirm both `anon` and `authenticated` currently have the following table-level privileges on each of these public tables: `schools`, `profiles`, `school_memberships`, `membership_roles`, `role_definitions`, `role_permissions`, `sections`, `class_offerings`, and `teacher_assignments`:

- `INSERT`, `UPDATE`, `DELETE`, and `TRUNCATE` (as well as SELECT, REFERENCES, and TRIGGER).
- RLS is enabled on these tables but `FORCE ROW LEVEL SECURITY` is false.
- Direct row operations may still be constrained by RLS policies, but `TRUNCATE` is not governed by RLS. The explicit TRUNCATE privilege is therefore a confirmed privilege-hardening defect and must be revoked from `anon` and `authenticated` in the eventual additive hardening migration.
- This is a privilege finding, not evidence that an attacker has already truncated data. No destructive test was attempted.

Roster tables are different: the checked `anon` and `authenticated` roles do not have INSERT or TRUNCATE on `roster_import_batches`, `roster_import_rows`, or `school_admin_appointments`. Preserve the existing narrower grants while reviewing all other roster table grants.

### 8.3 Confirmed authorization behavior in preview

- `private.has_school_membership(uuid)` and `private.has_permission(uuid,text)` are SECURITY DEFINER functions owned by `postgres`; both call `private.is_super_admin()` as an OR bypass. Their configured search paths are pinned, but the authorization semantics conflict with the approved no-super-admin-bypass model.
- `private.can_edit_section_roster(uuid,uuid)` is SECURITY DEFINER and returns true for any holder of `academics.manage`, or for an active section adviser with a `section_roster_editors` grant. It does not currently require the explicit Owner-issued roster-edit capability.
- `public.set_section_roster_editor(uuid,uuid,boolean)` is SECURITY DEFINER and permits any `academics.manage` holder to grant/revoke the section adviser editor row. It writes an audit row, but the authority check is too broad: this must become Owner-only.
- `public.approve_roster_import(uuid)` is SECURITY DEFINER and permits any `academics.manage` holder to approve. It creates learner identities and enrollments in the same transaction. This is not compatible with the current pilot boundary until the distinct approval authority, transfer workflow, and enrollment side effects are approved and tested.
- `public.get_roster_import_rows(uuid)` is SECURITY DEFINER and uses the redaction pattern from roster 0043, but the Admin test is `academics.manage`; the eventual read model must use the explicit permission model and continue withholding identity fields from ordinary advisers.
- The above public RPCs have authenticated EXECUTE grants. Their SECURITY DEFINER bodies therefore form privileged API boundaries and must be replaced/hardened before pilot use. The private helper functions are also SECURITY DEFINER; keep them non-exposed and grant only the minimum required EXECUTE access.
- Preview's existing `school_admin_appointments` and event history contain 2 and 6 rows respectively. Preserve these records as legacy audit/history; do not repurpose or delete them when moving to Owner-only Admin appointments.

### 8.4 Immediate G0 blocker

The preview has enough real schema state to prove that the next task is not simply “create governance tables.” Before G1, G0 must produce a complete, reviewable catalog snapshot including:
- all privileges (including inherited/PUBLIC grants) and sequence/function EXECUTE grants;
- all triggers and RLS policies on relevant objects;
- all SECURITY DEFINER definitions, owners, settings, and callers;
- current membership/role assignments in aggregate only, without exporting personal data;
- exact grade-submission schema and functions, since the ECR tables are absent;
- differences between preview and clean local replay.

**No G1 SQL is ready yet.** The table privilege issue and current roster SECURITY DEFINER authority must be handled in the design and negative tests before any write migration is drafted.


## 9. Additional preview grade-workflow findings (2026-12-31)

The preview contains the legacy computed-grade submission workflow, not the proposed ECR record tables:

- Present: `grade_submission_batches` and `grade_submission_events`.
- Absent: the five `ecr_*` tables listed in section 8.1.
- Preview's global role-permission rows show `principal` has both `results.finalize` and `results.revise`. `teacher` has `assessments.manage_assigned` but not `results.finalize` in the inspected preview role map. This differs from the untouched base 0002 seed and demonstrates that preview's applied WP1 changes matter.
- The active `membership_roles_insert_admin` policy still allows a `memberships.manage` holder to assign any non-`school_admin`, non-platform role in scope; it does not exclude `principal`. This means the special grade permissions can still be reached by assigning the Principal role through the generic membership role path.

### Authenticated SECURITY DEFINER grade RPCs still present

The following public functions are owned by `postgres`, SECURITY DEFINER, configured with `search_path=public, pg_temp`, and have authenticated EXECUTE grants in preview:

- `submit_grade_batch(uuid,uuid,jsonb)`: requires `assessments.manage_assigned` and an assigned teacher relationship, then creates a legacy computed-grade submission batch and events.
- `review_grade_submission(uuid,text,text)`: requires `results.finalize` and prevents the original submitter from reviewing their own batch, but the inspected body does not additionally require the reviewer to be assigned to that class offering.
- `publish_grade_submission(uuid)`: requires `results.finalize`, but the inspected body does not additionally require the publisher to be assigned to that class offering.
- `revise_computed_result(uuid,text,numeric,numeric,text,jsonb,jsonb,text,text)`: requires `results.revise` and allows a revision of finalized/revised computed results with a reason and snapshot.

Implications:
- The preview has not applied the Staff 0044 direct-grade-write freeze: authenticated execution of `submit_grade_batch` remains present.
- The preview has not applied WP2 0033's revoke of authenticated execution on `revise_computed_result`: authenticated execution remains present.
- The legacy submission/review/publish/revision path is not the selected pilot workflow. It must be frozen or replaced deliberately, not silently inherited into the ECR/manual-already-calculated-grade model.
- The generic role assignment path plus the Principal permission map means a school membership manager can assign a role that carries grade finalization and revision powers. This must be blocked by the Owner-only grant model.
- The functions' SECURITY DEFINER status and explicit EXECUTE grants make their internal checks the effective security boundary. No RPC was invoked during this audit.

**Required G0/G2 action:** record these exact function signatures and grants in the migration test plan. Do not blindly replay Staff 0044 or WP2 0033; design the replacement against the chosen manual grade-entry / three-person correction / controlled-release model and test every old RPC after hardening.


### 8.5 Sequence privileges

Effective privilege checks also show both `anon` and `authenticated` have `USAGE`, `SELECT`, and `UPDATE` on:
- `public.roster_import_events_id_seq`
- `public.school_admin_appointment_events_id_seq`

These sequence grants should be reviewed and revoked from client roles unless a specific approved RPC contract requires them. Sequence grants are separate from table RLS. The final G0 privilege inventory must include sequences and inherited/PUBLIC ACLs, not just tables.


## 10. Full preview catalog coverage and privilege correction (2026-12-31)

A broader catalog query corrected the earlier narrow sample in section 8.2. The issue is **not limited to nine core tables**.

### 10.1 Public schema coverage

- Public ordinary tables: **52**.
- RLS enabled: **52 / 52**.
- FORCE ROW LEVEL SECURITY: **0 / 52**.
- Policies in public: **117**.
- Policies whose `USING` or `WITH CHECK` expression references `private.is_super_admin()`: **18**.
- Triggers: **129** trigger-event rows across **43** public tables.

### 10.2 Effective table grants (information_schema.role_table_grants)

| Grantee | SELECT | INSERT | UPDATE | DELETE | TRUNCATE | REFERENCES | TRIGGER |
|---|---:|---:|---:|---:|---:|---:|---:|
| anon | 45 | 40 | 42 | 42 | 45 | 45 | 45 |
| authenticated | 52 | 40 | 42 | 42 | 45 | 45 | 45 |

These are counts of table/grantee/privilege rows, not user-accessible row counts. RLS may constrain row-level operations, but it does not neutralize TRUNCATE, REFERENCES, or TRIGGER privileges. The blanket grant pattern must be reviewed at schema level, including default privileges and PUBLIC grants, before any client access is restored.

### 10.3 Storage policy inventory

The current `storage.objects` policies are:
- `educore_rosters_storage_insert`
- `educore_rosters_storage_select`
- `educore_templates_storage_insert`
- `educore_templates_storage_select`

Roster object policies call `private.can_access_roster_object(name)`; template policies call `private.storage_path_school_id(name)` and `private.has_permission(...)`. None of these policy expressions visibly includes a central license check. This must be addressed in the shared authorization helper, with school/bucket/path consistency and support-case constraints included where relevant.

### 10.4 Updated interpretation and remediation order

- Keep RLS enabled on all exposed tables, but do not mistake that for sufficient hardening.
- Revoke `TRUNCATE`, `TRIGGER`, and unnecessary `REFERENCES` from `anon` and `authenticated`; remove broad INSERT/UPDATE/DELETE from tables that are meant to be RPC-only.
- Avoid blanket grants. Build a table-by-table access matrix: public read, authenticated scoped read, RPC-only writes, internal-only, and service-role-only.
- Audit `PUBLIC` and inherited role grants, default privileges, sequences, function EXECUTE, views/materialized views, and Storage policies before generating the final revocation migration.
- Because 18 policies and helper functions still contain platform-super-admin bypass logic, removing the bypass from a helper alone may not be enough; update the policy expressions and SECURITY DEFINER call graph in a coordinated additive change.
- The previous section 8.2's nine-table list was only an initial sample. This full count supersedes it.


## 11. Function, view, and Storage authorization inventory (2026-12-31)

### 11.1 SECURITY DEFINER counts and effective EXECUTE

- public: 23 functions total; 22 SECURITY DEFINER. Of those, 21 are executable by authenticated; none are executable by anon.
- private: 44 functions total; 13 SECURITY DEFINER. Of those, 13 are executable by authenticated. Two private SECURITY DEFINER trigger functions also report EXECUTE for anon, but anon has no USAGE on the private schema, so direct invocation is not available through normal schema resolution. Their unnecessary execute ACLs should still be tightened.
- The 21 authenticated-callable public SECURITY DEFINER functions include roster creation/update/submit/approve/read, Owner-appointment request/approval, student enrollment/progression, and legacy grade submission/review/publish/revision RPCs. This is the effective privileged API surface; each function needs a caller authorization review and a deliberate allow/deny decision in the final access matrix.
- All observed public SECURITY DEFINER functions have a pinned search_path setting, but this does not compensate for missing authorization checks, overly broad authority, or absent license enforcement.

### 11.2 View inventory

- One public view was found: public.student_profiles_with_lrn.
- It has security_invoker=true, so it is configured to use invoker permissions rather than bypassing RLS by default. Keep this property and verify the view's underlying grants and RLS path when identity access is redesigned.

### 11.3 Function ACL hardening

- Reconcile function EXECUTE privileges with schema USAGE. In particular, remove unnecessary EXECUTE grants to PUBLIC/client roles on private trigger functions and ensure only explicitly approved public RPCs are callable by authenticated users.
- For every SECURITY DEFINER function, test: unauthenticated call, wrong-school UUID, inactive membership, suspended license, missing role, missing assignment, stale role, self-approval, and cross-school object reference.
- Keep trigger-only functions non-callable as ordinary RPCs. Do not grant private schema USAGE to anon.

### 11.4 G0 evidence still outstanding

The catalog inventory is now substantially more complete, but it is not yet a fully reconciled preview-vs-local snapshot:
- Exact pg_default_acl entries and pg_class.relacl origin for broad table grants remain to be established.
- Full sequence ACL inventory and all function ACLs need an exportable, reviewable table.
- Trigger functions and their bodies need classification as integrity, audit, or legacy grade-engine behavior.
- Local replay comparison still needs a live disposable local database/catalog snapshot. The current Supabase connector only inspects the hosted preview; it does not establish local-vs-preview parity.
- A non-sensitive, aggregate-only inventory of active membership/role assignments and any legacy grade data dependencies is still needed before migration planning.


## 12. Default ACL root cause and active role inventory (2026-12-31)

### 12.1 Default privileges explain the broad grants

The preview's pg_default_acl catalog shows these defaults for objects created by postgres in public:
- Tables: anon and authenticated receive ALL table privileges by default.
- Sequences: anon and authenticated receive USAGE, SELECT, and UPDATE by default.
- Functions: anon and authenticated receive EXECUTE by default.

The same broad public defaults are also present for objects created by supabase_admin in public. This explains why newly created tables/sequences/functions can inherit overly broad access unless each migration explicitly revokes or narrows it.

Important nuance: the existing roster migrations do explicitly narrow some table grants (for example, roster_import_rows is not client-readable and roster_import_batches/files/events are read-only to authenticated), so actual per-object ACLs are not identical. But the default ACL remains a dangerous baseline for future objects.

**Required G2 remediation:** define a deliberate least-privilege default ACL for application-owned objects, then explicitly grant only the intended client access. Review both postgres and supabase_admin owner defaults. Do not change Supabase-managed schemas' defaults as part of a public-schema hardening task.

### 12.2 Current membership-role aggregate

The preview currently reports:
- active school_admin role assignments: 3, across 3 memberships;
- active super_admin role assignments: 2, across 2 memberships;
- no other role keys were returned by the aggregate query.

This is an aggregate count only; no names, emails, profile IDs, or school IDs were exported. The two active super_admin assignments need classification as platform support identities vs. legacy school membership rows before any conversion. They must not retain a bypass into school-scoped authorization.

### 12.3 Sequence ACL detail

Both existing public sequences, roster_import_events_id_seq and school_admin_appointment_events_id_seq, have postgres owner plus anon/authenticated/service_role USAGE, SELECT, UPDATE. Their defaults also grant those privileges. Client roles should not directly advance audit/event sequences; writes should occur only through approved RPC/trigger execution paths.

### 12.4 Migration consequence

A future hardening migration must address both:
1. existing object ACLs (tables, sequences, functions); and
2. default ACLs for future objects.

Revoking only existing table grants would leave newly created objects exposed. Changing defaults without auditing current ACLs would leave today's objects exposed. Both layers and the migration owner must be tested on a disposable replay.


## 13. Existing-object ACL, role aggregate, and trigger behavior

### 13.1 Per-object ACL confirms the default grant pattern

Direct pg_class.relacl inspection confirms the broad grants are present on many existing public tables and both public sequences, not merely implied by information_schema. The roster migrations are an exception: several roster tables explicitly narrowed client privileges. This confirms that the original broad default ACL was selectively overridden in later migrations.

Examples of the current broad ACL pattern include schools, profiles, school_memberships, membership_roles, role_definitions, role_permissions, sections, class_offerings, assessment tables, grading configuration tables, and student identity/enrollment tables. The full inventory must be exported before drafting a table-by-table revoke matrix.

### 13.2 Legacy active role assignments

The aggregate membership-role query returned:
- 3 active school_admin assignments across 3 memberships.
- 2 active super_admin assignments across 2 memberships.
- No other active role keys in the returned aggregate.

This is not a complete identity migration plan. Before G1, classify the two super_admin rows and determine whether they are platform operators, legacy school memberships, or test fixtures. Do not export personal identifiers into this document.

### 13.3 Existing integrity triggers worth preserving

The preview has integrity triggers that are independent of the rejected grade engine and should be reviewed for retention:
- School-ID immutability triggers on academic, assessment, class-offering, curriculum, grade-level, and related school-scoped records.
- Academic period bounds and class-offering school-year validation.
- Assessment score bounds validation.
- Audit log and grade-submission event immutability via private.prevent_mutation().
- Report snapshot preparation validates actor and school consistency and computes a payload checksum.
- Submitted assessment evidence and computed results are locked while a grade submission is under review.

### 13.4 Legacy grade-engine triggers to retire or replace carefully

- private.protect_finalized_result() requires results.revise and a matching result_revisions row before changing finalized/revised computed results. This is tied to the old computed-result workflow and cannot substitute for the new three-person ECR correction rule.
- private.prevent_submitted_grade_evidence_change() and private.prevent_submitted_result_change() lock old assessment/computed-result inputs while a grade_submission_batch is submitted. They reference the legacy grade-submission tables and may become dead code only after the replacement ECR/manual grade workflow is proven.
- Do not drop these triggers or their functions until no active app/RPC/test path relies on the legacy grade tables. Prefer a controlled freeze and compatibility period, then retire in a later migration after dependency checks.

### 13.5 Last-Admin trigger

private.guard_last_school_admin() currently protects against removing/deactivating the last active school_admin membership/role. This is not the chosen Owner lifecycle model. Retain the general anti-lockout invariant but replace the authority model so the school has exactly one active Owner and a defined recovery route; do not blindly carry the last-Admin trigger forward as the Owner guard.


## 14. Local replay workflow coverage gap

The checked-in workflow at .github/workflows/supabase-local-replay.yml on test/supabase-local-replay:
- starts a disposable Supabase stack;
- explicitly applies only migrations 0001–0029;
- runs 23 SQL tests interleaved with the base migrations;
- asserts a small final set of base tables and RLS enabled on schools, grade_submission_batches, and student_progression_decisions.

It does **not** apply or test:
- WP1 0030 protected role boundaries;
- WP2 0031–0033 Admin lifecycle and hardening;
- ECR 0030–0041;
- Staff 0044–0045;
- Roster 0042–0043;
- the proposed governance/Owner/license/recovery/support model.

Therefore the earlier passing local replay proves the base 0001–0029 chain only. It cannot be used as a preview-equivalent schema snapshot and does not test the branch-collision resolution.

### Required test-workflow evolution (design only)

Before G1 is considered safe:
1. Establish one canonical, non-colliding migration sequence that starts from the exact baseline and preserves the already-applied preview migrations.
2. Add a disposable replay profile for the proposed combined chain; do not merge branch migration directories wholesale.
3. Add catalog assertions for table/default/function/sequence grants, RLS policies, SECURITY DEFINER EXECUTE, trigger presence, Storage policies, and license enforcement.
4. Add negative SQL tests for the Owner lifecycle, no super-admin bypass, Admin self-assignment, protected permission escalation, Teacher-role-only revocation, roster delegation, three-person grade correction, verified-grade immutability, and suspended-license denial.
5. Keep frontend CI, base SQL replay, and combined governance security replay as separate named checks so a green app build is not mistaken for a green authorization model.


## 15. Supabase Security Advisor confirmation (2026-12-31)

A read-only Supabase project security check completed and independently reported:
- 21 authenticated-executable SECURITY DEFINER functions in public, matching the catalog count.
- The flagged function list includes roster approval and editor delegation, Admin appointment request/approval, student enrollment/progression, and legacy grade submission/review/publish/revision.
- Leaked password protection is disabled in Supabase Auth (one warning).

The function warning is not a claim that every function is exploitable. It identifies privileged RPC endpoints requiring code-level authorization review and explicit EXECUTE policy. The project-wide finding should remain open until each endpoint is either intentionally exposed with complete internal checks or revoked/replaced. Leaked password protection is an Auth configuration item, separate from the migration work; no Auth setting was changed.

Reference: https://supabase.com/docs/guides/database/database-linter#authenticated-security-definer-function-executable
