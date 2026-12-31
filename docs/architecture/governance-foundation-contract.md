# EduCore governance foundation — contract and schema design

Status: proposed contract for review; design only, not executable SQL.
Date: 2026-12-31.

## 1. Design principles

1. The school Owner is a distinct authority, not a role that an Admin can assign.
2. Exactly one active Owner exists per school.
3. Owner authority is limited to governance. Owner does not automatically gain grade edit, verification or release rights.
4. Admin and Teacher are the only school account authority classes in the pilot. Principal and Registrar are Admin designations, not independent privilege roles.
5. Only Owner grants/removes special school permissions, including Coordinator, grade release, grade correction, and roster-editor delegation.
6. Admins manage ordinary school operations but cannot appoint Admins, grant protected permissions, or revoke Owner.
7. Teacher revocation affects only the ordinary Teacher role assignment. It does not suspend membership, delete history, or remove unrelated valid roles.
8. No school-scoped RPC may gain authority from a platform super-admin shortcut.
9. License enforcement is central and applies to database, API and Storage paths.
10. Support access is case-bound, scoped, time-limited, audited and read-only.
11. Governance and audit records are not hard-deleted.
12. Grade correction authorization, editing and verification require three distinct people. An actor cannot occupy two steps.

## 2. Proposed canonical entities

Names below are design identifiers. They must be reconciled with existing tables before implementation; do not create duplicates if an existing table can be safely extended.

### 2.1 `school_ownership`

Purpose: canonical Owner pointer and ownership lifecycle.

Proposed fields:
- `id`
- `school_id` (unique; composite tenant relationship)
- `owner_profile_id`
- `status` (active / transfer_pending / recovery_locked, subject to final state model)
- `created_at`, `updated_at`
- `version`

Invariants:
- At most one ownership row per school.
- Exactly one active Owner is required for a school to operate normally.
- Owner must have an active profile and active membership in the same school.
- Owner cannot be suspended, demoted, removed, or deleted while Owner.
- Owner transfer requires explicit acceptance by an eligible active same-school Admin.
- Former Owner remains an Admin after successful transfer.
- Ownership cannot be changed by generic membership-role RPCs.

### 2.2 `owner_invitations`

Purpose: single-use Owner invitation and first-time activation.

Proposed fields:
- `id`, `school_id`, `invited_email` or normalized identity reference
- `token_hash` (never store raw invitation token)
- `invited_by`, `expires_at` (seven days)
- `accepted_by`, `accepted_at`
- `status` (pending / accepted / expired / revoked)
- `created_at`

Invariants:
- Only the authorized platform onboarding/recovery path may create the initial Owner invitation.
- Invitation is single-use and expires after seven days.
- Acceptance binds the invitation to the verified identity.
- Raw tokens are never persisted or logged.
- Reissue/revoke operations are audited.
- First access may require password change through the identity provider's supported flow; the database must not store passwords.

### 2.3 `admin_grants`

Purpose: Owner-controlled Admin lifecycle.

Proposed fields:
- `id`, `school_id`, `membership_id`
- `granted_by_owner_id`, `granted_at`
- `revoked_by_owner_id`, `revoked_at`, `revocation_reason`
- `status`, `version`

Invariants:
- Only current Owner can grant, revoke or suspend Admin.
- Admin cannot grant Admin to self or another account.
- No delegated Admin appointment.
- Principal and Registrar labels map to the Admin grant; labels confer no additional permission by themselves.
- Admin cannot revoke or suspend the Owner.
- Last active Admin protection must prevent accidental lockout, but cannot override Owner-only appointment authority.
- Historical grants remain immutable; a new grant is a new record.

### 2.4 `permission_delegations` (or reconciled existing `admin_grants` extension only if semantics remain clear)

Purpose: Owner-issued special permissions.

Proposed fields:
- `id`, `school_id`, `recipient_membership_id`
- `permission_code`
- `resource_scope_type`, `resource_scope_id` (nullable only for school-wide permissions)
- `granted_by_owner_id`, `reason`
- `granted_at`, `expires_at`
- `revoked_by_owner_id`, `revoked_at`, `revocation_reason`
- `status`, `version`

Protected permissions include at least:
- Coordinator capability
- Grade release
- Grade correction authorization
- Any permission to verify a grade correction
- Roster editor grant (section-scoped)

Invariants:
- Only current Owner can create/revoke protected delegations.
- Recipient must have an active membership and a role compatible with the permission.
- Scope must belong to the same school.
- A delegation does not create a new role or membership.
- Expired/revoked grants are ineffective immediately.
- Permission checks resolve active role + active delegation + active membership + active license; never trust client claims.
- Generic role permission editing cannot create protected permissions.
- Do not grant an Owner permission to themselves in a way that allows one person to perform two steps of a correction workflow.

### 2.5 `teacher_revocation_delegations`

Purpose: Owner authorizes a specific Admin or Admin group to revoke ordinary Teacher role assignments.

Proposed fields:
- `id`, `school_id`, `admin_membership_id` or group scope
- `granted_by_owner_id`, `granted_at`
- `revoked_by_owner_id`, `revoked_at`, `reason`
- `status`

Invariants:
- Owner alone creates/revokes the delegation.
- Delegate may revoke only the ordinary Teacher role assignment.
- Cannot suspend membership, revoke Admin/Owner, alter other roles, or erase prior assignments.
- Regranting Teacher after revocation creates a new role-assignment record; do not reactivate the revoked row.
- Every action records actor, target, reason and affected assignment.

### 2.6 `school_licenses`

Purpose: authoritative school entitlement state.

Proposed fields:
- `id`, `school_id` unique
- `status` (active / suspended / revoked)
- `changed_by_platform_actor`, `changed_at`, `reason`
- `restored_by_platform_actor`, `restored_at`, `restore_reason`
- `version`

Invariants:
- License suspension/revocation blocks school application operations at database, API and Storage boundaries.
- Preserve school records, files, audit history and membership history.
- Restoration is reversible only through the authorized platform-owner process with an audit record.
- No expiry by default.
- School Owner/Admin cannot override license state.
- No school-specific RPC may omit the canonical license check.

### 2.7 `recovery_cases` and `recovery_events`

Purpose: controlled Owner/Admin recovery when access is lost.

Invariants:
- Platform Owner/delegated developer recovery authority only.
- Evidence and identity checks required; evidence references must be protected.
- Every step is append-only and audited.
- School Admin cannot recover or replace the Owner.
- No eligible Admin is a blocker requiring platform-level recovery; never silently promote an arbitrary member.
- Recovery does not grant permanent support access.

### 2.8 `support_cases` and `support_access_grants`

Purpose: case-bound operational support.

Proposed grant fields:
- `id`, `case_id`, `school_id`, `support_actor_id`
- `scope` (explicit read-only resources)
- `starts_at`, `expires_at`
- `approved_by`, `reason`, `revoked_at`

Invariants:
- Every access requires an open case, reason, defined scope and expiry.
- Read-only only; no school writes, grade edits, permission grants, membership changes, or license changes.
- No standing/permanent support membership.
- Access is revoked automatically when case closes or grant expires.
- Each access event is logged.
- Platform support cannot bypass school RPC authorization.

### 2.9 `grade_corrections` and related event/revision records

Purpose: three-person grade correction workflow.

Required distinct actors:
1. Authorizer: has explicit Owner-issued grade-correction authorization.
2. Editor: assigned subject teacher or explicitly eligible replacement according to assignment rules.
3. Verifier: independent eligible person with verification authority.

Invariants:
- Authorizer, editor and verifier are three distinct profile IDs.
- Owner may act in any one role only when explicitly granted the corresponding permission; Owner cannot act twice in one correction.
- Admin status alone does not confer grade correction, verification or release authority.
- Reassignment to replacement teacher is a separate reasoned/audited operation; no acting-teacher workflow in pilot.
- Verified grade is immutable to ordinary users, Admins, Owner, and platform support.
- Reopening/reversal requires a separately authorized and audited workflow; never silently unlock verified grades.
- All before/after grade values and evidence references are preserved, with privacy-aware audit payloads.

## 3. Canonical permission evaluation

All school operations should use a common conceptual check:

`actor authenticated`
AND `active profile`
AND `active membership in target school`
AND `school license active`
AND `required role or Owner identity`
AND `required active delegation, if protected`
AND `resource scope matches target school/resource`
AND `workflow state allows action`

The database must derive actor identity from `auth.uid()`. Do not accept caller-supplied actor IDs as proof of authority.

A platform support actor uses a separate case-bound read path and is never treated as an ordinary school Admin or Owner.

## 4. Proposed RPC contract

These are operation contracts, not final signatures. Names are placeholders until checked against the canonical schema and naming conventions.

### Owner lifecycle
- `accept_owner_invitation(token)`: atomically validates token hash, expiry and identity; establishes initial Owner.
- `transfer_school_ownership(target_admin_membership_id, reason)`: initiates transfer and acceptance; old Owner becomes Admin only after acceptance.
- `accept_school_ownership_transfer(transfer_id)`: target active same-school Admin accepts.
- `grant_school_admin(target_membership_id, designation, reason)`: Owner only.
- `revoke_school_admin(admin_grant_id, reason)`: Owner only; protects Owner and required continuity.
- `suspend_school_admin(admin_grant_id, reason)`: Owner only; distinct from membership suspension.

### Special permission delegation
- `grant_permission_delegation(target_membership_id, permission_code, scope, reason, expires_at)`: Owner only.
- `revoke_permission_delegation(delegation_id, reason)`: Owner only.
- `grant_teacher_revocation_delegation(admin_membership_id, reason)`: Owner only.
- `revoke_teacher_revocation_delegation(delegation_id, reason)`: Owner only.

### Teacher lifecycle
- `revoke_teacher_role_assignment(assignment_id, reason)`: active delegated Admin only; affects Teacher role assignment only.
- `grant_teacher_role_assignment(target_membership_id, reason)`: authorized Admin workflow; creates a new assignment, never reactivates a revoked one.
- `reassign_advisory(section_id, replacement_teacher_id, reason)`: authorized Admin workflow; permanent reassignment only in pilot.
- `reassign_class_teacher(class_offering_id, replacement_teacher_id, reason)`: authorized Admin workflow; permanent reassignment only in pilot.

### License and support
- `suspend_school_license(school_id, reason)`, `restore_school_license(school_id, reason)`, `revoke_school_license(school_id, reason)`: authorized platform owner only.
- `open_support_case(school_id, reason, requested_scope)`, `grant_support_access(case_id, actor_id, scope, expiry)`, `close_support_case(case_id, reason)`: authorized platform support workflow; read-only access grant only.

### Recovery
- `open_owner_recovery_case(school_id, evidence_reference, reason)`
- `approve_owner_recovery_case(case_id, evidence_decision, reason)`
- `complete_owner_recovery(case_id, verified_target_admin)`
Only platform Owner/delegated recovery actor. No school Admin recovery shortcut.

### Grade correction
- `authorize_grade_correction(record_id, reason)`
- `edit_authorized_grade_correction(correction_id, corrected_value, evidence)`
- `verify_grade_correction(correction_id, decision, reason)`
Each RPC validates the actor's explicit capability, assignment, workflow state and distinct-person rule. Grade release remains a separate permission and operation.

## 5. Required negative-test matrix

| ID | Actor / condition | Attempt | Expected |
|---|---|---|---|
| GOV-01 | ordinary Admin | grant/revoke/suspend Admin | denied |
| GOV-02 | ordinary Admin | grant protected permission to self or colleague | denied |
| GOV-03 | Teacher | assign self Admin/Coordinator/grade permissions | denied |
| GOV-04 | Admin with alternate account | circumvent Owner-only Admin appointment | denied |
| GOV-05 | school Owner | suspend/demote/delete self while Owner | denied |
| GOV-06 | non-Owner | transfer school ownership | denied |
| GOV-07 | target is inactive/non-member/different school | Owner attempts Admin grant | denied |
| GOV-08 | revoked Teacher role row | reactivate same historical assignment | denied; new grant required |
| GOV-09 | delegated Admin | suspend whole Teacher membership | denied |
| GOV-10 | delegated Admin | revoke Admin or Owner role | denied |
| GOV-11 | ordinary Admin | grant adviser roster editor | denied |
| GOV-12 | Owner | grant roster editing to non-adviser or inactive Teacher | denied |
| GOV-13 | adviser | view LRN/student number/identity IDs | denied/redacted |
| GOV-14 | any school actor | perform roster read/write under suspended license | denied |
| GOV-15 | support actor without valid case | read school data | denied |
| GOV-16 | support actor with read-only case | mutate school data or grades | denied |
| GOV-17 | authorizer | edit same grade correction | denied |
| GOV-18 | editor | verify own grade correction | denied |
| GOV-19 | authorizer or editor | occupy second correction role | denied |
| GOV-20 | Admin or Owner without explicit grade grant | revise/verify/release grade | denied |
| GOV-21 | platform super-admin without case/authority | invoke school business RPC | denied |
| GOV-22 | user from School B | access School A governance/roster rows by guessed UUID | denied |
| GOV-23 | any app actor | update/delete governance or audit history | denied |
| GOV-24 | revoked/expired delegation | invoke formerly permitted action | denied immediately |
| GOV-25 | Owner transfer pending | target has not accepted | current Owner remains sole Owner |

Every test must be run under authenticated actor context in a disposable local database. Include positive controls to prove legitimate Owner/Admin/Teacher actions still work.

## 6. Implementation order and gates

1. Reconcile existing identity/membership schema and role helpers.
2. Define canonical school Owner representation and Owner invitation/transfer lifecycle.
3. Implement Admin grants and protected permission delegations.
4. Implement Teacher-only role revocation and permanent reassignment.
5. Implement central license gating across DB, API and Storage.
6. Implement case-bound read-only support access and recovery.
7. Implement the grade-correction three-person workflow and explicit grade-release authority.
8. Only then implement roster persistence and Owner-issued adviser grants.

Each stage requires:
- additive migration against the canonical migration sequence;
- fresh local replay;
- positive and negative SQL tests;
- tenant isolation tests;
- direct table privilege tests;
- SECURITY DEFINER review;
- no use of production or preview credentials in CI.

## 7. Unresolved design questions to preserve

Do not guess these during implementation:
- Exact ownership transfer acceptance and failure/expiry behavior.
- Whether Coordinator is a permission bundle or a distinct job designation; either way only Owner grants the special capability.
- Which exact role/assignment qualifies a grade editor when a subject teacher is replaced.
- Whether Owner can be the grade authorizer in a workflow where Owner also has editor/verifier capability (the distinct-actor rule must still hold).
- Exact evidence and identity standard for Owner recovery.
- Maximum support grant duration and permitted read scopes.
- Whether restored license status also restores prior membership statuses or leaves membership restoration separate.
- Whether a roster editor grant is stored in the generic delegation table or a dedicated scoped table; choose one canonical source of truth.

## 8. Explicit non-actions

This document creates no tables, functions, policies, grants, or migrations. It does not change Supabase preview or production. It does not authorize merging or deployment.
