# ECR Data Foundation — Schema Design Review

**Status:** Design review only; not an executable migration.
**Branch:** `feature/accessible-school-workspace-design`
**Purpose:** Map the ECR pilot to existing EduCore academic structures and record the missing secure filing foundation.

## 1. Findings from the current migrations

| Existing structure | Current role | ECR design implication |
|---|---|---|
| `schools` / `school_memberships` | Tenant and active staff membership | Every ECR filing and child record must be school-scoped. |
| `teacher_profiles` | Teacher identity linked to membership | Use the teacher profile as the human teacher identity; retain the authenticated profile as the actor in audit records. |
| `class_offerings` | School + academic period + section + learning area + primary teacher | Use a class offering as the canonical subject/section/period anchor for a subject ECR. |
| `teacher_assignments` | Additional primary/co-teacher/substitute/observer assignments with effective dates | Filing must validate an active, effective assignment to the exact offering. Review role semantics before deciding whether every assignment role may file. |
| `student_subject_enrollments` | Learner roster for a class offering, including regular/irregular enrollment | Build grade-entry rows from this roster; do not create learners from PDF text. |
| `student_section_enrollments` | Homeroom/advisory enrollment | Use for adviser visibility and class context, not as a substitute for subject enrollment. |
| `private.is_assigned_teacher(school_id, offering_id)` | Existing assignment check, including primary teacher and active teacher assignment | Candidate building block for server-side assignment authorization; inspect and test its edge cases before reuse. |
| `private.has_permission(school_id, permission_code)` | Existing school permission check | Do not assume legacy grading permissions map to the new workflow or Owner-approved special permissions. |

## 2. Confirmed gaps

1. No ECR-specific source-file registry exists in the current migration set.
2. No ECR PDF storage bucket or PDF-specific storage policies exist. The existing `educore-templates` bucket is for `.xlsx` template files and is not suitable for ECRs.
3. No dedicated ECR filing, review, manual grade-entry revision, independent verification, or verified-only consolidation tables exist.
4. No ECR-specific audit event model exists that records the complete source-to-release chain.
5. The existing grade-submission batch/review/publication RPCs are legacy grading-engine infrastructure and must remain retired; they are not a shortcut for ECR filing.
6. The production staff navigation currently exposes School Operations, Announcements, and Policy Registry; it has no ECR workflow route. Do not add a live upload route before the backend exists.

## 3. Proposed logical records (not yet approved for migration)

### `ecr_submissions`

One source filing per teacher, class offering, grading period, and source version. Suggested fields:
- `id`, `school_id`, `class_offering_id`, `submitted_by`, `source_version`, `status`.
- Original filename, server-generated private storage key, MIME type, byte size, SHA-256 checksum.
- Submission timestamp, optional teacher note, and created timestamp.
- Composite school-scoped foreign keys to the offering and actor's active school membership/profile.

### `ecr_submission_events`

Append-only event history for filed, accepted, returned, replaced-by-new-version, and other allowed source workflow transitions. Store actor, timestamp, reason, and safe structured metadata. Do not make an event row double as a mutable current status.

### `ecr_grade_entry_revisions`

An immutable revision header for a manual transcription set tied to one ECR source version. Store recorder, revision number, status, and creation timestamp. A correction creates a new revision; never overwrite the prior values.

### `ecr_grade_entries`

Rows in a revision keyed to the approved `student_subject_enrollments` roster row. Store the teacher-issued final grade as entered, with displayed precision/grade type and optional source page reference. Do not store calculated/transmuted values or accept free-text learner identity as the authoritative key.

### `ecr_verifications`

Append-only verification decision tied to one exact grade-entry revision, with verifier, timestamp, outcome, and reason. Enforce recorder/editor != verifier in the database. Any new revision requires new verification.

### Consolidation and release

Consolidation must reference exact verified source revisions. Release must be a separate authorized operation and create a server-built official report snapshot. Existing `report_snapshots` needs a careful compatibility review; do not treat its current legacy payload model as the new ECR consolidation schema without proving the official predicate and source lineage.

## 4. Storage design requirements

- Create a dedicated private bucket, e.g. `educore-ecr-source` (name subject to review).
- Server-generated path structure: `<school_id>/<submission_id>/<source_version>/<opaque-file-id>.pdf`; never trust a client-supplied path.
- Allow PDF only, with a conservative size limit selected from actual school scan sizes and deployment limits.
- No public bucket, public object URL, or permanent public link. Use short-lived signed URLs only after server authorization.
- No ordinary update or delete policy. Re-upload means a new source version and new object.
- Validate content signature as PDF, not merely the browser MIME string; checksum server-side.
- Ensure storage authorization checks active school membership, assignment/permission, and school license status.
- Define malware scanning and retention/deletion policy before production use.

## 5. Authorization decisions required before migration

1. **Who may file?** Recommended: the assigned primary/co-teacher for the exact class offering; decide whether substitutes may file and whether observers are always excluded.
2. **Who reviews source filing?** Define the reviewer capability and whether the source reviewer may also be the grade verifier. The verifier must still be different from the recorder/editor.
3. **Who may transcribe?** Recommended: assigned subject teacher; an authorized recorder may be added only through a distinct, audited permission.
4. **Who may verify?** Define the eligible role/permission and the three-person correction path for exceptional corrections. The verifier must be independent of the grade-entry actor.
5. **Who may consolidate and release?** Keep these separate. Release remains Owner or explicitly Owner-authorized release permission; generic Admin must not imply it.
6. **License enforcement:** Identify the canonical license status table/helper and enforce it for upload, signed URL creation, read, grade entry, verification, consolidation, and release.
7. **Audit integration:** Identify the canonical append-only audit table/RPC and actor identity convention before adding another audit stream.

## 6. Migration design rules

- Do not modify legacy grading tables or re-enable legacy grading RPCs.
- Do not add generic school Admin as a bypass for grade editing, verification, or release.
- Use composite `(school_id, id)` foreign keys to prevent cross-school references.
- Use database constraints/RPCs for actor separation and state transitions; React guards are only presentation.
- Enable RLS and explicitly revoke default table privileges before granting narrowly scoped access.
- Use `SECURITY DEFINER` only where required, with fixed search paths, explicit actor checks, and minimal execute grants.
- Make source metadata, grade revisions, verification decisions, and workflow events append-only where possible.
- Check the target database migration history first. The current preview migration history was previously found to be incomplete relative to this branch; do not apply this proposal there yet.

## 7. Next implementation gate

Before writing migration SQL, complete a read-only catalog review of the actual target database for: migration history; all existing table definitions and constraints; RLS policies; grants; storage buckets and object policies; assignment helper definitions; license helper/table; audit schema; and any existing Owner/special-permission structures.

Then review the authorization decisions in section 5 and approve a concrete schema/RPC design. Only after that should an isolated migration and SQL tests be authored.

**Decision:** No ECR upload UI, bucket, table, RPC, or hosted database change is created by this design review.
## 8. Confirmed filing-assignment policy

**Decision:** A substitute teacher may file the completed ECR only for the exact class offering while the substitute assignment is active and within its effective dates. An observer assignment never grants filing permission. The primary teacher and eligible co-teachers remain eligible subject to the same active assignment and school/license checks.

**Implementation consequence:** Do not reuse `private.is_assigned_teacher(school_id, offering_id)` as the sole filing authorization check without modification or a dedicated filing helper. Its current definition treats any active, in-date `teacher_assignments` row as an assignment and does not filter `assignment_role`; therefore an observer can currently satisfy that helper. The ECR filing authorization must explicitly allow `primary`, `co_teacher`, and `substitute`, and explicitly exclude `observer`. It must also validate active membership, active teacher profile, exact school and offering, effective dates, and active school license.

Add SQL tests proving that primary, co-teacher, and in-date substitute assignments can file; expired/future substitute assignments cannot; observer cannot; and a teacher from another school or offering cannot.
## 9. Read-only preview catalog findings (2027-01-02)

Target inspected: Supabase project `educore-preview` (`jhtltjzucpzkxjzmozmn`), PostgreSQL 17.12, active/healthy. No SQL writes or migrations were applied.

### Migration drift

The preview migration history currently reports only `0030_protected_role_and_permission_boundaries`, `0031_school_admin_appointment_lifecycle`, `0032_restrict_rls_event_trigger_execution`, `0042_roster_import_drafts_and_approval`, and `roster_row_identity_redaction`. This does not represent the full migration chain in the design branch. Treat this preview as a drifted/incomplete target until reconciled; do not apply the proposed ECR migration to it.

### Storage

- Preview buckets include private `educore-templates` (XLSX only) and private `educore-rosters` (PDF only, 10 MiB limit).
- `educore-rosters` is governed by roster-import-specific object policies and path/batch checks. It is not an ECR source bucket and must not be repurposed.
- No dedicated ECR bucket or ECR object policy was found.

### Authorization

- Preview `private.is_assigned_teacher(uuid, uuid)` accepts the primary teacher or any active, in-date `teacher_assignments` row; it does not filter `assignment_role` and includes `private.is_super_admin()` as a bypass.
- Consequently, it is not acceptable as the sole ECR filing authorization helper. A dedicated ECR check must explicitly permit primary/co-teacher/substitute, exclude observer, validate exact school/offering, active membership/profile/employment, effective dates, and active license, and must not use a generic super-admin bypass.
- Preview has `private.has_permission`, which checks active membership and role permissions but also includes `private.is_super_admin()`. New ECR sensitive actions must use the approved Owner/special-permission model rather than assuming generic permission checks are sufficient.

### Audit, Owner, and license

- `public.audit_logs` exists with `school_id`, `actor_profile_id`, `action_code`, `entity_table`, `entity_id`, `details_json`, and `created_at`. Its append-only behavior, grants, RLS, and write path still need inspection before reuse.
- No table or function with a name matching `license` was found in the inspected `public`/`private` catalog.
- No table or function with a name matching `owner`, `ownership`, or `grant` was found in the inspected `public`/`private` catalog. This confirms that the Owner/special-permission governance model is not represented by these obvious object names in this preview; it does not prove no differently named implementation exists.
- Do not assume license or Owner authorization is available until the full migration chain and relevant catalog objects are reconciled.

### Next read-only checks

Inspect `audit_logs` RLS/policies, grants, triggers, and every writer; enumerate all relevant role/permission rows and membership-role structures; reconcile preview migration history with repository migrations; and inspect all existing storage object policies and helper functions. Only then produce a concrete ECR schema/RPC migration proposal.
## 10. Read-only audit and legacy RPC security findings (2027-01-02)

Additional inspection of `educore-preview` confirmed:

### Audit log

- `public.audit_logs` has RLS enabled (not forced), one SELECT policy for authenticated users using `audit.read` or the platform-super-admin bypass, and a `BEFORE UPDATE OR DELETE` trigger calling `private.prevent_mutation()`.
- The trigger raises on UPDATE/DELETE, but does not protect against TRUNCATE. The catalog reports `TRUNCATE`, `UPDATE`, and `DELETE` grants to both `anon` and `authenticated` (and broad owner/service-role grants). RLS does not protect TRUNCATE. This is a material privilege-hardening issue; do not treat the current table as fully immutable until grants are corrected and reverified.
- `authenticated` and `anon` have no INSERT grant in the reported table grants. Existing audit writers are security-definer legacy grading RPCs and `set_section_roster_editor`; no dedicated ECR audit writer was found.
- The audit table has an immutable trigger for UPDATE/DELETE and a school/time index. `FORCE ROW LEVEL SECURITY` is not enabled. Review owner/bypass behavior and narrow table grants before using this as the ECR audit foundation.

### Legacy grading RPCs remain executable

Direct privilege checks on the preview show `authenticated_execute = true` for all five inspected security-definer functions: `submit_grade_batch`, `revise_computed_result`, `publish_grade_submission`, `review_grade_submission`, and `set_section_roster_editor`. `anon_execute = false`.

This conflicts with the intended retirement/revocation state for the four legacy grading RPCs. The preview migration history does not show the expected later retirement migration, and the live function ACL confirms the legacy grading RPCs remain executable by authenticated users. Treat this as a **blocking security discrepancy**. Do not use or extend these RPCs for ECR. Reconcile the full migration chain and the actual ACL state; do not assume migration names or branch files prove the preview is protected.

`set_section_roster_editor` is a separate roster governance RPC and is not part of the four legacy grading RPC retirement set, but it still needs its own policy review.

### Existing role model

- The preview still has the legacy roles `super_admin`, `school_admin`, `principal`, `teacher`, `class_adviser`, `student`, and `parent_guardian`.
- Legacy permissions include `grading.draft`, `grading.approve`, `grading.read_assigned`, `results.finalize`, and `results.revise`. Some are granted to broad legacy roles (for example, `school_admin` has `grading.draft`; `principal` has `grading.approve` and `results.revise`).
- Do not infer the new Owner / special permission governance model from these role rows. The preview's `private.has_permission` and `private.is_assigned_teacher` retain super-admin bypasses, so they cannot alone enforce the new ECR authorization policy.

### Required remediation gate

Before any ECR backend implementation or pilot use, reconcile the preview to the reviewed migration chain and verify by live catalog query that all four legacy grading RPCs have EXECUTE revoked from `PUBLIC`, `anon`, and `authenticated` (and that only explicitly approved server roles retain access if required). Also remove inappropriate `TRUNCATE` and direct mutation grants on `audit_logs`, review all audit writers, and re-run privilege/policy tests. These are findings only; no grants, functions, or data were changed during this inspection.

## 11. Follow-up privilege and migration reconciliation (2027-01-02)

A second read-only pass used the live preview catalog, Supabase security checks, and the migration directory on this branch.

### Audit table privilege clarification

The earlier note that the row trigger protects audit history needs a precise limitation:

- public.audit_logs has RLS enabled but not forced, and only a SELECT policy for authenticated users with audit.read (or the platform-super-admin bypass).
- Both anon and authenticated currently have table-level SELECT, UPDATE, DELETE, TRUNCATE, TRIGGER, and REFERENCES grants in the catalog.
- The immutability trigger covers row-level UPDATE and DELETE only. It does not cover TRUNCATE.
- The RLS policy has no INSERT, UPDATE, or DELETE policy. That can block ordinary row operations through RLS, but it does not neutralize TRUNCATE: TRUNCATE is not governed by RLS. The reported TRUNCATE grants therefore remain a real bypass of the row trigger and RLS.
- No INSERT grant was reported for anon/authenticated. Existing privileged trigger/RPC writers are separate and must be enumerated before the audit table is reused.
- The table is owned by postgres and FORCE ROW LEVEL SECURITY is off. Table-owner and bypass-role behavior must be included in the threat model.

**Conclusion:** Do not call audit_logs append-only or immutable in its current live state. The direct TRUNCATE grants must be removed, along with unnecessary direct mutation/trigger grants, then verified by catalog queries and negative tests.

### SECURITY DEFINER advisor results

The Supabase security check reports 21 public SECURITY DEFINER functions executable by authenticated users. This includes the four legacy grading RPCs and roster, enrollment, school-admin appointment, and other operations. This advisor finding is a review queue, not proof that every function is exploitable: each function must be checked for actor validation, tenant scoping, fixed search_path, intended client exposure, and narrowly granted EXECUTE privileges.

The four legacy grading functions are independently confirmed as SECURITY DEFINER and executable by authenticated users:
- submit_grade_batch(uuid, uuid, jsonb)
- revise_computed_result(uuid, text, numeric, numeric, text, jsonb, jsonb, text, text)
- review_grade_submission(uuid, text, text)
- publish_grade_submission(uuid)

The separate assert_teacher_offering_submission(uuid, uuid) is also SECURITY DEFINER and executable by authenticated users; Stage 6 in this branch revokes it as part of the legacy submission assertion boundary. set_section_roster_editor is not one of those five functions and requires its own authorization review.

### Exact migration-set mismatch

The migration directory on feature/accessible-school-workspace-design contains:
- 0001 through 0033 (contiguous);
- 0043_hide_platform_owner_and_audit_role_changes.sql;
- 0044_freeze_score_entry_and_grading_rules.sql;
- the three timestamped Stage 3A, Stage 4, and Stage 6 migrations.

It does not contain 0034 through 0042. In particular, it does not contain the preview's 0042_roster_import_drafts_and_approval or roster_row_identity_redaction migration entry.

The live preview migration history contains:
- 0030_protected_role_and_permission_boundaries
- 0031_school_admin_appointment_lifecycle
- 0032_restrict_rls_event_trigger_execution
- 0042_roster_import_drafts_and_approval
- roster_row_identity_redaction (non-numeric version)

Therefore, this is not simply a preview that is behind the current branch. It is a divergent migration history: the preview has roster migrations absent from this branch, while this branch has 0033, 0043, 0044, and Stage 3A/4/6 migrations absent from the preview. Do not attempt a blind replay, reset, rebase, or migration push. First identify the source branch/commit for the preview-only roster migrations, compare their SQL with the repository's roster branch, and create a reviewed reconciliation plan that preserves both sets of intended changes.

### Current security-check result

The preview security check also reports leaked-password protection disabled. This is an Auth configuration issue to review separately; no Auth settings were changed.

### Next gate

1. Reconcile the preview-only roster migration source and branch history.
2. Review every SECURITY DEFINER function reported by the advisor; prioritize the legacy grading RPCs and school/roster administration functions.
3. Prepare a separate, tested remediation migration for audit_logs grants; do not bundle it into ECR schema work.
4. Only after migration reconciliation and security remediation are reviewed should Stage 3A/4/6 be considered for the preview. The existing stage order and user-approved no-RPC-revoke rule in Stage 3A remain in force.

No database writes, grants, function changes, Auth changes, migrations, merges, or deployments were performed during this follow-up.


## 12. Roster migration source located (2027-01-02)

The source of the preview-only roster migrations has now been located on branch feature/roster-intake-approval (commit 9234422155e03347e0a9ec4ad0829627892bd46f):

- 0042_roster_import_drafts_and_approval.sql
- 0043_roster_row_identity_redaction.sql

The roster branch contains the earlier 0001-0029 baseline followed by those two migrations. The preview migration history records 0042_roster_import_drafts_and_approval and a non-numeric version named roster_row_identity_redaction. The roster branch's redaction file is numbered 0043, so the live history appears to have normalized or manually registered that version under a different version string. This must be confirmed against the live function definition and schema before any reconciliation.

**Confirmed migration-number collision:** the roster branch uses 0043 for roster identity redaction, while the accessible-school-workspace-design branch uses 0043 for platform-owner and audit-role protections. These are different migrations and must never be treated as interchangeable. Do not rename or replay either migration based only on its display name.

The preview's 0042/roster-redaction lineage is now traceable to the roster branch. The remaining reconciliation task is to compare the exact deployed definitions and policies against both branch migrations, then decide how to preserve the roster changes alongside the later 0033/0043/0044 and Stage 3A/4/6 work. No migration should be pushed until this comparison is complete.


## 13. Live roster schema and policy comparison (2027-01-02)

The live preview contains all five roster tables and all ten expected public RPCs from the two roster-branch migrations. The deployed definitions inspected match the migration source in the security-relevant logic: the roster editor helper, source-object helper, approval workflow, and redacted row-reader are present with fixed search paths. The preview's migration history uses the non-numeric version label roster_row_identity_redaction for the migration whose source file on the roster branch is numbered 0043_roster_row_identity_redaction.sql.

### Confirmed protections

- All five roster tables have RLS enabled.
- Authenticated users have SELECT grants on batches, files, events, and section_roster_editors. They do not have direct SELECT on roster_import_rows; the intended row-reader is get_roster_import_rows(uuid), which redacts student_number, existing_student_id, and match_override_reason for non-admin roster editors.
- No direct INSERT/UPDATE/DELETE/TRUNCATE table grants were found for anon or authenticated on the five roster tables.
- roster_import_events and roster_import_files have enabled before-update/delete immutability triggers.
- The educore-rosters bucket is private, PDF-only, and capped at 10 MiB. Its bucket-specific object policies permit authenticated SELECT and INSERT only through the roster object helper and draft-state check; no bucket-specific UPDATE or DELETE policy was found.
- The ten roster public RPCs inspected have fixed search_path values and are executable by authenticated, not anon. Each performs an explicit actor/permission check. This is a useful baseline, not a substitute for function-by-function adversarial tests.

### Issues requiring remediation or decision

1. **Roster editor grant authority:** set_section_roster_editor(uuid,uuid,boolean) is executable by authenticated and permits anyone with academics.manage to grant/revoke a section's roster editor. It writes to audit_logs. Confirm whether this is intentionally an Admin capability or should be Owner-only under the special-permission governance model. No change was made.
2. **Audit dependency:** set_section_roster_editor and all legacy grading RPCs write to audit_logs. Because audit_logs currently has TRUNCATE grants for anon/authenticated, roster editor grant/revoke history is not protected against truncation. Fix the audit table privileges before treating these events as durable evidence.
3. **Client-supplied file metadata:** attach_roster_import_file stores a browser-supplied SHA-256 and file size. The migration itself documents that the hash is client-computed and cannot be verified by the database. These fields are metadata, not trusted proof of file integrity. ECR source filing must use a server-verified checksum and size, or explicitly label client values unverified.
4. **Row event relation:** roster_import_events.row_id is not protected by a foreign key to roster_import_rows. This is not necessarily exploitable, but it weakens referential integrity and needs an intentional design decision before reusing the event pattern for ECR.
5. **Storage grants:** anon and authenticated have broad base INSERT/SELECT/UPDATE/DELETE privileges on storage.objects, with bucket access controlled by RLS policies. The bucket-specific roster policies are appropriately narrow in the inspected catalog, but every other permissive storage.objects policy must be reviewed before changing global storage grants.

### Reconciliation conclusion

The live preview has the roster schema and policies from the roster branch; this is not an absent-feature problem. The conflict is in migration lineage and numbering, not missing deployed roster objects. Preserve the roster migration effects as already deployed. Do not replay 0042 or the redaction migration into preview. When preparing a unified branch, assign new unique migration versions to any future changes and record the source migration lineage in comments/documentation; do not overwrite either branch's existing 0043 file.

### Next actions (still read-only until approval)

- Confirm whether roster editor delegation is Admin/academics.manage or Owner-only.
- Enumerate all storage.objects policies, not only roster-named policies, to assess cross-bucket exposure.
- Design a narrow audit_logs privilege remediation and negative tests for TRUNCATE, direct row mutation, and privileged writers.
- Reconcile the source branch's later 0033/0043/0044 migrations against the preview's actual catalog before any migration push.

No database writes, grants, function changes, Auth changes, migrations, merges, or deployments were performed during this review.


## 14. Full storage.objects policy inventory (2027-01-02)

The full live policy inventory for storage.objects contains exactly four policies:

- educore_rosters_storage_select — authenticated SELECT, scoped to educore-rosters and private.can_access_roster_object(name).
- educore_rosters_storage_insert — authenticated INSERT, scoped to the same helper and a draft PDF batch.
- educore_templates_storage_select — authenticated SELECT, scoped to educore-templates and the relevant school permissions.
- educore_templates_storage_insert — authenticated INSERT, scoped to educore-templates and templates.manage.

No anon storage.objects policy exists. No UPDATE or DELETE policy exists for either application bucket. RLS is enabled on storage.objects and is not forced. Although anon/authenticated have base table privileges for SELECT/INSERT/UPDATE/DELETE, the current policy inventory does not grant those roles a matching UPDATE/DELETE path, and anon has no matching policy at all. Do not weaken or globally revoke Supabase-managed storage grants without a tested Storage API compatibility plan.

**Storage conclusion:** the currently deployed roster bucket's RLS boundary is appropriately scoped in the inspected policy inventory. The ECR bucket should be separately provisioned with equally narrow school/batch/source-version checks, immutable object handling, server-verified metadata, and no public access. Do not repurpose educore-rosters or educore-templates.


## 15. SECURITY DEFINER review — first-pass authorization findings (2027-01-02)

A first-pass body review was performed against live definitions for the school-admin appointment, roster, enrollment, progression, section-transfer, roster-editor delegation, and legacy submission assertion functions. This is not yet a complete exploit test or approval to alter grants.

### Findings that require explicit follow-up

1. **Owner governance does not yet match the current design.** The live request/approval functions for school-admin appointment still use memberships.admin_appoint. The approval function correctly requires a different actor from the requester and a reason, but its permission source must be reconciled with the approved single-Owner model. Do not infer that the old permission is acceptable.
2. **Roster-editor delegation remains Admin-capable.** set_section_roster_editor checks academics.manage, then writes a grant/revoke audit row. This confirms the earlier authority question. No assumption was made that "go" answered Owner-only.
3. **Roster approval is a consequential write.** approve_roster_import checks academics.manage, locks the batch and section, validates row resolution and possible duplicates, then creates student identities/enrollments and writes immutable roster events. The approval permission must be reconciled with the intended registrar/Admin authority and separation of duties; it must not be conflated with the narrower adviser name-correction capability.
4. **Legacy submission assertion remains executable.** assert_teacher_offering_submission checks assessments.manage_assigned and private.is_assigned_teacher, but the helper's accepted assignment roles include observer unless explicitly filtered. This is a reason to keep the entire legacy grading RPC family retired and revoke the assertion at the approved Stage 6 gate, not reuse it for ECR.
5. **Enrollment/transfer/progression functions are broad academic write surfaces.** Several functions rely on academics.manage. Their school_id arguments are cross-checked against target student/section rows, and their writes are school-scoped, but role semantics must be checked against the Owner/Admin/Teacher governance model before carrying permissions forward.
6. **Search path review is not complete.** The reviewed roster and academic functions set explicit search_path values. Some older appointment and legacy functions use public, pg_temp without private; that is not by itself proof of a vulnerability, but all referenced objects and any unqualified names must be checked for shadowing and tenant-scope correctness.

### Audit log remediation design (proposal only)

The live ACL shows anon and authenticated each have SELECT, UPDATE, DELETE, TRUNCATE, TRIGGER, and REFERENCES on public.audit_logs. There is no INSERT grant for either client role. Authenticated's SELECT access is separately limited by RLS to audit.read; anon has no applicable read policy. The service_role and postgres roles have INSERT for privileged server-side writers.

A candidate least-privilege migration should:
- revoke all direct privileges from anon;
- revoke UPDATE, DELETE, TRUNCATE, TRIGGER, and REFERENCES from authenticated;
- retain authenticated SELECT only if the current audit.read product requirement remains; otherwise remove it too;
- preserve INSERT for the trusted server-side writer role(s) only after enumerating every actual writer and confirming its execution context;
- leave table ownership and postgres/service-role administrative capabilities unchanged unless a separate operator-access policy explicitly changes them;
- add catalog assertions and negative tests proving anon/authenticated cannot TRUNCATE, UPDATE, DELETE, or create triggers, while approved server-side audit writes still work and audit.read still returns only authorized school rows.

Do not blindly use REVOKE ALL on every role or remove service_role INSERT: that could break privileged audit writers. Do not treat a trigger alone as protection against TRUNCATE. Verify effective privileges, including inherited role memberships, after applying any future migration.

### Remaining review queue

The full live public SECURITY DEFINER inventory is recorded in the working inspection output. Remaining functions not yet body-reviewed include roster matching/section lookup, student creation, and any other exposed helper. Supabase advisor warnings remain review leads, not exploit conclusions.

No function definitions, grants, policies, data, migrations, Auth settings, or storage objects were changed during this review.


## 16. Static review of staged legacy-retirement migrations (2027-01-02)

The branch SQL for 0033, 0043, 0044, Stage 3A, Stage 4, and Stage 6 was inspected. This is a static review only; none of these migrations has been applied to the preview as part of this work.

### Findings

- **0033:** Revokes authenticated execution of revise_computed_result and adds an enrollment audit trigger for student_section_enrollments. It does not remediate audit_logs client TRUNCATE/UPDATE/DELETE grants. Its new trigger itself writes to audit_logs, so audit ACL remediation must preserve this privileged trigger write.
- **0043:** Adds platform-membership/profile visibility and role-change guards and audit triggers. It also writes to audit_logs. It does not implement the full single-Owner grant/revoke model; it protects platform roles and self-assignment of protected permissions. Do not treat it as completion of Owner governance.
- **0044:** Revokes direct score-entry/grading-rule table writes and submit_grade_batch execution, but intentionally leaves the other legacy grading RPCs available. This matches the approved staged retirement sequence only if Stage 3A, Stage 4, Stage 5 tests, and Stage 6 are completed in order.
- **Stage 3A:** Does not revoke RPC execution. It blocks direct writes/truncation to legacy grade tables through privileges and ALWAYS triggers, preserves ordinary report snapshot inserts while blocking official snapshots and mutation, and changes default privileges for future public tables. The default-privilege change is broad and must be reviewed for compatibility with future application tables and migrations before applying.
- **Stage 4:** Creates append-only legacy disposition and correction tables, with service_role-only execution for the named operator functions. It does not mutate source batch statuses. Its operator identity is validated against the active platform-super-admin role. Its read label is permission-scoped.
- **Stage 6:** Revokes execution of all five legacy submission/assertion/revision/review/publication functions, including assert_teacher_offering_submission. This is the final execution boundary and must not be moved earlier than the approved stage order.

### Important integration gap

The branch's Stage 3A freezes the legacy grading tables and report_snapshots, but does not fix public.audit_logs privileges. Therefore the audit TRUNCATE bypass remains unless a separate audit ACL migration is prepared and applied. That migration must account for the audit writers introduced by 0033 and 0043, plus the Stage 4 operator functions.

### Apply-readiness conclusion

The staged SQL broadly reflects the approved sequence, but it is not ready for preview application until:
1. migration lineage and version collisions are reconciled;
2. audit_logs ACL remediation and server-side writer compatibility are separately tested;
3. the broad default-privilege change in Stage 3A is assessed against actual app schema needs;
4. preview-only roster migration effects are preserved;
5. Stage 3A → Stage 4 → Stage 5 tests → Stage 6 order is enforced.

No SQL was executed against the preview and no database state was changed.


## 17. Audit writer and privilege dependency map (2027-01-02)

A second live catalog pass identified the actual deployed public.audit_logs writer functions and effective table privileges.

### Live writer map

The five deployed SECURITY DEFINER functions whose bodies insert into public.audit_logs are:

- publish_grade_submission(uuid)
- review_grade_submission(uuid,text,text)
- revise_computed_result(uuid,text,numeric,numeric,text,jsonb,jsonb,text,text)
- set_section_roster_editor(uuid,uuid,boolean)
- submit_grade_batch(uuid,uuid,jsonb)

All five are owned by postgres. Their writes execute under the function owner's privileges, not the caller's table INSERT grant. This is important because authenticated and anon currently have no direct INSERT grant. The deployed preview does not yet include the branch's 0033/0043 trigger writers; those will add private.audit_section_enrollment() and private.audit_access_change() when the relevant migrations are reconciled/applied. Stage 4 adds two more postgres-owned SECURITY DEFINER operator functions that write audit rows.

No direct application source use of audit_logs was found in the repository search; the only code references found were schema documentation and SQL migrations/tests. This does not prove no external operational process writes directly.

### Effective privileges observed

- anon: SELECT, UPDATE, DELETE, TRUNCATE, TRIGGER, REFERENCES; no INSERT.
- authenticated: SELECT, UPDATE, DELETE, TRUNCATE, TRIGGER, REFERENCES; no INSERT.
- service_role: SELECT, INSERT, UPDATE, DELETE, TRUNCATE, TRIGGER, REFERENCES.
- postgres owner: full privileges.
- audit_logs: RLS enabled, not forced; table owner is postgres.
- No role memberships were found for anon, authenticated, or service_role in the inspected catalog result.

The row-level UPDATE/DELETE trigger does not protect against TRUNCATE. TRIGGER and REFERENCES are also unnecessary client privileges and should not be granted to app roles.

### Candidate least-privilege target

The safest target, subject to an isolated compatibility test, is:
- anon: no privileges on audit_logs;
- authenticated: SELECT only, still filtered by the existing audit.read RLS policy;
- service_role: no direct table privileges unless a separately demonstrated server integration requires a specific grant;
- postgres owner: retain owner privileges for migrations and postgres-owned SECURITY DEFINER audit writers.

Do not add authenticated INSERT or restore the removed audit_logs_insert_member policy. Audit events must be produced through trusted server-side functions/triggers, not caller-supplied client rows. Do not rely on FORCE RLS as a substitute for removing TRUNCATE/UPDATE/DELETE grants.

### Required audit ACL regression tests

A dedicated SQL test should assert:
1. anon has no SELECT/INSERT/UPDATE/DELETE/TRUNCATE/TRIGGER/REFERENCES;
2. authenticated has SELECT but none of INSERT/UPDATE/DELETE/TRUNCATE/TRIGGER/REFERENCES;
3. service_role has no direct table privileges unless a separately documented direct writer is found;
4. PUBLIC has no effective table privileges;
5. the audit.read RLS policy remains present and scoped;
6. existing postgres-owned audit writers remain SECURITY DEFINER, postgres-owned, and callable only through their intended RPC execution grants;
7. trigger-based audit writers introduced by 0033/0043 still write successfully after ACL hardening;
8. Stage 4 disposition/correction RPCs can write audit rows through their postgres-owned SECURITY DEFINER boundary;
9. client attempts to UPDATE, DELETE, TRUNCATE, create triggers, or insert forged rows fail;
10. authorized audit readers can still read only permitted school rows.

The migration must not be applied until the full preview migration lineage is reconciled. This section is a review target, not an applied change.

## 18. Current branch/preview migration inventory reconciliation

The latest branch tree (d4eb088132f9d51d9799361997f4c6a3ce79eddb) contains numbered migrations 0001 through 0033, then 0043 and 0044, followed by timestamped Stage 3A/4/6 migrations. It does not contain the roster source migrations 0042_roster_import_drafts_and_approval.sql or 0043_roster_row_identity_redaction.sql.

The preview migration history observed earlier contains:
- 0030_protected_role_and_permission_boundaries
- 0031_school_admin_appointment_lifecycle
- 0032_restrict_rls_event_trigger_execution
- 0042_roster_import_drafts_and_approval
- nonnumeric roster_row_identity_redaction

Therefore:
- preview has roster migrations not present in this branch's migration directory;
- this branch's 0043 is hide_platform_owner_and_audit_role_changes, while roster source 0043 is roster_row_identity_redaction;
- branch 0033 is not listed in preview history;
- branch 0044 and the timestamped retirement migrations are not listed in preview history;
- migration tests 0037/0038/0039/0040/0042 exist in the branch, but corresponding migration files are absent from the branch tree where expected.

This is a divergent lineage, not a simple "preview is behind" case. The nonnumeric preview version roster_row_identity_redaction may represent the roster branch's 0043 SQL, but that mapping remains unverified until deployed function/policy/constraint definitions are compared with the exact source migration.

### Safe reconciliation path

1. Freeze migration application; do not push, reset, repair, or rename versions.
2. Export the complete live preview catalog for all tables, constraints, indexes, triggers, policies, functions, grants, storage buckets/policies, and migration history.
3. Compare roster source 0042/0043 against deployed preview objects by object definition and behavior, not version label alone.
4. Compare branch 0033, 0043, and 0044 against live definitions and existing history.
5. Build a new forward-only reconciliation plan using fresh, unused versions only after the state comparison is complete.
6. Run all migrations and SQL tests on a disposable clone or isolated local database first.
7. Apply to preview only after explicit approval; production remains separately gated.

No hosted database or repository migration files were changed by this inspection.


## 19. Live Owner, Admin appointment, and license-governance gap (2027-01-02)

A read-only catalog review examined schools, memberships, membership_roles, role_definitions, permissions, school-admin appointment tables, policies, and owner/license-named objects.

### Confirmed current schema

- schools has status but no ownership reference.
- school_memberships and membership_roles represent membership and role assignments; membership_roles has admin_appointment_id.
- role_definitions contains global school_admin and super_admin roles.
- There are no live school_ownership, owner_invitations, school_licenses, or other license/ownership tables in the inspected public catalog.
- No public/private table name matching license, ownership, or owner_invitation was found.
- Existing appointment records are represented by school_admin_appointments and append-only school_admin_appointment_events.
- School membership and role tables have RLS enabled but not FORCE RLS.

### Confirmed authorization mismatch

The live request_school_admin_appointment and approve_school_admin_appointment functions are SECURITY DEFINER and executable by authenticated users. Both use memberships.admin_appoint as their authorization check.

The current global school_admin role is assigned:
- school.manage
- memberships.manage
- memberships.admin_appoint

The current super_admin role is also assigned these permissions. Therefore the existing design permits an Admin with memberships.admin_appoint to request an Admin appointment, and a different authorized Admin can approve it. The two-person separation is a useful control, but it is not the approved Owner-only appointment model.

The membership_roles INSERT RLS policy excludes school_admin role assignment for ordinary clients, but the SECURITY DEFINER approval RPC inserts the role itself. The old RPC is therefore the effective grant path.

### Required governance redesign

Before any Owner/Admin governance migration:
1. Introduce a distinct school ownership record with one active Owner per school, independent of school_memberships and role_definitions.
2. Replace memberships.admin_appoint as the authority source with an Owner-only check against that ownership record.
3. Keep Owner invitation, acceptance, expiry, single-use, transfer, recovery, and audit flows separate from ordinary Admin role assignment.
4. Ensure an Owner may appoint/remove Admins, but an Admin cannot appoint another Admin or grant Owner/special permissions.
5. Preserve the old appointment history for audit; do not reinterpret old approved appointments as Owner invitations.
6. Define a safe conversion/bootstrap rule for existing schools before enforcing exactly one Owner.
7. Keep platform super-admin/support access separate from school ownership and avoid a generic super-admin bypass for school RPCs.

### License enforcement gap

The inspected live schema has schools.status but no separate school license table or license helper. A school status guard exists in branch 0043, but that is not equivalent to the approved reversible license suspension/revocation model. The future license design must distinguish school operational status from license status and ensure suspension blocks database, storage, and API access while preserving records.

### Status

This is a material governance gap, not a cosmetic schema omission. The current live preview does not implement the approved single-Owner model or explicit school-license model. No migration or role change was made. Owner bootstrap/conversion and the unresolved roster-editor delegation authority remain design blockers before a governance migration is drafted.


## 20. Exact roster migration source and deployed-history confirmation (2027-01-02)

The full roster source migrations were retrieved from branch feature/roster-intake-approval and compared at the schema/signature level with the live preview catalog.

### Exact preview migration history

The complete migration-history query returned exactly five rows:
- 20261228130840 — 0030_protected_role_and_permission_boundaries
- 20261228130848 — 0031_school_admin_appointment_lifecycle
- 20261228131552 — 0032_restrict_rls_event_trigger_execution
- 20261228171821 — 0042_roster_import_drafts_and_approval
- 20261229062037 — roster_row_identity_redaction

The deployed preview contains all ten expected public roster RPC signatures and all five roster tables. The table columns and constraints are consistent with the retrieved roster migration source. This establishes a strong schema/source match, but not byte-for-byte equality of every deployed function body, policy, trigger, and storage policy.

### Additional source-level findings

1. section_roster_editors uses (school_id, section_id, teacher_id) as its primary key and has no active/revoked status, effective dates, or immutable grant/revocation event record. set_section_roster_editor(..., false) deletes the grant row. A corresponding audit_logs row is inserted, but audit_logs currently has client TRUNCATE/UPDATE/DELETE privileges. This does not satisfy the long-term requirement to retain delegation history as durable append-only governance data.
2. roster_import_events.row_id is nullable and has no FK to roster_import_rows. It is possible to record a row-specific event with a nonexistent row ID unless RPC logic prevents it. Future event design should use a composite (school_id, batch_id, row_id) FK where appropriate, or explicitly distinguish batch-level events from row-level events.
3. roster_import_files.client_sha256 and file_size_bytes are accepted from the browser. The source migration explicitly states that the hash is client-computed and cannot be verified by the database. Treat these fields as client assertions, not trusted integrity metadata.
4. approve_roster_import performs the actual student identity creation/enrollment inside one transaction and checks school/section/year/grade/capacity/duplicate conditions. It is guarded by academics.manage. This is appropriate as an explicit Admin/registrar approval boundary only if that permission is intentionally retained for the role; it is distinct from adviser editing.
5. The adviser editing grant is not itself a grade permission. However, its grant/revoke authority is academics.manage, and the grant row is deleted on revocation. Both need reconciliation with the approved Owner-controlled special-permission model and durable audit requirements.
6. get_roster_import_rows redacts student number, existing student ID, and match override reason for non-Admin roster editors; direct authenticated SELECT on roster_import_rows is revoked. This is a useful separation to preserve.

### Reconciliation status

- Migration names and deployed object inventory align with the roster branch's 0042 and 0043 intent.
- The preview uses a timestamped version for the redaction migration, not the numeric filename version.
- The branch feature/accessible-school-workspace-design still has no roster migration source files, so its migration directory cannot recreate the preview from zero.
- Do not copy the roster migrations into the active branch and replay them: the active branch's own 0043 is already occupied by a different migration, and preview has already applied the roster schema under its existing history.
- A future forward-only reconciliation must preserve the deployed roster objects and use new, unused migration versions; it must not drop/recreate them merely to normalize filenames.

No migration, table, policy, function, storage object, or row was changed during this comparison.


## 21. Critical authorization-helper finding: platform super-admin bypass remains (2027-01-02)

A live definition review of private.has_permission, private.has_school_membership, private.is_assigned_teacher, and private.is_super_admin found a broad platform-role bypass.

### Confirmed behavior

- private.is_super_admin() returns true when the authenticated profile has an active platform role assignment through any active school membership. It does not require the platform role assignment to be scoped to the target school.
- private.has_permission(school_id, permission_code) returns true immediately when private.is_super_admin() is true, before checking the requested school membership or permission.
- private.has_school_membership(school_id) similarly returns true for a platform super-admin without a target-school membership.
- private.is_assigned_teacher(school_id, offering_id) similarly returns true for a platform super-admin without checking assignment to that offering.

All four are SECURITY DEFINER functions owned by postgres, with fixed search_path values, and authenticated can execute them. Fixed search_path is good hardening, but it does not correct the authorization semantics.

### Why this is a blocker

The approved governance direction explicitly separates platform support/operator access from school permissions and rejects a generic super-admin bypass for school RPCs. The live helper semantics violate that direction. Any RLS policy or SECURITY DEFINER RPC that trusts these helpers can inherit the bypass, including school data visibility, membership checks, and teacher-assignment checks.

The current 0030/0043 platform role visibility/assignment protections do not remove this bypass from the core helper functions.

### Required redesign

1. Remove platform-role short-circuits from school-scoped helpers. Every school-scoped authorization must prove active membership or an explicit, narrowly scoped, audited, time-bounded support grant/case.
2. Keep platform operator capabilities in separate functions that require an active support case, permitted action, school scope, purpose/reason, expiry, and audit event.
3. Ensure teacher assignment helpers never treat platform support as an assigned teacher.
4. Audit all RLS policies and SECURITY DEFINER RPCs that call these helpers; do not assume changing the helper alone is sufficient without checking intentional platform operations.
5. Add cross-school negative tests: a platform operator without school membership must not read school data, modify membership, file/revise/verify grades, approve rosters, or access school storage.
6. Add explicit positive tests for case-bound support operations and expiry/revocation.

### Status

This is a high-severity design mismatch and a blocker for relying on the preview authorization model. No function or policy was changed. Do not apply a quick helper patch until dependent RLS policies, RPCs, and legitimate platform workflows have been inventoried and tested.


## 22. Authorization bypass dependency blast radius (2027-01-02)

The catalog dependency scan measured the scope of the platform super-admin bypass.

- 121 policies exist across public and storage schemas in the inspected policy inventory.
- 102 policies reference private.has_permission().
- 18 policies directly call private.is_super_admin().
- The four core helpers (has_permission, has_school_membership, is_assigned_teacher, is_super_admin) are executable by authenticated and not anon.

The 18 direct-bypass policies include:
- audit_logs read;
- curricula and curriculum_versions writes;
- grading_policies writes;
- membership_roles insert/update;
- permissions management;
- profile insert/select/update;
- role_definitions insert/update;
- role_permissions insert/delete;
- school creation.

The 102 policies using has_permission span academic periods, assessments/scores, audit logs, class offerings, computed results, configuration/grading records, student and guardian data, membership/roles, roster events, school administration, enrollments, teacher assignments, report snapshots, templates, and storage paths.

### Implication

A one-line change to private.has_permission is not a safe complete fix. It could close the platform bypass for many policies, but the direct is_super_admin policies remain separate. Conversely, changing is_super_admin to false would disable legitimate platform operations and may create confusing partial behavior.

The correct remediation must classify every affected policy and SECURITY DEFINER RPC into:
1. ordinary school-scoped actor permissions;
2. Owner-only governance actions;
3. platform administration actions that are not school data access;
4. case-bound support access with explicit school scope and expiry.

Then replace broad bypasses with explicit, narrow authorization predicates and regression tests. Platform support must not be represented as a synthetic school membership or teacher assignment.

### Required test matrix

At minimum, test an ordinary teacher, adviser, Admin, Owner, platform operator without school membership, platform operator with an active support case, expired/revoked support case, and unrelated-school member. For each actor, test school reads, school writes, membership/role changes, roster operations, grade submission/revision/verification/release, storage read/write, and audit access.

No policy or helper was changed during this scan.


## 23. Transitive authorization matrix and policy classification (2027-01-02)

A second catalog pass included secondary helper functions, not only direct policy references.

### Exact policy counts

The preview has 121 policies total across public and storage schemas. Of these:
- 102 directly call private.has_permission().
- 18 directly call private.is_super_admin(); 14 of these also call has_permission().
- 19 directly call private.is_assigned_teacher().
- 8 directly call private.has_school_membership().
- 4 directly call private.is_section_adviser().
- 2 directly call private.can_edit_section_roster().
- 1 directly calls private.is_staff_linked_to_student().
- 116 policies call at least one of these target helpers.

These are overlapping counts, not additive totals. Five policies do not directly call any of the listed target helpers; they still require ordinary policy review, but are outside this particular helper-bypass dependency set.

### Transitive helper findings

- private.is_section_adviser() independently returns true for private.is_super_admin(), before checking actual adviser membership. This is a separate super-admin bypass, not merely a call through has_permission().
- private.is_staff_linked_to_student() calls is_assigned_teacher() and is_section_adviser(), so it inherits both assignment and direct super-admin behavior.
- private.can_edit_section_roster() calls has_permission('academics.manage') or checks a current adviser grant. The first branch inherits the broad has_permission bypass; the adviser branch itself verifies current section adviser, active teacher profile, active membership dates, and active profile.
- private.is_authorized_guardian() and private.is_student_self() use direct identity/relationship checks and do not grant platform-super-admin access. Preserve these as distinct self/guardian access paths.

### Policy family classification for replacement design

The policy inventory covers these functional families:

1. **School structure and academic setup:** academic_periods, grade_levels, learning_areas, school_years, sections, class_offerings, curricula, curriculum_versions.
2. **Teacher assessment and result records:** assessment_items, assessment_scores, computed_results, configuration_assignments, report_snapshots, result_revisions, grade_submission_batches, grade_submission_events.
3. **Learner and family data:** student_profiles, student_identifiers, student_section_enrollments, student_subject_enrollments, student_guardians, guardian_profiles.
4. **Staff and school membership:** teacher_profiles, teacher_assignments, school_memberships, membership_roles, role_definitions, role_permissions, permissions, profiles, schools.
5. **Roster intake and school operations:** roster_import_events, school_admin_appointments, school_admin_appointment_events, school_announcements, school_chat_messages, school_report_formats.
6. **Legacy grading/template configuration:** grading_policies, grading_configurations, grading_configuration_versions, grading_config_approvals, Excel template tables and interpretation mappings. These need both authorization correction and product retirement/read-only review; do not preserve old grading workflows merely because policies exist.
7. **File/storage:** storage.objects policies for school templates and roster files; keep object access independently constrained by bucket, school, batch, source version, and active authority.

### Replacement matrix rules

The target design should use separate predicates rather than one overloaded universal permission helper:

- **School member read:** active membership in the exact target school, effective dates, active profile, and a read permission or explicit record relationship.
- **School admin write:** active membership in the exact school plus the relevant school permission. Platform operator status alone must never satisfy it.
- **Owner governance:** explicit active owner record for that school; no role-permission alias and no Admin fallback.
- **Assigned teacher:** active membership + active teacher profile + active effective-dated assignment to the exact offering. Observer roles must not satisfy submission/edit rights.
- **Adviser access:** active membership + active teacher profile + current adviser assignment to the exact section; no platform super-admin short-circuit.
- **Adviser roster editing:** the adviser path or a separately granted, time-bounded, auditable roster-edit permission, subject to the still-unresolved decision on who may grant/revoke it.
- **Student/guardian self-access:** retain explicit identity and active relationship checks; no global operator bypass.
- **Platform operations:** separate platform-scope predicates for non-school infrastructure administration.
- **Support access:** case-bound, reasoned, purpose-limited, school-scoped, time-limited grant; support read/write permissions must be explicit per action and auditable.

### Migration sequencing implication

Do not change core helper definitions until all 116 policies and dependent SECURITY DEFINER functions have been classified. Replace direct super-admin policies and transitive helper shortcuts in the same tested authorization release. The 5 policies outside the target helper set still require a separate ordinary policy review before the overall security audit can be marked complete.

No helper, policy, function, role, or database row was modified during this work.


## 24. Teacher assignment authority gap: observer is currently treated as assigned teacher (2027-01-02)

The live private.is_assigned_teacher(school_id, offering_id) implementation checks:
- active profile;
- active, effective-dated school membership;
- active teacher profile;
- primary_teacher_id match OR any active, effective-dated teacher_assignments row for the offering.

It does not inspect teacher_assignments.assignment_role.

The live assignment_role CHECK constraint permits:
- primary
- co_teacher
- substitute
- observer

Therefore an observer assignment currently satisfies is_assigned_teacher() in the same way as a co-teacher or substitute. Any RLS policy or SECURITY DEFINER RPC that uses this helper for write authority may allow an observer to edit/submit, depending on its other permission checks.

No teacher_assignments rows were returned by the current preview data query, so this is a schema/logic vulnerability finding, not evidence of a currently assigned observer account exploiting it.

### Required design correction

Do not use one boolean "is assigned teacher" helper for both read visibility and write authority. Split the concepts:
- assigned_staff_can_read_offering: active membership/profile/teacher profile and an active primary/co-teacher/substitute/observer relationship, with role-specific data visibility rules;
- can_edit_assigned_assessment: active primary/co-teacher only unless explicit subject-specific delegation says otherwise;
- can_file_ecr_for_offering: active primary/co-teacher plus active, in-date substitute (approved product decision); observer excluded;
- can_verify_ecr: separate explicit verification capability and actor-separation rule; submitter/editor cannot verify own work;
- can_release_grades: separate Owner-authorized release permission, not implied by assignment.

The exact set of read capabilities for observer should be specified separately from write rights. Do not silently grant observers full student-grade access merely because they are attached to an offering.

### Required regression tests

For each role (primary, co_teacher, substitute, observer), test before/after effective dates, inactive teacher profile, inactive membership, cross-school offering, and a platform operator without school membership. Verify read, assessment edit, ECR file, ECR verify, grade revision, and release as separate actions.

No assignment row, helper, policy, or database object was changed.


## 25. Direct super-admin policy disposition matrix (2027-01-02)

The 18 direct is_super_admin policy references were reviewed by action and data domain. Fourteen overlap a has_permission check; four policies use the super-admin predicate as a standalone grant.

| Policy area | Current broad bypass | Intended replacement boundary |
|---|---|---|
| audit_logs SELECT | platform super-admin can read all audit rows | school audit.read for exact school; support case may grant only scoped audit read |
| curricula / curriculum_versions INSERT, UPDATE | platform super-admin can modify school-scoped curriculum records | school-specific rows require exact-school academics permission; global catalog maintenance must use a distinct platform catalog operation and global-row predicate |
| grading_policies INSERT, UPDATE | platform super-admin can manage school grading policy rows | legacy grading engine is being retired; preserve history read-only, do not carry forward write permission |
| membership_roles INSERT, UPDATE | platform super-admin can grant/update non-school_admin roles across schools | Owner-controlled special permissions; ordinary Admin may manage only explicitly delegated ordinary teacher assignments, never Admin/Owner or protected permissions |
| permissions ALL | platform super-admin can manage global permission catalog | platform-only catalog maintenance through a separate platform operator path; no school-scoped policy bypass |
| profiles INSERT | user can insert own profile; platform super-admin can insert arbitrary profiles | self-onboarding remains narrowly constrained; operator-created profile requires an explicit provisioning action, not general RLS bypass |
| profiles SELECT | platform super-admin can read all profiles | self-read; exact-school membership/audit permission for school-linked profiles; support access case-bound and purpose-limited |
| profiles UPDATE | user can update own profile; platform super-admin can update arbitrary profiles | self-edit only safe profile fields; privileged profile changes through separate audited platform workflow |
| role_definitions INSERT, UPDATE | platform super-admin can modify role definitions | school custom roles require Owner-authorized scoped permission assignment and protected-permission exclusion; global/system role catalog remains platform-only |
| role_permissions INSERT, DELETE | platform super-admin can assign/remove role permissions | school-specific custom roles require Owner authorization; protected permissions cannot be delegated; global role mappings platform-only |
| schools INSERT | platform super-admin can provision schools | retain as explicit platform school-provisioning operation, with actor/reason/audit and license bootstrap; do not expose as a general school access bypass |

### Important distinction

Not every platform operation should disappear. Platform provisioning and global catalog maintenance are legitimate platform functions. They must be implemented as explicit platform operations with narrow input validation and audit, rather than allowing platform status to satisfy arbitrary school RLS predicates.

For school-level rows, support/operator status alone must not grant access. Case-bound support access remains separate from platform provisioning and should be read-only by default unless a case explicitly authorizes a narrowly scoped write action.

### Role-definition and permission safety

The current policy guards protected permission codes in role_permissions, but the direct super-admin OR bypass sits outside those school-level constraints. The replacement must enforce protected permission restrictions for every actor path, including platform workflows. Owner authorization must not permit delegating platform-only or protected system permissions.

No RLS policy or role assignment was changed during this review.


### Additional transitive roster/storage policies (clarification to the 116-policy count)

A follow-up examined the five policies that did not directly reference one of the seven target helpers. Four of those five call wrapper functions that ultimately reach the same authorization chain:

- roster_import_files SELECT → private.can_edit_roster_batch() → private.can_edit_section_roster() → private.has_permission();
- roster_import_rows SELECT → same wrapper chain;
- educore_rosters_storage SELECT → private.can_access_roster_object() → private.can_edit_section_roster() → private.has_permission();
- educore_rosters_storage INSERT → same storage helper chain, plus draft/source-kind checks.

The remaining policy, permissions_select_authenticated, grants authenticated users SELECT on the permission catalog using a literal true predicate. This is a global reference catalog read and does not itself grant school access or permission assignment.

Therefore, 120 of 121 public/storage policies are directly or transitively connected to the reviewed authorization helper chain. One policy is a global permission-catalog read and remains subject to ordinary exposure review, not the school-membership bypass remediation.

This supersedes any interpretation that the five non-direct-reference policies are all independent of the bypass.


## 26. SECURITY DEFINER RPC dependency and execution matrix (2027-01-02)

A targeted live catalog scan found 29 SECURITY DEFINER routines connected to the school authorization helper chain:
- 21 public functions;
- 8 private helper functions;
- all 29 currently report EXECUTE privilege for authenticated.

### Public RPC/function families

| Family | Functions | Required treatment |
|---|---|---|
| School Admin appointments | request_school_admin_appointment, approve_school_admin_appointment | Replace old memberships.admin_appoint checks with Owner-only appointment authority; preserve old appointment records/events as history |
| Roster import | create_roster_import, attach_roster_import_file, update_roster_import_row, roster_import_matches, submit_roster_import, cancel_roster_import, approve_roster_import, get_roster_import_rows, my_roster_sections | Preserve useful roster workflow, but replace inherited broad bypass, enforce durable delegation events, server-verified file metadata, and explicit registrar approval authority |
| Roster delegation | set_section_roster_editor | Must follow unresolved Owner/Admin delegation decision; preserve revocation history rather than delete-only grant |
| Student/section lifecycle | create_student_enrollment, assign_existing_student_to_section, transfer_student_section, record_student_progression | Keep explicit school scope, reason/audit requirements, and effective-dated authority; platform support must not pass school permission checks |
| Legacy grading | assert_teacher_offering_submission, submit_grade_batch, revise_computed_result, review_grade_submission, publish_grade_submission | Retire/revoke according to approved sequence; never treat helper hardening as a reason to revive the legacy grading engine |
| Private authorization helpers | has_permission, has_school_membership, is_assigned_teacher, is_section_adviser, is_staff_linked_to_student, can_edit_section_roster, can_edit_roster_batch, can_access_roster_object | Rebuild as narrow composable checks; keep internal helpers unavailable to arbitrary API callers where possible without breaking RLS/policy execution |

### Important execution note

The public functions are not safe merely because their bodies contain explicit auth.uid() checks. Several call the compromised helper functions, so their authorization decision inherits the bypass. Likewise, private helper functions being SECURITY DEFINER and authenticated-executable does not mean they should be blindly revoked: RLS policies and other functions depend on their execution privileges. The replacement must first map call paths, then adjust grants with tests.

### Legacy grading status

The four live legacy grading RPCs (submit_grade_batch, revise_computed_result, review_grade_submission, publish_grade_submission) remain SECURITY DEFINER and authenticated-executable in preview. The separate assertion helper is also authenticated-executable. This remains a retirement blocker and must be resolved in the approved Stage 3A → Stage 4 → Stage 5 tests → Stage 6 sequence after migration lineage reconciliation.

No function definition, EXECUTE grant, policy, or row was changed during this scan.


## 27. Platform super-admin role is attached through a school membership (2027-01-02)

The live role model confirms that the platform super_admin role is a global role definition (school_id is NULL, is_platform_role=true, is_system_role=true), but its assignment is stored in membership_roles, which requires a non-null school_id and a school_memberships foreign key.

The current super_admin role is mapped to 19 permission codes, including school-scoped permissions such as academics.manage, audit.read, grading.approve, memberships.admin_appoint, memberships.manage, policies.manage, results.read_school, results.revise, roles.manage, school.manage, student identifier permissions, and templates.manage, as well as platform.manage.

This explains the broad behavior in private.is_super_admin(): platform identity is inferred from a role assignment attached to any active school membership. The helper then elevates that identity across other schools.

### Required model separation

- Platform operator identity and platform capabilities must be stored independently from school membership and school role assignments.
- A platform role must not be a source of school-scoped permission codes.
- Remove school-level permissions from platform operator role mappings; preserve only platform-specific capabilities.
- School membership roles must remain tenant-scoped and cannot confer cross-school authority.
- Platform school provisioning/global catalog operations must use platform-specific RPCs with explicit action, target scope, actor audit, and reason.
- Support access must require a separate case grant; being a platform operator does not create implicit access to school records.
- Existing platform role assignments require an explicit migration/conversion and owner/platform-governed approval path; do not silently detach accounts or infer their school ownership.

This is an architectural model flaw, not just an RLS predicate flaw. It must be corrected alongside the helper and policy replacement, with tests proving platform operator identity does not imply school membership, teacher assignment, or school permission.

No role definition, role mapping, membership, or permission was changed.


### Existing platform-role conversion scope (aggregate only)

The preview currently has two active super_admin role assignments, attached to two distinct profiles and two memberships in one school. No profile names, emails, or identifiers were retrieved for this count.

This is a small, explicit conversion set for preview planning, but it must not be used to infer production counts. Before migration, platform ownership/authorization must be confirmed through the approved platform governance process; do not automatically convert every current super_admin into a support operator or school Owner.


### Preview school/Admin bootstrap facts (aggregate only)

The current preview contains:
- 2 active schools;
- 2 active school_admin role assignments, one in each school, held by 2 distinct profiles;
- 2 school_admin appointment rows in appointed status;
- 5 active school memberships total.

This gives the preview migration a simple initial candidate set (one current Admin per school), but it does not authorize automatic Owner conversion. Each school's intended Owner must be explicitly confirmed, invited/accepted or appointed through a one-time controlled bootstrap, and recorded in the new ownership table. Production may have a different population and requires its own inventory.


## 28. School Admin currently holds protected governance permissions (2027-01-02)

The live role-permission catalog shows the global school_admin role currently includes:
- memberships.admin_appoint (protected);
- memberships.manage (protected);
- roles.manage (protected);
alongside school academic, policy, audit, LRN, and template permissions.

The current RLS policies then use these permissions to allow Admins to manage membership roles and school custom role definitions/permission mappings, while excluding school_admin and platform roles and blocking protected permission codes from custom role mappings.

### Conflict with approved governance

The approved model is stricter:
- only the Owner appoints/removes Admins;
- only the Owner grants/removes special school permissions (including Coordinator, grade release, and grade correction);
- Admins cannot grant Admin or Owner;
- ordinary teacher-role assignment and roster/academic administration are distinct from special governance.

Therefore, the current school_admin permission set is not aligned with the target governance model. Protected status in the permissions catalog does not make a permission Owner-only if the school_admin role itself holds it.

### Required replacement

1. Remove memberships.admin_appoint from school_admin and retire the old two-person Admin appointment RPC path after preserving history.
2. Remove broad memberships.manage from ordinary Admin; replace it with narrowly scoped teacher-membership lifecycle actions that cannot alter Admin/Owner or special grants.
3. Remove roles.manage from ordinary Admin; custom role and permission assignment must be Owner-controlled, with protected/platform permission codes excluded.
4. Keep school academic administration permissions (academics.manage, audit.read, etc.) only where consistent with the approved role model.
5. Add tests proving Admin cannot appoint/remove Admin, grant Coordinator/grade release/grade correction, edit role permission mappings, or change Owner, while permitted teacher operations still work.

No role mapping or permission was changed.


## 29. Proposed authorization contract set (design only; no migration drafted)

The following contracts are proposed to replace overloaded helpers. These names are illustrative until schema/RPC design approval.

### School identity and membership
- is_active_school_member(school_id): true only for auth.uid() with an active profile and active, effective-dated membership in exactly that school. Never checks platform roles.
- has_school_permission(school_id, permission_code): requires is_active_school_member plus a role/explicit grant effective in that same school. Reject platform-only and protected permissions from ordinary school role mappings.
- is_school_owner(school_id): true only for the single active owner record in the distinct school_ownership table. Must not infer Owner from school_admin or super_admin.

### Teaching and learner relationships
- is_assigned_staff_for_read(school_id, offering_id): active school membership, active teacher profile, and an effective-dated primary/co-teacher/substitute/observer relationship; returned data remains field- and purpose-scoped.
- can_edit_assigned_assessment(school_id, offering_id): primary/co-teacher only by default; substitute edit capability requires explicit policy; observer never edits.
- is_current_section_adviser(school_id, section_id): active school membership, active teacher profile, current adviser link; no platform shortcut.
- can_file_ecr(school_id, offering_id): active primary/co-teacher or active, in-date substitute assigned to the offering; observer excluded.
- can_verify_ecr(submission_id): separate verifier capability, with database-enforced actor separation from submitter/editor and three-person exception correction.
- can_release_school_grades(school_id, release_scope): explicit Owner-authorized grade-release grant, not implied by Admin or teacher role.

### Governance and platform operations
- can_manage_teacher_membership(school_id, target_membership_id, action): narrow teacher-only membership lifecycle; cannot touch Admin, Owner, protected grants, or historical audit records.
- can_manage_school_roles(school_id): Owner-only for custom role/permission mapping and special permissions.
- can_manage_school_admins(school_id): Owner-only appointment/removal path.
- has_platform_capability(capability_code): platform identity and platform capability only; never returns a school permission.
- has_active_support_grant(school_id, action_code): requires active support case, explicit school scope, permitted action, purpose/reason, expiry, and non-revoked grant. Default read-only.

### Cross-cutting requirements
- Every function derives actor from auth.uid(); never trust a caller-supplied actor ID.
- Every school predicate validates the supplied school_id against the row and all referenced parent records.
- Every write RPC validates state transition, effective dates, actor separation, and reason where required.
- Security-definer functions use fixed search_path, fully qualified object references, minimum EXECUTE grants, and no generic platform bypass.
- Audit events are written through trusted append-only server-side paths; client roles cannot mutate or truncate audit history.
- Storage policies independently validate bucket, school, batch, source version, status, and the relevant action permission.
- License state is a separate gate applied to school database, storage, and API access; platform recovery/support actions are explicit exceptions with separate audit.

### Unresolved authority input

The exact authority to grant/revoke adviser roster editing remains unresolved. Keep the helper contract as a separate capability until the user explicitly decides whether the Owner alone or an Admin with a delegated capability may grant it. Do not use broad academics.manage as a substitute.


## 30. Systemic public-table ACL exposure and Stage 3A coverage gap (2027-01-02)

A catalog-wide effective-privilege scan covered all 52 ordinary tables in public.

### Current effective privileges

All 52 tables have RLS enabled, but none has FORCE ROW LEVEL SECURITY.

Across those 52 tables, the anon role has effective privileges on:
- SELECT: 44 tables
- INSERT: 39 tables
- UPDATE: 41 tables
- DELETE: 41 tables
- TRUNCATE: 44 tables
- TRIGGER: 44 tables
- REFERENCES: 44 tables

The authenticated role has:
- SELECT: 51 tables
- INSERT: 39 tables
- UPDATE: 41 tables
- DELETE: 41 tables
- TRUNCATE: 44 tables
- TRIGGER: 44 tables
- REFERENCES: 44 tables

These are effective SQL table privileges, not proof that all operations are exposed through PostgREST. RLS still filters row-level operations where applicable. However, TRUNCATE is not governed by RLS, and the broad grants are unnecessary for application roles. The same issue affects sensitive school membership, role, audit, student, grade, and enrollment tables.

### Default privilege root cause

The current public-schema default ACL grants blanket table privileges (including TRUNCATE, TRIGGER, REFERENCES, and MAINTAIN) to anon, authenticated, and service_role for tables created by both postgres and supabase_admin. Function defaults also grant EXECUTE to anon, authenticated, and service_role.

The schema grants USAGE but not CREATE to anon/authenticated, which limits object creation in public; it does not neutralize table TRUNCATE privileges.

### Stage 3A migration review

The staged Stage 3A migration:
- revokes INSERT/UPDATE/DELETE/TRUNCATE from the ten named legacy grading tables;
- adds ALWAYS write/truncate-blocking triggers to those tables;
- freezes report_snapshots mutation and official creation/promotion;
- changes future default table privileges for objects created by postgres only, then grants SELECT to anon/authenticated/service_role.

It does NOT:
- remediate existing broad table grants on the other current public tables;
- revoke TRIGGER, REFERENCES, or MAINTAIN from existing app roles;
- change default privileges for objects created by supabase_admin;
- remediate audit_logs or school_memberships/role tables as a general ACL issue;
- remove existing anon/authenticated EXECUTE from all SECURITY DEFINER functions.

Stage 3A is not a general security ACL migration. Its targeted legacy freeze is useful but cannot be treated as closing this systemic exposure.

### Required dedicated ACL remediation

Create a separate, reviewed migration after the migration lineage is reconciled:
1. Inventory each public table and the exact CRUD operations the application requires.
2. Revoke TRUNCATE, TRIGGER, REFERENCES, and MAINTAIN from anon/authenticated on all application tables; explicitly preserve only trusted owners/administrative roles.
3. Remove anon privileges from private school data tables; grant anon only the minimum SELECT required for explicitly public school pages, if any.
4. Grant authenticated SELECT/INSERT/UPDATE/DELETE per table only where a matching RLS policy and product workflow require it. Do not blanket revoke CRUD from all tables without a compatibility matrix.
5. Review service_role separately; it bypasses RLS by design and should not be treated as a browser role.
6. Change default ACLs for both postgres and supabase_admin table owners, and function EXECUTE defaults, so new objects do not reintroduce blanket grants.
7. Enumerate and preserve trusted trigger/RPC writer execution paths, especially audit_logs writers.
8. Add catalog tests for current grants and default ACLs, plus negative operation tests and application CRUD compatibility tests.
9. Recheck all 52 current tables after migration and ensure no unintended public exposure.

This ACL remediation is independent from, and must be coordinated with, the school authorization-helper replacement. Do not apply Stage 3A or a blanket ACL change to preview until the branch/live migration lineage is reconciled and the exact application grant matrix is tested.

No ACL, default privilege, RLS setting, or table was changed during this inspection.


### Function EXECUTE default clarification

The live public schema currently contains 23 public functions:
- 22 are SECURITY DEFINER;
- 21 SECURITY DEFINER functions are executable by authenticated;
- 0 public functions are currently executable by anon;
- all 22 SECURITY DEFINER functions are executable by service_role.

Although the current function ACLs do not grant anon EXECUTE on these existing public functions, the default ACL for functions created by postgres and supabase_admin still includes EXECUTE for anon, authenticated, and service_role. Future functions can therefore inherit a broader default than intended unless function default privileges are corrected and each new RPC receives explicit grants.

The dedicated ACL migration must treat table privileges and function EXECUTE as separate matrices. Do not assume fixing table defaults also secures function defaults.


### RLS policy alignment and risk qualification

The per-table policy/grant matrix shows:
- all 52 public tables have RLS enabled;
- no public table has FORCE ROW LEVEL SECURITY;
- no public-table RLS policy is assigned to anon or PUBLIC; anon row-level access is therefore denied by RLS even where table-level CRUD grants exist;
- authenticated has at least one policy on 51 of 52 tables;
- 44 tables still grant anon and authenticated TRUNCATE, and RLS cannot filter or block TRUNCATE;
- authenticated has UPDATE/DELETE grants on 41 tables and INSERT grants on 39, while RLS policy commands determine which row-level operations are allowed.

This distinction matters: the catalog finding is not evidence that anonymous users can read all rows through the REST API. It is evidence that the SQL ACL grants far more power than the row-policy design intends, especially for non-RLS operations such as TRUNCATE. Revoke the non-RLS privileges regardless of whether the current PostgREST surface exposes them directly.


## 31. Current public SECURITY DEFINER search_path baseline (2027-01-02)

The full live public SECURITY DEFINER inventory contains 22 functions:
- all 22 are owned by postgres;
- all 22 have an explicit fixed search_path in function configuration;
- 21 are executable by authenticated;
- none are executable by anon;
- the remaining function, rls_auto_enable(), is an internal event-trigger function and is not executable by authenticated.

This is a positive hardening baseline: no public SECURITY DEFINER function was found with an unset search_path in this inventory. Several older functions use search_path public, pg_temp rather than public, private, pg_temp; this is not automatically unsafe because calls to private helpers are schema-qualified, but their bodies still require review for unqualified object references and temp-object shadowing.

The primary authorization risk is semantic overreach in helper predicates and excessive execution/grant scope, not an observed unset search_path. Preserve fixed search_path as a non-negotiable invariant in replacement functions.


## 32. Critical privilege escalation: Admin can assign the protected Principal role (2027-01-02)

The live role catalog and membership_roles RLS policy combine into a direct special-permission grant path.

### Exact chain

1. The global school_admin role has the protected memberships.manage permission.
2. The membership_roles_insert_admin policy allows an actor with memberships.manage to insert a role assignment when the target role:
   - is not role_key = school_admin;
   - is not a platform role;
   - has school_id NULL or matching the target school.
3. The policy does not reject is_system_role = true.
4. The global principal role is a system role, is not a platform role, and has school_id NULL.
5. The principal role carries the protected results.finalize and results.revise permissions.

Therefore a school Admin can satisfy the current RLS predicate and assign the global Principal role to another membership, thereby granting protected grade-finalization and grade-revision capabilities. The same policy can assign other global system roles as well, though Principal is the critical privilege escalation identified here.

### Why the existing protected-permission guard does not stop this

The role_permissions policies prevent a school role manager from inserting/deleting permission mappings where permissions.is_protected = true. However, the Principal role already contains those protected mappings. The membership_roles policy does not inspect the target role's permission set or exclude protected system roles. It therefore bypasses the intended protection by assigning an existing role rather than editing its permissions.

### Required correction

- Ordinary Admin must not be able to assign any system role carrying protected permissions.
- Owner-only special permissions must be granted through explicit Owner-controlled grant records/RPCs, not by assigning a broad role.
- Separate ordinary role assignment from protected capability grants.
- Add database-level checks that reject any membership role assignment whose effective permission set includes Owner-only/protected permissions unless the actor is the Owner and the target capability is explicitly grantable.
- Remove memberships.manage from school_admin and replace with narrow teacher membership operations.
- Ensure role assignment policy checks both role flags and effective permission contents; do not rely only on role_key exclusions.
- Add a negative test: authenticated Admin with memberships.manage attempts to assign Principal to another active school member; operation must fail.
- Add positive tests for Owner-authorized special permission grants and ordinary Teacher/Adviser assignment, while confirming protected capabilities remain absent.

This is a confirmed authorization path from the deployed policy and role data. No role was assigned and no database change was made.


### Current preview assignment state (aggregate only)

The current preview membership_roles data contains active school_admin and super_admin assignments only. No principal role assignment was found in the current preview data. This means the privilege-escalation path is presently permitted by policy but was not observed as already used in preview. This aggregate observation does not establish production state.


## 33. Current protected-permission catalog and target semantics (2027-01-02)

The live permissions table currently marks six codes as protected:

| Permission | Current description | Current platform-only flag |
|---|---|---|
| memberships.admin_appoint | Request/approve protected Admin appointments using two-person workflow | false |
| memberships.manage | Manage staff memberships and role assignments within a school | false |
| platform.manage | Manage global schools, platform roles, and global baseline catalogs | true |
| results.finalize | Finalize period grade results for assigned classes | false |
| results.revise | Authorize post-finalization grade revisions with audit reason | false |
| roles.manage | Create/edit school-scoped custom roles | false |

The existing metadata is insufficient for the target governance model because "protected" does not encode who may grant the capability (Owner, Admin, platform operator) or whether it is a direct action, delegated capability, or historical legacy permission.

### Target semantic split

- Platform-only: platform.manage remains outside all school role assignments and is never Owner-grantable.
- Owner-only governance: Admin appointment/removal, Owner transfer, special-permission grants, and school role/permission mapping.
- Delegated ordinary administration: narrowly scoped Teacher membership operations, only if explicitly delegated and never affecting Admin/Owner/special permissions.
- Grade correction: separate authorize/edit/verify actors, reason, immutable correction record, and lock semantics.
- Grade release: explicit Owner or Owner-authorized release capability, distinct from generic results.finalize unless the final schema deliberately maps them together.
- Legacy results.finalize/results.revise: do not reuse the old broad semantics automatically; map them to the new ECR verification, consolidation, correction, and release workflow only after reviewing every dependent RPC and UI.

The Principal role's current protected results.finalize/results.revise mappings demonstrate why assigning an existing role must be evaluated against its effective permissions, not only role_key and platform flag.

No permission metadata or role mapping was changed.


## 34. Admin can deactivate other memberships through direct RLS update (2027-01-02)

The live school_memberships table has these relevant policies:
- INSERT: private.has_permission(school_id, 'memberships.manage');
- UPDATE: USING and WITH CHECK both require private.has_permission(school_id, 'memberships.manage');
- SELECT: self, memberships.manage, or audit.read.

The identity trigger prevents changing profile_id; another trigger prevents changing school_id. However, status, effective_from, and effective_to remain updateable under the Admin policy.

The private.guard_last_school_admin() trigger only prevents a change that would leave a school with zero active Admins. It does not require the actor to be Owner and does not prevent one Admin from deactivating another Admin when another active Admin remains. It also does not prevent an Admin from deactivating an ordinary Teacher membership.

### Conflict with approved revocation model

The approved Teacher revocation model is role-assignment-only: delegated Admin may revoke an ordinary Teacher role assignment, but may not revoke membership, alter unrelated roles, or erase history. Admin removal is Owner-only.

The current policy permits a broader action: changing the underlying school membership status/effective dates. It therefore bypasses the approved separation between membership and role revocation.

### Required replacement

1. Remove direct authenticated UPDATE on school_memberships; use narrow RPCs for permitted membership lifecycle actions.
2. Make Admin appointment/removal and Admin membership suspension Owner-only.
3. Teacher offboarding should revoke the eligible Teacher role assignment only, retain membership and all history, and append an immutable revocation event.
4. If Admin may initiate ordinary Teacher onboarding, constrain it to invitation/acceptance and explicit membership creation; do not permit arbitrary profile attachment.
5. Prevent any ordinary Admin path from changing Owner membership or the Owner record.
6. Keep last-Admin protection as a secondary integrity invariant, not as the authorization boundary.
7. Add negative tests: Admin cannot deactivate a Teacher membership, deactivate another Admin, alter membership effective dates to terminate access, or change Owner membership; delegated Teacher revocation only changes the designated Teacher role assignment.

### Current preview qualification

The preview currently has one active school_admin assignment per active school, so the "deactivate another Admin while a second Admin remains" scenario was not observed in current data. The RLS policy itself still permits that path in any school with multiple Admins. No membership status or effective date was changed.


## 35. Membership and role changes lack live audit triggers in preview (2027-01-02)

The live trigger inventory for school_memberships, membership_roles, and schools contains:
- membership identity/school-scope immutability triggers;
- last-Admin protection;
- generic school_admin appointment enforcement;
- updated_at triggers.

It contains no audit-log trigger for INSERT/UPDATE/DELETE on school_memberships or membership_roles, and no audit trigger on schools in the inspected preview state.

The role-assignment escalation finding was checked against the actual trigger bodies:
- prevent_generic_school_admin_assignment() only applies special checks when the target role_key is school_admin; all other role keys return without additional restriction.
- enforce_membership_role_scope() rejects a role belonging to a different school, but allows global role definitions (school_id NULL), including principal.
- therefore neither trigger blocks the Admin-to-Principal assignment path described in Section 32.

The branch's 0043 migration proposes audit triggers for membership and role changes, but that migration is not recorded as applied in preview and has a migration-version collision with the roster redaction migration in another branch. It must not be replayed or renamed blindly.

### Required governance audit design

- Record every membership invitation, acceptance, activation, suspension, expiry, and permitted role revocation as an append-only event with actor, target, school, action, timestamp, and reason.
- Record every role grant/revocation/change with old/new role and effective dates.
- Ensure trigger/RPC audit writes are trusted and survive the dedicated audit_logs ACL hardening.
- Never rely on audit_logs as immutable until its TRUNCATE/UPDATE/DELETE privileges are remediated and tested.
- Preserve existing membership and appointment history; do not hard-delete to simulate revocation.

No membership, role, or audit row was modified.


## 36. Protected flag is not a complete permission-grant authority model (2027-01-02)

The full live permission catalog contains 24 codes. Only six are marked is_protected:
- memberships.admin_appoint
- memberships.manage
- roles.manage
- platform.manage (also platform-only)
- results.finalize
- results.revise

Other high-impact permissions remain unprotected, including:
- academics.manage (academic calendars, sections, enrollments, assignments);
- assessments.manage_assigned;
- assessments.read_school;
- grading.approve and grading.draft;
- policies.manage;
- school.manage;
- students.manage_lrn;
- templates.manage.

The current role_permissions policy only blocks adding/removing permissions where is_protected=true. Admins with roles.manage can therefore build custom roles from every unprotected permission. Whether each of those capabilities should be Admin-delegable is a separate product governance decision; the current boolean does not encode it.

### Required permission metadata redesign

Replace the single protected boolean as the only governance control with explicit grant metadata, for example:
- grant_authority: platform_only | owner_only | delegated_admin | role_assignment;
- scope: platform | school | assigned_offering | advisory_section | self;
- assignment_mode: direct_grant | role_bundle | system_role_only;
- revocable_by: platform_owner | school_owner | delegated_admin | self;
- effective-date and audit requirements.

The exact enum/schema can be designed later; the key requirement is that an Owner-only permission cannot be included in an Admin-managed custom role or assigned through an existing system role. Platform-only permissions cannot be granted by a school Owner.

The permission catalog also contains legacy grading-engine capabilities (grading.draft, grading.approve, templates.manage, results.finalize, results.revise). These must be mapped to the new ECR filing/verification/consolidation/release workflow or retired, not blindly carried forward.

No permission catalog row or role mapping was changed.


## 37. Consolidated remediation order (read-only findings; implementation not started)

The findings now show that authorization, role governance, and table ACLs are coupled. Do not patch them as isolated one-line fixes.

### Gate 0 — preserve and reconcile
- Keep preview and production unchanged.
- Export the full preview catalog and migration history.
- Reconcile the roster branch's deployed 0042/roster redaction state with the active branch's conflicting migration history.
- Build a disposable database from the reconciled schema before testing any forward migration.

### Gate 1 — establish the governance source of truth
- Design and approve distinct school_ownership, owner_invitations, school_licenses, support_cases/support_grants, and append-only membership/role delegation records.
- Define controlled Owner bootstrap for the current two preview schools; do not infer Owners from existing Admins.
- Separate platform operator identity from school membership and remove school-level permission codes from platform roles.
- Define permission grant authority and scope metadata.

### Gate 2 — close membership and role escalation paths
- Owner-only Admin appointment/removal and special permission grants.
- Reject Admin assignment of any system role with Owner-only/protected capabilities (including Principal).
- Remove broad Admin membership update/deactivation; replace with narrow membership invitation/onboarding and Teacher-role-only revocation.
- Keep Admin unable to mutate Owner, Admin, protected grants, or role permission mappings.
- Resolve the outstanding adviser roster-editor grant/revoke authority.

### Gate 3 — replace authorization helpers and policies
- Replace all direct and transitive platform super-admin bypasses across 120 of 121 public/storage policies.
- Replace the 29 dependent SECURITY DEFINER routines and private helpers with narrow contracts from Section 29.
- Split teacher read, assessment edit, ECR file, verify, revise, and release capabilities; exclude observer from write paths.
- Test all school, student, guardian, teacher, adviser, Owner, platform, and support actor combinations.

### Gate 4 — remediate ACLs and audit durability
- Apply a per-table CRUD grant matrix, revoke app-role TRUNCATE/TRIGGER/REFERENCES/MAINTAIN, and remove anon from private school tables.
- Correct default table and function ACLs for both postgres and supabase_admin, preserving explicit server writer paths.
- Harden audit_logs and test all trigger/RPC writers before declaring audit history append-only.

### Gate 5 — retire legacy grading in its approved order
- Reconcile and test Stage 3A write containment.
- Stage 4 disposition only eligible pending batches.
- Stage 5 negative/positive regression tests.
- Stage 6 revoke the legacy grading RPCs.
- Do not reactivate calculation, grade submission, review, or publication workflows.

### Gate 6 — build ECR foundation
- Only after governance, helper, ACL, audit, and migration gates pass: implement private ECR storage, source registry, filing/review, manual transcription, independent verification, consolidation, correction, and Owner-authorized release.
- Preserve source PDFs and immutable event/revision history.
- No external AI in the pilot.

This order is a planning recommendation, not authorization to apply migrations. The active branch remains documentation/design-only for this audit work.
