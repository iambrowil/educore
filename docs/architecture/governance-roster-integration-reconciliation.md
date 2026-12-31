# Governance and roster integration reconciliation

Date: 2026-12-31
Status: read-only source review; no SQL or hosted changes.

## Executive decision

Do not implement roster persistence against the current WP1/WP2/staff migrations as though they were the approved governance foundation. Those branches contain useful controls, but they do not implement the approved single school Owner model, Owner-only Admin lifecycle, Owner-only special permission delegation, central license enforcement, or the approved Teacher-only role revocation model.

The roster feature must depend on a reconciled governance foundation. It must not create its own Owner, Admin, license, or permission model.

## Sources inspected

- `feat/wp1-protected-role-boundaries`: `0030_protected_role_and_permission_boundaries.sql`
- `feat/wp2-school-admin-lifecycle`: `0031_school_admin_appointment_lifecycle.sql`, `0033_rpc_hardening_revision_restrict_enrollment_audit.sql`
- `feature/staff-offboarding`: `0043_hide_platform_owner_and_audit_role_changes.sql`, `0044_freeze_score_entry_and_grading_rules.sql`, `0045_staff_offboarding_and_reassignment.sql`
- `feature/roster-intake-approval`: `0042_roster_import_drafts_and_approval.sql`, `0043_roster_row_identity_redaction.sql`
- `docs/database-security-and-tenant-isolation-audit.md`
- `docs/migration-reconciliation-wp2.md`

## Conflict register

| Area | Existing implementation | Approved product rule | Treatment |
|---|---|---|---|
| School Owner | No dedicated school ownership model in inspected migrations. Platform super-admin is treated as privileged actor. | One distinct Owner per school. | Design and implement canonical ownership table/helper first. Never equate platform super-admin with school Owner. |
| Admin appointment | WP2 uses `memberships.admin_appoint` and a two-person request/approve workflow. | Only the Owner grants/removes/suspends Admin. No delegated Admin appointment. | Do not adopt WP2 appointment RPCs unchanged. Replace with Owner-authorized lifecycle and auditable invitation/appointment records. |
| Special permissions | WP1 protects `results.revise` and `results.finalize` from some generic role editing. | Only Owner grants/removes special permissions, including Coordinator, grade-release and grade-correction authority. | Use a canonical Owner-controlled delegation model; ordinary role editing must not create protected capabilities. |
| Protected role assignment | WP1's membership-role policies still allow an Admin with membership management authority to assign roles other than `school_admin`, including `principal`, to another account. | Admin cannot appoint Admin or create an alternate route to protected authority. | Replace role writes with narrow RPCs; test self-assignment, collusion, alternate accounts, reactivation and role mutation. |
| Principal / Registrar | Existing role names and permissions include Principal and School Admin as distinct concepts. | Principal and Registrar are Admin designations, not a separate privilege escalation path. | Normalize both to the Admin authority model; keep job titles as labels/metadata, not alternate privilege paths. |
| Teacher revocation | Staff 0045 `remove_staff_access` suspends the entire school membership and deactivates teacher assignments. | Delegated Admin may revoke only the ordinary Teacher role assignment; membership and unrelated roles remain intact. | Do not adopt remove/restore staff RPCs for Teacher revocation. Implement role-assignment-only revocation with history and new grants after reappointment. |
| Class reassignment | Staff 0045 provides class/advisory reassignment and audit triggers; its optional substitute assignment path exists. | Learner and teacher reassignment require reason and audit. No acting-teacher/substitute workflow in pilot. | Retain only reviewed permanent reassignment concepts. Remove/disable acting-teacher behavior from pilot scope. |
| License | Inspected migrations do not provide a canonical license record/helper enforced across DB and Storage. | Suspension/revocation blocks DB, Storage and API while preserving records; restoration is controlled. | License foundation is a prerequisite for roster RPC and Storage policies. No roster-local license boolean. |
| Super-admin | Base helpers and later migrations use `private.is_super_admin()` bypasses. | Developer super-admin must not bypass school RPC authorization; support access is case-bound, scoped, audited and read-only. | Remove super-admin shortcuts from school business RPCs. Keep platform operations separate from school Owner actions. |
| Owner grade participation | No approved Owner-specific grade capability model in these migrations. | Owner may enter/revise, verify or release only when explicitly granted the relevant permission; cannot fill two roles in one correction workflow. | Grade permission delegation and actor-separation rules must be explicit in governance schema and grade RPCs. |
| Roster editor grant | Roster 0042 lets any actor with `academics.manage` call `set_section_roster_editor`. | Only Owner grants/revokes special adviser roster-editing authority. | Replace the grant RPC and bind it to canonical Owner-issued delegation. |
| Roster Admin checks | Roster 0042 uses `academics.manage` as its Admin test in several paths. | Admin authority must be determined by canonical active Admin assignment and license status. | Replace generic permission checks where the action is an Admin-only workflow. |
| Roster identity privacy | Roster 0043 redacts student number, existing student ID and override reason from advisers. | Advisers correct names only; Admin resolves identities. | Preserve and expand the allowlist read model; test all direct and indirect read surfaces. |
| Roster approval | Roster 0042 immediately creates student profiles/enrollments inside `approve_roster_import`. | Approval requires explicit authority and audited workflow; class transfers are separate. | Do not port approval transaction until identity, duplicate, concurrency, license and transfer boundary tests pass. |
| Migration sequence | WP, ECR, staff and roster branches contain colliding migration numbers; preview already has timestamped migration history including roster identity redaction. | Applied migrations are immutable; future changes are additive and ordered. | Do not renumber/edit applied files. Create one canonical migration inventory before choosing the next migration version. |

## Useful controls to preserve selectively

1. WP1's protected-permission concept: protected capabilities cannot be granted through ordinary custom-role editing.
2. WP2's immutable appointment event history, row locking, one-pending-request constraints, and last-Admin safeguards as implementation patterns only. Its two-person appointment authority is rejected.
3. Staff 0043's platform-account visibility protections and audit-event patterns, after removing reliance on school-side super-admin bypasses.
4. Staff 0044's retirement of legacy score-entry and grading-rule writes, consistent with the product direction that EduCore does not calculate/transmute grades. Manual entry of already-calculated ECR grades remains a separate authorized workflow and must not be accidentally blocked.
5. Staff 0045's reasoned/audited permanent teacher reassignment logic, after review. Do not adopt whole-membership suspension as Teacher-role revocation.
6. Roster 0042's draft/versioning/transactional design patterns, but not its current authority checks or enrollment approval RPC.
7. Roster 0043's role-aware redaction RPC and direct SELECT revocation.

## Required dependency order

### G0 — Canonical school governance foundation

Define and test:
- `school_ownership`: exactly one active Owner per school, ownership transfer and former-Owner Admin transition.
- Owner invitation: single-use, seven-day expiry, acceptance and recovery controls.
- Owner-only Admin grant/revoke/suspend lifecycle.
- Owner-only special permission delegation, with scope, reason, grantor, recipient, effective status and revocation history.
- Canonical Admin/Teacher role assignments; Principal and Registrar are Admin designations.
- Teacher-only role revocation, without suspending membership or erasing history.
- Last-Admin safeguards and Owner protection.
- Canonical active membership and role helper.
- No school-RPC super-admin bypass.

### G1 — License and support boundaries

Define and test:
- canonical `school_licenses` state and license helper;
- suspension/revocation blocks database, Storage and API paths while preserving data;
- restore/revoke authority and audit;
- case-bound support access, scoped, time-limited and read-only;
- no permanent support access and no support write bypass.

### G2 — Roster persistence foundation

Only after G0 and G1:
- roster batch/row persistence;
- draft creation and row correction RPCs;
- Owner-issued section-scoped adviser correction grant;
- adviser-safe row read DTO;
- append-only roster audit;
- license-gated RLS and RPCs;
- no student identity creation or enrollment approval in this milestone.

### G3 — Roster approval and enrollment

Separate milestone:
- identity resolution;
- duplicate and transfer conflict resolution;
- class capacity and concurrent approval safeguards;
- transactional enrollment;
- audited approval authority;
- rollback and failure-injection tests.

### G4 — UI integration

Connect the current synthetic roster UI only after G2 RPC contracts and tests are stable. Keep the demo branch separate. Do not expose unimplemented PDF upload or approval as functional.

## Migration reconciliation constraints

- Do not merge PR #19, WP1, WP2, staff-offboarding or roster migrations wholesale.
- Do not assume branch compare counts mean changes are safe to combine; inspect migration content and dependency order.
- Preserve the preview's applied timestamp versions. Never edit or renumber applied migrations.
- Do not run SQL in preview or production during this work.
- Before creating numbered SQL, enumerate all selected migration files and their actual dependencies, then generate a canonical sequence and test it from a clean local database.
- Distinguish SQL replay tests from app CI and from hosted preview evidence.

## Immediate next implementation task

Create a governance contract and schema design (not SQL yet) that names the canonical Owner, Admin, Teacher, permission-delegation, license, and support-access entities and RPC contracts. Map each approved governance decision to a database invariant and negative test. Have this reviewed before authoring G0 migrations.

## Explicitly not done

- No migrations created or modified.
- No SQL executed.
- No Supabase project queried or modified.
- No PR opened.
- No merge or deployment.
