# Roster persistence foundation — Milestone A design

Status: design-only proposal. No SQL migration is included in this milestone.

## Purpose

Replace the Admin roster intake page's in-memory demonstration with a secure, persistent roster-import workflow, while preserving the approved EduCore governance model. This document is deliberately not a deployable schema change.

## Scope of Milestone A

1. Persist roster import batches and their source rows.
2. Support draft creation, row correction, submission, cancellation, and read-back.
3. Keep source evidence and audit events.
4. Establish role-aware reads and RPC-only writes.
5. Support Owner-issued, section-scoped adviser name-correction grants.
6. Keep enrollment creation out of Milestone A unless the approval engine's dependencies and transaction tests are separately completed.

Out of scope: PDF parsing/OCR, automated identity matching, actual enrollment writes, class transfers, student-number generation, ECR reconciliation, grade data, UI integration, and deployment.

## Existing implementation inspected

The roster-intake branch contains:
- `0042_roster_import_drafts_and_approval.sql`: `section_roster_editors`, `roster_import_batches`, `roster_import_rows`, `roster_import_files`, `roster_import_events`; helper functions; RLS; RPCs; private PDF bucket; and an enrollment approval transaction.
- `0043_roster_row_identity_redaction.sql`: role-aware row-read RPC and revocation of direct authenticated SELECT on roster rows.

These migrations are useful as a prototype, but they must not be copied unchanged.

## Required changes to the prototype

### 1. Adviser grants are Owner-governed

The existing `set_section_roster_editor(uuid, uuid, boolean)` authorizes a caller with `academics.manage`. This is not acceptable: approved governance says only the school Owner grants or revokes special permissions.

The replacement must:
- use the canonical Owner identity/authorization model from the governance foundation;
- grant only the currently assigned adviser for the specified section;
- record grantor, recipient, school, section, reason, created time, and revocation metadata;
- revoke or invalidate the grant when the teacher is no longer the section adviser, their Teacher assignment is revoked, their membership is inactive, or the license is suspended;
- prevent Admins, advisers, and the target teacher from granting themselves access;
- avoid creating a second, competing permission system.

**Dependency:** the Owner identity and Owner-only permission-grant RPC must exist before this RPC can be implemented. Do not invent a parallel Owner check or infer ownership from a role label.

### 2. Separate Admin authority from generic academic permissions

The prototype uses `private.has_permission(..., 'academics.manage')` as its Admin test. That permission is too broad and is not a reliable expression of the approved governance boundary.

Use canonical governance helpers to distinguish:
- active school Admin, for roster administration and approval;
- active assigned adviser with a valid Owner-issued roster-edit grant, for name correction only;
- school Owner, only for Owner-controlled delegation and only where explicitly authorized;
- platform support actor, which receives no ordinary school write authority.

Principal and Registrar are school Admin designations under the approved model. Do not create a new Principal privilege path.

### 3. Narrow adviser data

Advisers may correct learner names in their authorized section. They must not receive:
- student numbers or LRN/other protected identifiers;
- existing student profile IDs;
- identity-match override reasons;
- other-class or school-wide identity search results;
- permission to resolve identities, create student profiles, enroll learners, transfer learners, or approve a batch.

Use an explicit allowlist DTO/RPC return shape. Do not expose sensitive columns and rely on the frontend to hide them.

### 4. RPC and function security

All app writes must use narrowly scoped RPCs. Direct INSERT/UPDATE/DELETE/TRUNCATE on roster tables must be revoked from `anon` and `authenticated`.

For each function:
- explicitly revoke default PUBLIC execution;
- grant only the required role;
- check `auth.uid()` and active school membership inside the function;
- derive the school and actor from trusted database relationships rather than trusting client-supplied identity;
- use a fixed, minimal `search_path` and schema-qualify referenced objects;
- validate every referenced row belongs to the same school;
- use row locks and optimistic version checks for concurrent edits;
- use `SECURITY INVOKER` where feasible; where `SECURITY DEFINER` is unavoidable, document why and test every authorization boundary;
- avoid any `private.is_super_admin()` bypass for school operations.

RLS must remain enabled on every exposed public roster table. RLS is defense in depth, not a replacement for function authorization.

### 5. Audit trail

Roster events are append-only. Record actor, school, batch, optional row, action, timestamp, reason, and minimal before/after values.

Do not store unnecessary LRN/student identifiers or full source documents in event JSON. Audit readers must be separately authorized. Prevent UPDATE, DELETE, and TRUNCATE of event history by application roles.

### 6. Source files

PDF upload is not part of Milestone A. When implemented later:
- use a private bucket;
- scope paths to school and batch;
- validate bucket, path, batch status, and actor on every operation;
- enforce PDF type and size server-side;
- do not trust a browser-provided hash as proof of file integrity;
- provide no app-level UPDATE/DELETE policy for original source evidence;
- ensure license suspension blocks upload, list, download, and signed-URL creation;
- ensure adviser access is limited to the section/batch they are authorized to edit.

The prototype currently accepts a client-computed SHA-256 value and checks for an object path. That is metadata, not independent verification of uploaded bytes.

## Proposed workflow and state transitions

`draft -> submitted -> approved`

`draft -> cancelled`

A submitted batch may only be returned to draft through a dedicated, reasoned Admin operation that records the transition. Do not silently edit a submitted batch. Approved and cancelled batches are immutable; corrections require a new, linked batch or a separately governed amendment workflow.

Milestone A may persist the `draft`, `submitted`, and `cancelled` states. The `approved` state is reserved until the enrollment approval engine is implemented and tested.

## Data model proposal

Retain the prototype's conceptual entities, subject to schema review:
- `roster_import_batches`: school, school year, grade, section, source kind, parser version, lifecycle state, creator and submission metadata.
- `roster_import_rows`: source line, parsed name fields, warnings, confirmation flag, row version, and correction metadata.
- `roster_import_events`: append-only workflow audit.
- `section_roster_editors`: Owner-issued adviser grant and revocation lifecycle, preferably generalized to the canonical permission delegation table if that governance schema supports scoped resources.
- `roster_import_files`: defer creation until file upload is in scope.

Composite school-scoped foreign keys must be preserved. Never rely on a globally unique UUID alone to prove tenant ownership.

## License enforcement

Every roster read and write path must check the canonical school-license helper. A suspended or revoked license must block:
- table/RPC reads of roster records;
- draft creation and edits;
- submission and approval;
- Storage upload, listing, download, and signed URL creation.

Preserve data on suspension/revocation. Do not delete batches, files, or audit history. License enforcement must come from the central governance helper, not a roster-specific status flag.

## Migration and branch safety

- The branch migration numbers are not yet safe to choose: ECR, WP governance, roster, and staff branches contain colliding migration numbers.
- Preview has already recorded migrations under timestamp versions, including a roster identity-redaction migration. Applied migrations must never be edited or renumbered.
- Do not merge, rebase into a hosted database, apply SQL to preview/production, or deploy as part of this design milestone.
- Before authoring a numbered migration, produce one canonical migration inventory and dependency order across the selected product branches. Then choose a fresh, additive migration version that is unused in the final sequence.
- Keep this work separate from PR #32 (Admin dashboard and synthetic roster UI).

## Required tests before implementation can be called ready

1. Non-member cannot read, create, edit, submit, cancel, or inspect a batch.
2. Member of another school cannot access the batch by guessing UUIDs or changing school IDs.
3. Ordinary Admin cannot grant or revoke adviser roster-edit permissions.
4. Only Owner can grant/revoke, and cannot grant a non-adviser or inactive Teacher.
5. Adviser can correct permitted name fields only in the currently assigned section.
6. Adviser cannot see student number, LRN, student profile ID, identity match details, or other-section rows.
7. Adviser cannot resolve identity, create a student, enroll, transfer, submit, or approve.
8. Revoked/inactive Teacher and former adviser lose access immediately.
9. Suspended license blocks all roster access and writes while retaining records.
10. Direct table writes, TRUNCATE, and direct execution of internal helper functions are denied.
11. Stale row versions fail safely; concurrent edits do not overwrite each other.
12. Audit events cannot be updated or deleted by application roles.
13. Every failed RPC leaves no partial writes.
14. No school RPC gains authority through a platform super-admin shortcut.

## Open dependencies — do not guess

- Final canonical migration order after choosing the ECR and governance implementation branches.
- Exact Owner table/helper/RPC names after governance implementation is reconciled.
- Exact Admin membership/role helper after protected-role model is finalized.
- Canonical license status helper and its Storage integration.
- Whether adviser delegation should be a row in the general permission-delegation table or a dedicated scoped grant table.
- Final student identity and enrollment transaction design (Milestone B).

## Completion definition

Milestone A is complete only when the schema and RPC implementation is additive, migration-order-safe, locally replayable, covered by positive and negative SQL/RLS tests, and reviewed against the approved governance decisions. A successful frontend CI run alone is insufficient.
