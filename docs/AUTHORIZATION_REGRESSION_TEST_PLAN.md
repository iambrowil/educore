# EduCore Authorization Regression Test Plan

**Status:** Test design only — not executable against the connected preview database.  
**Target branch:** `feature/accessible-school-workspace-design`  
**Purpose:** Convert the authorization and integrity findings in `ECR_DATA_FOUNDATION_REVIEW.md` into explicit release gates before writing replacement governance SQL or ECR schema migrations.

## 1. Execution boundary

- Build and run these tests only against a disposable local Supabase/Postgres database or an isolated CI database created from a reconciled migration lineage.
- Do not run destructive, role-changing, migration, or fixture-writing tests against `educore-preview` or production.
- Do not use production data or real staff/student identities as fixtures.
- Tests must fail closed: an unexpected success from a forbidden operation is a failure, even if no visible row changed.
- For every denied operation, assert both the error/denial and that the database state is unchanged.
- For every allowed operation, assert the intended row/event changed and unrelated schools/records did not.
- Record database version, migration ledger, schema hash, test command, test output, and commit SHA with each run.
- This plan does not authorize migrations, RPC revocations, data disposition, deployment, or merge.

## 2. Fixture model

Create synthetic, isolated fixtures for at least two schools (School A and School B), with:

- One Owner in each school.
- Two ordinary Admins in School A, so tests can prove one Admin cannot suspend another while a second Admin remains.
- Ordinary Teachers, including a designated subject teacher and an unrelated teacher.
- A current adviser, a delegated roster editor (if that delegation model is approved), and a non-adviser.
- Active co-teacher, active in-date substitute, expired substitute, and observer assignments for distinct offerings.
- A platform operator identity that has no school membership.
- A support operator with no active case, a support operator with a valid case-bound grant, and an expired/revoked grant.
- Synthetic learners, section enrollments, subject offerings, and subject enrollments.
- ECR submitter, recorder/editor, independent verifier, and a third correction authorizer as distinct profiles.
- A pending legacy batch, a returned legacy batch, and a batch already carrying a disposition record.

Never make a platform operator a school Owner or infer school membership from platform identity. Never reuse one profile for distinct actors in actor-separation tests.

## 3. Authorization regression matrix

| ID | Area | Actor and attempted operation | Expected result | Required assertion |
|---|---|---|---|---|
| AUTH-001 | Admin appointment | Ordinary Admin assigns `school_admin` to another member | Deny | No membership-role row or audit event indicating a successful grant |
| AUTH-002 | Admin appointment | Ordinary Admin assigns Owner or ownership-transfer capability | Deny | Owner/ownership state unchanged |
| AUTH-003 | System-role escalation | Ordinary Admin assigns global `principal` role | Deny | Reject based on effective protected permissions/system-role metadata, not only role key |
| AUTH-004 | Custom role escalation | Ordinary Admin creates/maps a role containing Owner-only or protected capabilities | Deny | No protected permission can be acquired through custom-role composition |
| AUTH-005 | Special grants | Ordinary Admin grants/revokes any Owner-only special permission | Deny | Grant table and effective permissions unchanged |
| AUTH-006 | Special grants | Owner grants an allowed school-scoped special permission through the designated RPC | Allow | Exact grant, scope, effective dates, actor, reason, and audit event are recorded |
| AUTH-007 | Grant boundaries | Owner attempts to grant a platform-only permission as a school permission | Deny | Platform capability catalog and school grants unchanged |
| AUTH-008 | Membership protection | Admin updates another Admin's status/effective dates | Deny | Membership and role assignments unchanged |
| AUTH-009 | Membership protection | Admin updates an ordinary Teacher's membership status/effective dates | Deny | Membership remains intact; no membership-level revocation |
| AUTH-010 | Teacher revocation | Explicitly delegated Admin revokes only an eligible Teacher role assignment | Allow | Only the specified Teacher role assignment is revoked; membership/history remain |
| AUTH-011 | Teacher revocation | Delegated Admin revokes Admin, Owner, platform, or unrelated role assignment | Deny | All assignments unchanged |
| AUTH-012 | Owner protection | Any school actor suspends, demotes, deletes, or removes the Owner | Deny | Ownership and membership remain unchanged |
| AUTH-013 | Platform separation | Platform operator with no school membership reads or writes ordinary school data | Deny | No school data access from platform identity alone |
| AUTH-014 | Support boundary | Support operator without a valid case-bound grant accesses school data | Deny | No access and no mutation |
| AUTH-015 | Support boundary | Support operator with valid case, purpose, scope, and active grant accesses only approved records | Allow, narrowly | Access is constrained to case scope; every action is attributable and audited |
| AUTH-016 | Support expiry | Expired, revoked, wrong-purpose, or wrong-school support grant is used | Deny | No access after invalidation |
| AUTH-017 | Tenant isolation | School A actor queries/changes School B records through direct table access or RPC arguments | Deny | No cross-school row disclosure or mutation |
| AUTH-018 | Tenant isolation | School A actor supplies School B IDs in composite relationships | Deny | Composite school foreign keys and RPC authorization reject mismatched IDs |
| AUTH-019 | Roster delegation | Actor without roster authority edits a section roster | Deny | No roster row/event/file mutation |
| AUTH-020 | Roster delegation | Authorized adviser roster editor edits only the assigned advisory section | Allow, narrowly | Other sections/schools remain inaccessible |
| AUTH-021 | Roster delegation | Adviser roster editor attempts grade entry, grade revision, verification, or release | Deny | No grade workflow state changes |
| AUTH-022 | Roster delegation | Actor attempts to grant/revoke adviser roster-editor authority | Pending policy decision | Test both candidate policies only in isolated branches; do not choose one implicitly |
| AUTH-023 | Assignment semantics | Active assigned co-teacher files ECR for assigned offering | Allow | Submission linked to correct school/offering/actor |
| AUTH-024 | Assignment semantics | Active, in-date substitute files ECR for assigned offering | Allow | Valid assignment and effective dates required |
| AUTH-025 | Assignment semantics | Expired substitute files ECR | Deny | No submission/source record |
| AUTH-026 | Assignment semantics | Observer files, edits, verifies, revises, or releases ECR | Deny | Observer is excluded from write capabilities |
| AUTH-027 | Assignment semantics | Observer reads only data explicitly allowed by read policy | Policy-specific | Read access does not imply write access |
| AUTH-028 | ECR actor separation | Submitter verifies own submission | Deny | Verification state remains pending |
| AUTH-029 | ECR actor separation | Recorder/editor verifies the same submission | Deny | Verification state remains pending |
| AUTH-030 | ECR actor separation | Independent eligible verifier verifies an unchanged, review-ready submission | Allow | Verifier identity/time/evidence are recorded |
| AUTH-031 | ECR correction | Correction is attempted without distinct authorizer, editor, and verifier | Deny | No correction becomes effective |
| AUTH-032 | ECR correction | Three distinct authorized actors complete correction workflow | Allow | Immutable correction chain records all three actors and reason |
| AUTH-033 | ECR source integrity | Client supplies forged checksum/size metadata | Deny or mark untrusted | Server-verified metadata is authoritative; client values never treated as proof |
| AUTH-034 | ECR source integrity | Client attempts overwrite/delete of an existing source object/version | Deny | Original source remains retrievable and unchanged |
| AUTH-035 | ECR release | Adviser or subject teacher releases grades without release authority | Deny | Student visibility unchanged |
| AUTH-036 | ECR release | Owner or explicitly authorized release actor releases verified consolidated records | Allow | Only verified, approved records become visible; release event is append-only |

## 4. Audit log and ACL tests

| ID | Actor / operation | Expected result | Required assertion |
|---|---|---|---|
| AUD-001 | `anon` SELECT private audit rows | Deny | No rows disclosed |
| AUD-002 | `anon` INSERT/UPDATE/DELETE/TRUNCATE audit_logs | Deny | Table contents unchanged |
| AUD-003 | `authenticated` UPDATE/DELETE/TRUNCATE audit_logs | Deny | Table contents unchanged |
| AUD-004 | `authenticated` creates trigger on audit_logs | Deny | No trigger created |
| AUD-005 | Authenticated actor with `audit.read` reads only authorized school audit events | Allow, scoped | Cross-school rows remain hidden |
| AUD-006 | Authenticated actor without `audit.read` reads audit_logs | Deny | No rows disclosed |
| AUD-007 | Trusted server-side trigger/RPC writer emits an audit event | Allow | Event persists under expected trusted execution path |
| AUD-008 | Existing writer path is exercised after ACL hardening | Allow | Roster and approved governance writers continue to work |
| AUD-009 | Direct app-role TRIGGER/REFERENCES/MAINTAIN/TRUNCATE privileges on application tables | Deny | Catalog privilege assertions return no unintended grants |
| AUD-010 | Future table created by postgres and supabase_admin | Least privilege | Default ACLs do not reintroduce broad app-role privileges |
| AUD-011 | Future function created by postgres and supabase_admin | Least privilege | Default EXECUTE is not granted to anon/authenticated unless explicitly required |
| AUD-012 | service_role writer path | Explicitly tested | Required server operations still work; service_role is reviewed separately, not blanket-revoked |

Important: RLS does not protect against TRUNCATE. Tests must inspect effective table privileges as well as RLS policies. Do not infer REST row disclosure from a broad SQL grant when RLS denies rows; test both layers independently.

## 5. Legacy grading retirement and migration sequencing

| ID | Stage | Test / invariant | Expected result |
|---|---|---|---|
| MIG-001 | Lineage | Reconciled migration ledger includes the deployed roster import and identity-redaction effects exactly once | No duplicate or skipped migration effect |
| MIG-002 | Lineage | Roster migration version collision is resolved explicitly | No blind renumbering or replay of either 0043 migration |
| MIG-003 | Stage 3A | Direct legacy grading table INSERT/UPDATE/DELETE/TRUNCATE is blocked | All attempted writes fail and state remains unchanged |
| MIG-004 | Stage 3A | No legacy RPC EXECUTE revocation occurs in Stage 3A | Legacy RPC grant state remains as pre-stage baseline until Stage 6 |
| MIG-005 | Stage 3A | Ordinary non-official report snapshot creation remains possible only where intended | Historical/ordinary snapshots work without official promotion |
| MIG-006 | Stage 3A | Official snapshot insertion/promotion and mutation/deletion/truncation are blocked | Official state cannot be created or altered through legacy route |
| MIG-007 | Stage 4 | Only eligible submitted/approved pending batches receive disposition | Returned batches need no disposition; already-dispositioned batches are not duplicated |
| MIG-008 | Stage 4 | Original batch status, events, computed results, and snapshots remain unchanged | Disposition is separate and append-only |
| MIG-009 | Stage 4 | One reviewed reason is recorded per batch in the reviewed list | Exactly one disposition record per eligible batch |
| MIG-010 | Stage 4 | Browser/client cannot invoke operator disposition | Only named platform operator execution path succeeds |
| MIG-011 | Stage 4 | Authorized batch viewers see “Retired, never released” | No retired batch is represented as approved/published |
| MIG-012 | Stage 4 | Disposition reversal is attempted | Deny; correction requires separate audited correction record |
| MIG-013 | Stage 5 | Full positive and negative regression suite passes | Evidence is attached to release review |
| MIG-014 | Stage 6 | Legacy submission/revision/review/publication/assertion RPCs are no longer executable by authenticated | Catalog grant checks prove revocation |
| MIG-015 | Stage 6 | New ECR workflow does not call or depend on legacy grading RPCs | Static dependency scan and integration tests pass |
| MIG-016 | All stages | Migration replay from a clean database and upgrade from reconciled preview baseline both succeed | Same expected schema/policy state; no data loss |

## 6. Policy and function coverage requirements

The earlier catalog review identified 121 public/storage policies, 120 of which directly or transitively depend on authorization helpers under review, and 29 helper-dependent SECURITY DEFINER routines/private helpers. Before sign-off:

1. Export a fresh policy inventory from the exact test database.
2. Build a dependency map for every policy and SECURITY DEFINER routine; do not rely on the previous counts if schema changes.
3. For every policy, test at least one allowed and one denied actor/row combination where applicable.
4. For every SECURITY DEFINER routine, assert owner, fixed search_path, EXECUTE grants, qualified object references, authorization checks, and tenant boundaries.
5. Explicitly test transitive helper paths, including roster batch/file access and adviser predicates.
6. Assert no generic platform super-admin bypass grants school data access.
7. Re-run inventory after migrations and compare it to the reviewed expected state; unexpected new policies/functions fail the gate.

The 120/121 and 29 counts are historical findings from the reviewed preview snapshot, not permanent constants.

## 7. Suggested test implementation

Use pgTAP for database-level assertions plus integration tests that call the same RPC/API surfaces used by the application.

Suggested test groups:

- `authorization_owner_admin.test.sql`
- `authorization_membership_revocation.test.sql`
- `authorization_platform_support.test.sql`
- `authorization_tenant_isolation.test.sql`
- `authorization_roster_assignment.test.sql`
- `ecr_filing_verification_correction.test.sql`
- `ecr_release.test.sql`
- `audit_acl_and_writer_compatibility.test.sql`
- `legacy_retirement_stage_order.test.sql`
- `migration_lineage_and_defaults.test.sql`

Each test should:
1. Create isolated fixtures inside a transaction where possible.
2. Set JWT claims and database role exactly as the production request path does.
3. Exercise both RPC and direct table/storage access paths.
4. Assert denial and unchanged state for forbidden actions.
5. Assert positive behavior for the intended authorized actor.
6. Roll back fixtures and avoid external side effects.
7. Avoid relying solely on frontend-hidden controls.

## 8. Release gates

A gate is not passed by code inspection alone.

- **G0 — lineage:** preview migration history and live schema are reconciled; roster effects are preserved; no migration number collision remains.
- **G1 — test harness:** isolated database can be provisioned reproducibly; fixture identities are synthetic.
- **G2 — role governance:** Owner/Admin/Teacher/Principal/platform/support boundaries pass positive and negative tests.
- **G3 — tenant and assignment authorization:** all direct and transitive policies/helpers pass; observer is excluded from write paths; substitute filing rule passes.
- **G4 — audit and ACL:** audit append-only behavior is proven against SQL ACLs, not just triggers; trusted writers remain functional; default ACLs are least privilege.
- **G5 — legacy retirement:** Stage 3A → Stage 4 → Stage 5 → Stage 6 is proven in order.
- **G6 — ECR foundation:** source integrity, filing, independent verification, correction, consolidation, and release tests pass before pilot use.

No ECR schema migration should be authored as an implementation step until G0–G4 have an approved design and the user explicitly authorizes implementation. No Stage 3A/4/6 migration should be applied to preview or production without separate explicit approval.

## 9. Open policy decision — adviser roster-editor authority

**Unresolved; intentionally not assumed by this test plan.**

Two possible policies remain:

- **Option A — Owner-only:** only the school Owner can grant/revoke adviser roster-editor delegation.
- **Option B — Owner-controlled delegation:** the Owner explicitly grants a named Admin the ability to grant/revoke adviser roster-editor delegation; that Admin can then manage only the delegated roster-editor assignments.

The existing preview RPC currently allows an actor with `academics.manage` to grant/revoke. That existing behavior is not evidence that either option has been approved. Keep the current policy marked as a known gap until the user chooses. Tests AUTH-022 must not be treated as passed until the policy is decided and implemented.

## 10. Current implementation status

- This document is a test specification, not a test suite.
- No SQL, application code, migrations, Supabase data, storage objects, permissions, or hosted settings were changed for this work.
- No tests were executed against preview or production.
- No PR was opened; no merge or deployment occurred.
