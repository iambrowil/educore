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


## 11. Existing repository test coverage audit (2027-01-02)

The branch already has a PostgreSQL CI harness. `scripts/test-sql.sh` creates a local throwaway database, applies the branch migration files, and runs SQL tests at deliberate checkpoints. The GitHub Actions database job uses a disposable PostgreSQL service; it does not connect to EduCore Preview or production.

Relevant existing tests were inspected directly:

| Existing test | What it currently proves | What it does not prove |
|---|---|---|
| `0001_identity_rls_isolation_test.sql` | Basic two-school RLS isolation and cross-school membership/role boundaries | Current Owner model or all current policy/helper paths |
| `0004_grading_and_results_rls_test.sql` | Historical grading-config workflow; audit UPDATE/DELETE trigger behavior when run as the database owner | Authenticated audit ACL denial, TRUNCATE denial, trigger-creation denial, or preservation of all trusted writers |
| `0024_protected_role_and_permission_boundaries_test.sql` | Direct school_admin assignment blocked; protected `results.revise` cannot be mapped to a custom role; ordinary academic permission remains delegable | Admin assigning the global Principal role to a *different* member; full effective-permission-based protection |
| `0025_school_admin_appointment_lifecycle_test.sql` | Legacy two-person platform appointment flow, self-approval denial, last-Admin guard, non-transferable Admin assignment | Approved single-Owner appointment model; Owner/Admin authority boundaries as currently decided |
| `0027_security_definer_rpc_behaviour_test.sql` | Selected SECURITY DEFINER RPC behavior and authorization boundaries | Exhaustive 22-function / 120-policy dependency coverage |
| `0037_tenant_isolation_and_access_change_test.sql` | Cross-school access matrix, platform-owner visibility/protection, audit attribution, and denial of an Admin self-assigning Principal | Admin assigning Principal to another member; ordinary Teacher membership status/effective-date changes; every transitive policy path |
| `0039_stage3a_legacy_write_containment_test.sql` | Stage 3A legacy write-containment behavior | Preview migration-lineage reconciliation |
| `0040_stage4_legacy_batch_disposition_test.sql` | Stage 4 append-only legacy disposition behavior | Real preview operator identity and data review; those are separate operational gates |
| `0042_stage6_legacy_rpc_revocation_test.sql` | Five legacy grading RPC definitions retained but not executable by anon/authenticated/service_role; server-only disposition functions remain callable by service_role | Whether the exact live preview grants match the branch before reconciliation |

### 11.1 Confirmed high-priority test gaps

1. **Principal assignment to another member:** `0037` tests an Admin self-assigning Principal and expects denial. It does not test the separate escalation path where an Admin assigns Principal to a different member. The catalog review found that the current role-assignment policy may allow this because it excludes `school_admin` and platform roles but does not reject global system roles carrying protected permissions. Add a test that attempts this exact target-member assignment and verifies denial plus unchanged `membership_roles` and effective permissions. This must be paired with the policy fix; do not weaken the test to match current behavior.
2. **Ordinary membership deactivation:** `0037` checks that an Admin cannot suspend/delete a platform-owner membership. It does not test changing an ordinary Teacher's `school_memberships.status`, `effective_from`, or `effective_to`. Add negative tests for each field and assert the membership row and history remain unchanged.
3. **Second Admin membership deactivation:** `0025` tests last-Admin protection but not an Admin attempting to deactivate another Admin while a second active Admin remains. The approved Owner-only Admin removal rule needs a dedicated denial test.
4. **Audit table ACLs:** `0004` verifies row-level UPDATE/DELETE trigger behavior as the database owner. It does not establish that authenticated/anon lack UPDATE, DELETE, TRUNCATE, TRIGGER, or REFERENCES privileges. Add catalog privilege assertions and role-context negative tests, then positive tests for each trusted writer path.
5. **System-wide grants/default ACLs:** no existing test currently proves that app roles lack unintended TRUNCATE/TRIGGER/REFERENCES/MAINTAIN across all app tables, or that both postgres and supabase_admin defaults are least privilege.
6. **Platform identity separation:** existing tests use a platform role assignment attached to a school membership. They do not prove the future independent platform-operator identity model or case-bound support access. Those tests require the approved replacement model first.
7. **ECR-specific tests:** there are no ECR filing/source/version/verification/correction/consolidation/release tables or corresponding tests in this branch yet. Do not write tests against speculative table names or create schema just to satisfy this plan.
8. **Adviser roster-editor grant authority:** existing roster tests exercise the current `academics.manage` grant path. The Owner-only versus Owner-delegated-Admin policy is still undecided, so this behavior remains a known gap, not an accepted security contract.

### 11.2 Test execution evidence

At commit `fc1a0733566dd4e05656a8788467378ec5356428`, GitHub Actions run `53311206172` completed successfully:
- Frontend tests: 42 passed across 7 test files.
- Type-check: passed.
- Production frontend build: passed.
- PostgreSQL database job: passed, including migration application and the existing SQL security test script.

This evidence proves the current branch's existing suite passes in its disposable CI database. It does **not** mean the additional tests in this plan have been implemented, nor does it validate the divergent live preview migration history or the live preview authorization state.



## 12. Fresh preview lineage checkpoint (read-only, 2027-01-02)

A fresh read-only check was made against the dedicated `educore-preview` project after the test-coverage audit. No SQL writes, migration applications, resets, or storage changes were performed.

### 12.1 Preview migration ledger

| Preview version | Recorded migration name |
|---|---|
| `20261228130840` | `0030_protected_role_and_permission_boundaries` |
| `20261228130848` | `0031_school_admin_appointment_lifecycle` |
| `20261228131552` | `0032_restrict_rls_event_trigger_execution` |
| `20261228171821` | `0042_roster_import_drafts_and_approval` |
| `20261229062037` | `roster_row_identity_redaction` |

The preview catalog confirms `roster_import_batches`, `section_roster_editors`, and `audit_logs` exist. `ecr_submissions` does not exist.

### 12.2 Branch-versus-preview divergence

The active branch contains numbered migrations `0001`–`0033`, then a branch-local `0043_hide_platform_owner_and_audit_role_changes.sql`, `0044_freeze_score_entry_and_grading_rules.sql`, and timestamped Stage 3A/4/6 migrations. It does not contain the preview's roster `0042` and identity-redaction migration effects in the same lineage.

The branch's `0043_hide_platform_owner_and_audit_role_changes.sql` is not the preview's `roster_row_identity_redaction` migration. They are different changes sharing the 0043 sequence slot across divergent work. Do not apply, rename, replay, or reconcile either migration by filename/number alone.

The live preview definition of `get_roster_import_rows(uuid)` currently returns the name/row fields and redacts `student_number`, `existing_student_id`, and `match_override_reason` for callers who lack `academics.manage`. Preserve and test this behavior during any lineage reconciliation.

The live preview definition of `set_section_roster_editor(uuid,uuid,boolean)` currently authorizes through `private.has_permission(p_school_id, 'academics.manage')`. This is the exact unresolved Owner-only versus Owner-delegated-Admin policy question; the existing implementation is not an approval of either future policy.

### 12.3 Required reconciliation work before executable governance migrations

1. Retrieve the exact source migration that produced the live `roster_row_identity_redaction` effect and compare its full SQL to live function definitions and policies.
2. Build a migration-effect ledger, not just a version-number list, for all preview-applied changes and all branch migrations.
3. Identify which branch migrations have already been applied under timestamped versions and which have not.
4. Resolve the `0043` collision by a deliberate, reviewed migration-history strategy; do not simply renumber and replay.
5. Re-run the schema, trigger, policy, function ACL, storage policy, and default-privilege inventory after reconciliation.
6. Only then establish a clean upgrade path and run the authorization regression suite on a disposable database cloned from the reconciled lineage.

This checkpoint is a read-only observation, not permission to modify preview. Preview and production remain unchanged by this work.


## 13. Exact roster migration source mapping (2027-01-02)

The source files on `feature/roster-intake-approval` have now been retrieved and compared with the live preview function definitions:

| Preview ledger entry | Source migration | Exact effect confirmed |
|---|---|---|
| `20261228171821 / 0042_roster_import_drafts_and_approval` | `0042_roster_import_drafts_and_approval.sql` at commit `9234422155e03347e0a9ec4ad0829627892bd46f` | Creates roster tables, helpers, RPCs, private roster bucket and its object policies |
| `20261229062037 / roster_row_identity_redaction` | `0043_roster_row_identity_redaction.sql` at the same roster branch commit | Replaces `get_roster_import_rows(uuid)`, redacts student number/existing learner ID/override reason for non-`academics.manage` users, and revokes direct authenticated SELECT on `roster_import_rows` |

The current live preview definition of `get_roster_import_rows(uuid)` matches the retrieved identity-redaction source in its authorization predicate, admin determination, selected fields, and conditional redaction. The preview also has the expected roster tables and the redaction function. This establishes a strong source-to-live mapping for the two roster changes; it is not a complete schema equivalence proof for all objects created by 0042.

### 13.1 Important implementation details from source review

- Roster source migration 0042 explicitly says its version was chosen to avoid collision with 0030–0041 on the ECR branch. Its comment assumes the ECR branch owns those versions, but the current active branch has gaps 0034–0042 and does not contain those ECR migrations.
- `roster_import_files.client_sha256` is browser-computed metadata. The source itself states the database cannot verify the file bytes. It must not be represented as a server-verified integrity checksum.
- `roster_import_events.row_id` is nullable and has no foreign key to `roster_import_rows`; it has a composite school/batch foreign key only. Decide whether to preserve, constrain, or redesign this relationship before extending the event model to ECR.
- `set_section_roster_editor` currently grants/revokes through `academics.manage`. This remains an unresolved policy gap pending the Owner-only versus Owner-delegated-Admin decision.
- `approve_roster_import` performs enrollment writes and is an important production workflow. Preserve its current behavior and role checks while reconciling migration lineage; do not replace or replay it casually.

### 13.2 Reconciliation conclusion

We can now map the preview's two roster ledger entries to their source files with high confidence. The broader preview/branch divergence remains unresolved: the preview has timestamped versions and the branch has a conflicting 0043 security migration plus later legacy-retirement migrations. The next safe step is to create a complete migration-effect matrix and a disposable upgrade rehearsal. Do not modify preview migration history or apply SQL as part of that rehearsal.


## 14. Migration-effect matrix and unresolved baseline provenance

The preview migration ledger contains only five entries. This is not enough evidence to assert that migrations 0001–0029 were applied through the normal Supabase migration mechanism, even though many corresponding schema objects exist in the live catalog.

| Change set | Branch source | Preview ledger evidence | Reconciliation status |
|---|---|---|---|
| Core schema 0001–0029 | Numbered files 0001–0029 | No corresponding entries in the retrieved preview ledger | **Unknown provenance.** Determine whether these objects came from a baseline restore, manually applied SQL, a different migration history, or another deployment process. |
| Governance 0030–0032 | Numbered files 0030–0032 | Three timestamped entries with matching migration names | Name/version mapping exists; verify full source-to-live effect before treating as equivalent. |
| Revision hardening 0033 | `0033_rpc_hardening_revision_restrict_enrollment_audit.sql` | No preview ledger entry | Not shown as applied. Live function grants and triggers must be compared directly. |
| Roster 0042 | Roster branch `0042_roster_import_drafts_and_approval.sql` | Timestamped entry named `0042_roster_import_drafts_and_approval` | Strong source mapping; complete object-by-object comparison still required. |
| Roster identity redaction | Roster branch `0043_roster_row_identity_redaction.sql` | Timestamped entry named `roster_row_identity_redaction` | Live function behavior and direct SELECT revocation match source intent. |
| Platform-owner/audit protections | Active branch `0043_hide_platform_owner_and_audit_role_changes.sql` | No matching preview ledger entry | Different migration from roster redaction; sequence collision remains unresolved. |
| Legacy freeze | Active branch `0044_freeze_score_entry_and_grading_rules.sql` | No matching preview ledger entry | Not shown as applied. |
| Stage 3A | Timestamped branch migration `20270102170000` | No matching preview ledger entry | Not shown as applied. |
| Stage 4 | Timestamped branch migration `20270102180000` | No matching preview ledger entry | Not shown as applied. |
| Stage 6 | Timestamped branch migration `20270102190000` | No matching preview ledger entry | Not shown as applied. |

### 14.1 Required provenance investigation

Before any migration plan is approved:

1. Obtain the complete `supabase_migrations.schema_migrations` ledger from every relevant environment, not just preview.
2. Inspect object creation/definition state and compare it to every source migration 0001–0033.
3. Determine whether preview's core schema was bootstrapped from a dump or applied outside the tracked migration mechanism.
4. Compare all 0030–0032 source SQL against live policies, functions, triggers, grants, and constraints.
5. Compare the complete roster 0042 effect: tables, constraints, indexes, triggers, RPC definitions/grants, RLS policies, bucket settings, and storage object policies.
6. Record each object as exact match, compatible drift, incompatible drift, absent, or unknown.
7. Rehearse the chosen forward-only reconciliation on a disposable database restored from the same baseline source. Do not repair the live ledger by inserting fake migration rows or replaying migrations until this rehearsal proves the correct path.

**Important distinction:** a migration name appearing in the ledger proves that a version was recorded, not that every live object still matches the source SQL. Conversely, an existing table/function does not prove which migration created it. Both ledger evidence and live object definitions are required.


## 15. Fresh preview catalog snapshot and deployment verification (2027-01-02)

A fresh read-only catalog snapshot was taken from Supabase project `educore-preview` (`jhtltjzucpzkxjzmozmn`). No data or schema was changed.

| Catalog area | Live count / state |
|---|---:|
| Public base tables | 52 |
| Private-schema base tables | 0 |
| Public functions | 23 |
| Public SECURITY DEFINER functions | 22 |
| Public/storage RLS policies | 121 |
| Public constraints | 393 |
| Public indexes | 162 |
| Non-internal triggers on public/storage relations | 107 |
| Storage buckets | 2 |
| Storage objects | 2 |
| Public tables with RLS enabled | 52 / 52 |
| Public tables with FORCE RLS | 0 / 52 |

The 52-table inventory includes the core academic/identity/grade tables, legacy grading and Excel-template tables, and the five roster import tables. The two private buckets remain `educore-rosters` (PDF, 10 MiB limit) and `educore-templates` (XLSX, 10 MiB limit). There is still no ECR-specific source-file bucket or ECR filing schema.

### 15.1 Function exposure re-confirmed

The live public function inventory again shows the four retired grading workflow RPCs executable by authenticated users:

- `submit_grade_batch(uuid, uuid, jsonb)`
- `revise_computed_result(uuid, text, numeric, numeric, text, jsonb, jsonb, text, text)`
- `review_grade_submission(uuid, text, text)`
- `publish_grade_submission(uuid)`

The fifth legacy boundary function `assert_teacher_offering_submission(uuid, uuid)` is also SECURITY DEFINER and authenticated-executable. These remain preview blockers until the approved Stage 3A → Stage 4 → tests → Stage 6 sequence is reconciled and applied through a safe, reviewed migration path. This snapshot does not change the previously documented fact that the branch's Stage 6 migration revokes the legacy functions in the isolated CI lineage; it has not been applied to preview.

### 15.2 Existing Render preview service verification

Render workspace read-only inventory identified:

- `educore-preview-stage3`: `https://educore-preview-stage3.onrender.com`, branch `work/legacy-grading-retirement-sql-ci`, live deployment commit `21546822d91d7e4c9707693d4a22beeb3a499e8b`.
- `educore-preview`: `https://educore-preview-0717.onrender.com`, branch `feat/pdf-ecr-grade-consolidation-current`, live deployment commit `3587523d9b7cbc1de66605bbcd095fae338a85d7`.
- Production-named `educore`: branch `main`; not used or modified.

The Stage 3 service was opened in a browser and successfully loaded the EduCore staff login page after the free-tier wake-up delay. No sign-in or data mutation was attempted. The existing Stage 3 deployment is **not** the current `feature/accessible-school-workspace-design` branch. The active design branch has not been deployed. No Render configuration or deployment was changed.

### 15.3 CI checkpoint

GitHub Actions run `53312197103` (run #697), for commit `980efa85c64deaa9b57ea9497e3f368b7ccf8616`, completed successfully:

- database migration and SQL security-test job: success
- frontend test, type-check, and production build job: success

This is CI evidence for the isolated branch only; it is not evidence that preview's divergent migration history has been reconciled or that preview has received these changes.


## 16. Source-to-live verification of migrations 0030–0033

The four source migrations were retrieved from the active design branch and compared against a fresh preview catalog query. This is an effect-level verification of selected critical objects, not a byte-for-byte comparison of every migration effect.

| Source migration | Expected effect | Live preview evidence | Result |
|---|---|---|---|
| 0030 protected role and permission boundaries | Adds `is_protected`; protects selected permission codes; installs role-scope trigger and role assignment policies | `permissions.is_protected` exists with six protected permissions; `membership_roles_insert_admin` exists; `trg_membership_roles_protect_school_admin` exists | Core effect present. However, source policy excludes only `school_admin` and platform roles; it does not exclude other global system roles such as `principal`. This is the previously identified Principal escalation. |
| 0031 school-admin appointment lifecycle | Creates two-person appointment tables/RPCs, identity guard, last-admin guard, immutable appointment events | Appointment tables and event immutability trigger exist; membership-role protected assignment trigger exists; preview has two appointed rows and zero pending rows | Core effect present. This is the old two-person platform appointment model and conflicts with the approved single-Owner model; do not treat it as the final governance architecture. |
| 0032 restrict RLS event-trigger execution | Revokes direct API EXECUTE on `rls_auto_enable()` while preserving PostgreSQL event trigger | `ensure_rls` event trigger exists; authenticated EXECUTE on `rls_auto_enable()` is false | Expected effect confirmed. |
| 0033 RPC hardening and enrollment audit | Revokes authenticated EXECUTE on `revise_computed_result`; creates `private.audit_section_enrollment()` and enrollment audit trigger | Authenticated EXECUTE on `revise_computed_result` is still true; private audit function absent; enrollment audit trigger absent | **Not applied in preview**, consistent with the absence of a 0033 ledger entry. |

### 16.1 Important interpretation

- Preview's three timestamped governance ledger entries correspond to the source migration names and selected critical effects are present.
- 0030's presence does not mean the role-assignment policy is safe: its original design leaves a global-system-role assignment path open.
- 0031's presence does not make the two-person appointment model acceptable under the approved single-Owner direction. Preserve historical records but replace authorization through a separately reviewed migration design.
- 0032's function-execution hardening is present.
- 0033 is absent and its critical expected effects are also absent. Do not apply 0033 as-is without reviewing its audit writer implications and the current branch's later audit-trigger work.
- Two appointed legacy Admin rows were observed as an aggregate only. No profile names, email addresses, or identifiers were queried.

This narrows the lineage problem: the preview has selected governance effects from 0030–0032, lacks 0033, and has separately applied roster 0042 plus identity-redaction. It still does not establish the provenance of core migrations 0001–0029 or prove full object equivalence.


## 17. Latest verification checkpoint

Commit `686adfced30cfa00b0b88033219fb5169eb8bb1f` (the source-to-live migration verification update) passed GitHub Actions run `53312756838` / #699:

- database job: success
- frontend tests: success
- TypeScript type-check: success
- production frontend build: success

The branch remains isolated. The commit changes documentation only. No preview or production database writes, migrations, service configuration changes, deployment, PR creation, or merge occurred.



## 18. Source-to-live checkpoint for migrations 0011–0029 (2027-01-02)

The source SQL files 0011–0029 were retrieved from the active design branch. A read-only preview catalog query checked selected objects created or modified by this range. This is a presence and selected-definition review, not a complete schema equivalence audit.

### 18.1 Selected object presence

| Object family | Selected source objects checked | Live preview result |
|---|---:|---|
| Tables | 6 | 6 present: school announcements, chat messages, school report formats, grade submission batches/events, student progression decisions |
| Public functions | 10 | 10 present: legacy grade submission/review/publication and revision functions, teacher-offering assertion, student enrollment, existing-student placement, section transfer, single and batch progression |
| Triggers | 11 | 11 present: report snapshot preparation, immutable grade-submission events, submitted evidence locks, grading approval separation, template reviewer attribution, grading-config submission integrity, announcement author attribution |
| Named policies | 13 | 13 present across announcements, chat, report formats, report snapshots, assessment/result reads, and progression decisions |

All selected objects were found by name. The live definitions and ACLs still require a full source-to-live comparison before any migration replay or ledger repair.

### 18.2 Selected live authorization observations

- The student enrollment, existing-student placement, section-transfer, and single-student progression RPCs are SECURITY DEFINER functions with fixed search_path values and authenticated EXECUTE grants. Each checks auth.uid() and academics.manage before school-scoped writes.
- The batch progression RPC is an invoker-security function, also with a fixed search path and authenticated EXECUTE. It checks authentication and academics.manage, validates the batch shape/size, and delegates each item to the single-progression function.
- student_progression_decisions has an authenticated SELECT-only policy for actors with academics.read or academics.manage; direct authenticated INSERT/UPDATE/DELETE are revoked in source migrations 0024–0025. The function-mediated write path is intentional and should be regression-tested.
- The live assessment_scores and computed_results read/write policies still depend on private.is_assigned_teacher. The previously documented role-filter gap therefore affects these existing academic paths too, not only the proposed ECR filing capability: observer assignment rows are not excluded by the current helper. Preview currently has zero teacher_assignments rows, so this is a reachable authorization defect in policy logic, not evidence of an observed observer access event.
- report_snapshots currently has both report_snapshots_insert_authorized and report_snapshots_insert_draft_only. Their live WITH CHECK expressions are identical: generated actor must equal auth.uid(), is_official must be false, and actor must have results.read_school or be assigned to the offering. This is redundant permissive-policy duplication, not an additional permission grant beyond the same predicate. Reconcile it in a separately reviewed cleanup after the report-snapshot migration lineage is established.
- The expected report_snapshots_insert_draft_only policy remains present alongside the later report_snapshots_insert_authorized policy. The current live predicates are equivalent; do not infer that the later migration fully removed the earlier named policy.

### 18.3 What this does and does not establish

This checkpoint increases confidence that selected 0011–0029 effects exist in preview. It does not establish:

1. Every column, default, constraint, index, trigger body, policy expression, function body, grant, or storage rule matches source.
2. That every migration 0011–0029 was applied in source order or through the tracked migration system.
3. That later migrations did not intentionally replace or alter earlier effects.
4. That the active branch can safely replay any of these migrations against preview.

The next reconciliation pass should compare exact live function definitions and grants, complete policy sets per affected table, trigger definitions, table columns/constraints/indexes, and the migration ledger. Continue to use a disposable database for any forward-only reconciliation rehearsal. No live SQL, schema, data, grants, or migration ledger was changed during this checkpoint.



### 18.4 Report-snapshot ACL and immutability boundary

A separate read-only inspection of live `report_snapshots` found:

- The table has RLS enabled and four authenticated policies: two equivalent draft-only INSERT policies and two SELECT policies. There is no authenticated UPDATE or DELETE policy.
- Nevertheless, table-level grants include UPDATE, DELETE, TRUNCATE, TRIGGER, and REFERENCES for authenticated; anon also has broad table-level grants including INSERT, UPDATE, DELETE, TRUNCATE, TRIGGER, REFERENCES, and SELECT.
- The enabled `trg_report_snapshots_immutable` trigger calls `private.prevent_mutation()`, which raises on row-level UPDATE/DELETE. The trigger does not protect against TRUNCATE. RLS does not govern TRUNCATE either.
- The INSERT preparation trigger validates the actor and tenant references and computes a checksum, but it does not itself enforce the official-snapshot transition policy. That protection is expected from the separate Stage 3A/Stage 4 work, which is not present in preview.

Interpretation: the missing UPDATE/DELETE policies deny ordinary row-level mutation through RLS for these API roles, and the row trigger adds a second guard. The broad TRUNCATE privilege remains a distinct table-ACL defect; do not describe this table as fully immutable or treat its row trigger as complete protection. Include report_snapshots in the dedicated existing-table ACL remediation and test TRUNCATE denial independently of row-level UPDATE/DELETE denial. No privilege, policy, trigger, or data change was made.


## 19. Membership, role-assignment, and audit ACL source-to-live checkpoint (2027-01-02)

A read-only inspection of live policies, triggers, and effective table privileges was performed against the educore-preview project. No SQL writes, grants, policy changes, or data changes were made.

### 19.1 Live policy findings

| Table | Live policy behavior | Governance implication |
|---|---|---|
| school_memberships | Authenticated INSERT and UPDATE policies authorize actors with memberships.manage; UPDATE checks the same permission in both USING and WITH CHECK. | The database still permits the broad membership-management path. This conflicts with the approved model in which Owner controls Admin appointment/removal and delegated Admin may only revoke an ordinary Teacher role assignment. |
| membership_roles | INSERT and UPDATE policies authorize memberships.manage and permit any role that is not school_admin, is not a platform role, and is global or belongs to the same school. | The predicate does not exclude other global system roles or evaluate their effective protected permissions. The global principal role therefore remains assignable through this path, consistent with the previously documented escalation. |
| audit_logs | The only authenticated row policy is scoped SELECT through audit.read (plus the legacy platform-super-admin predicate). No client INSERT/UPDATE/DELETE policy is present. | RLS alone is not the full audit integrity boundary; effective table privileges must also be constrained. |
| report_snapshots | Two equivalent draft-only INSERT policies and two SELECT policies remain; no authenticated UPDATE/DELETE policies. | Policy duplication should be cleaned up only after migration lineage is reconciled. |

The live membership_roles_insert_admin and membership_roles_update_admin predicates explicitly check the role key and platform flag, but not is_system_role or the role's effective permission set. The existing prevent_generic_school_admin_assignment() trigger only applies special handling to the school_admin role key; other role keys pass through. The role-scope trigger prevents cross-school role assignment but permits a global role where its school_id is NULL.

### 19.2 Trigger coverage and limits

- school_memberships has identity immutability, school-id immutability, updated-at, and last-Admin protection triggers. The last-Admin trigger prevents removal of the final active School Admin; it does not establish Owner authority or prevent an Admin from deactivating another member when another Admin remains.
- membership_roles has last-Admin protection, school-id immutability, the legacy school-Admin appointment guard, role-scope validation, and updated-at triggers.
- No dedicated append-only audit trigger was found on school_memberships or membership_roles in the inspected live trigger inventory. The trigger list does not provide an audit trail for each membership/role INSERT, UPDATE, or DELETE.
- audit_logs has a BEFORE UPDATE OR DELETE trigger that raises through private.prevent_mutation(). It does not intercept TRUNCATE.
- report_snapshots has the same row-level UPDATE/DELETE protection limitation; TRUNCATE is not blocked by that trigger.

### 19.3 Effective table privilege findings

The live effective-privilege check reports the following for the inspected tables:

- anon and authenticated both retain SELECT, UPDATE, DELETE, TRUNCATE, TRIGGER, and REFERENCES on audit_logs.
- anon and authenticated both retain INSERT, UPDATE, DELETE, TRUNCATE, TRIGGER, REFERENCES, and SELECT on membership_roles.
- anon and authenticated both retain INSERT, UPDATE, DELETE, TRUNCATE, TRIGGER, REFERENCES, and SELECT on school_memberships.
- anon and authenticated both retain INSERT, UPDATE, DELETE, TRUNCATE, TRIGGER, REFERENCES, and SELECT on report_snapshots.
- service_role has broad privileges on these tables. Review it separately against the trusted server-writer paths; do not blanket-revoke it as part of app-role hardening.

These are SQL table-level grants, not proof that anon can read or mutate arbitrary rows through PostgREST: the inspected tables have RLS and no anon row policies. However, RLS does not constrain TRUNCATE, and broad TRIGGER/REFERENCES grants are unnecessary application-role capabilities that must be removed through a tested ACL migration. The authenticated row policies also do not make direct membership writes acceptable under the approved Owner/Teacher governance model.

### 19.4 Required repair and regression gates

1. Reconcile migration provenance before authoring or applying a repair migration.
2. Remove direct authenticated membership INSERT/UPDATE paths and replace them with narrow, reviewed Owner-governed RPCs; ordinary delegated Admin must not alter membership status or effective dates.
3. Replace generic role assignment with an explicit role-grant authority model that rejects all system roles and all Owner-only/protected capabilities unless a dedicated Owner-controlled grant record authorizes the exact capability and scope.
4. Preserve legacy appointment/history records as historical evidence; do not treat the two-person school_admin_appointments mechanism as the approved future Owner model.
5. Add append-only, actor-attributed audit events for membership and role lifecycle operations through the authorized server-side workflow.
6. Revoke app-role TRUNCATE, TRIGGER, REFERENCES, and other unneeded table privileges; remove anon access to private school tables at the ACL layer while retaining only deliberately public access.
7. Test both direct table paths and RPC paths. Include Admin assigning Principal to another member, Admin deactivating a Teacher, Admin deactivating another Admin while a second Admin exists, Owner appointment/removal, and narrowly delegated Teacher role revocation.
8. Test audit writer compatibility after ACL hardening, including every trusted trigger/RPC writer. Test UPDATE, DELETE, TRUNCATE, and trigger-creation denial separately.

**Conclusion:** the current preview authorization state is not compliant with the approved single-Owner governance model. This checkpoint records the live evidence only; it does not authorize or implement the remediation. No preview or production database changes, migrations, deployments, PRs, or merges occurred.


## 20. Custom-role protected-capability escalation checkpoint (2027-01-02)

A read-only inspection of the live educore-preview permission catalog and RLS policies found an additional privilege-escalation path. No database writes or changes were made.

### 20.1 Live policy chain

The current live policies establish this chain:

1. role_definitions INSERT/UPDATE permits an actor with roles.manage to create or edit school-scoped roles, provided is_platform_role=false and is_system_role=false.
2. role_permissions INSERT/DELETE permits an actor with roles.manage to attach or remove a permission on a school-scoped custom role only when permissions.is_protected=false.
3. membership_roles INSERT/UPDATE permits an actor with memberships.manage to assign a role other than school_admin, provided it is not a platform role and its school scope matches the membership school (or is global).
4. The live school_admin role has roles.manage and memberships.manage. The live permission catalog confirms both capabilities are assigned to school_admin.

### 20.2 Permission catalog gap

The live permissions table marks the following high-impact capabilities as not protected:

- grading.approve
- grading.draft
- academics.manage
- assessments.manage_assigned
- assessments.read_school
- policies.manage
- school.manage
- students.manage_lrn
- templates.manage

In particular, grading.approve is assigned to the global principal role in the current catalog, but is_protected=false. The role_permissions policy checks only is_protected, so the policy does not prevent an Admin with roles.manage from attaching grading.approve to a school-scoped custom role. The membership_roles policy then permits assigning that custom role to a same-school member.

This is a policy-permitted escalation path; it does not depend on an existing custom role or a currently assigned Principal. The current catalog also shows results.finalize and results.revise as protected, so the finding is specifically about omitted capabilities such as grading.approve and other sensitive permission codes, not a claim that every protected permission is assignable.

### 20.3 RPC execution review

The public role/permission RPC name search returned only request_school_admin_appointment(uuid,uuid,text) and approve_school_admin_appointment(uuid,text). Both are SECURITY DEFINER, executable by authenticated and not anon, and check memberships.admin_appoint. They implement the legacy two-person school-admin appointment model and conflict with the approved single-Owner model. Their presence and EXECUTE grants do not establish that the broader role-management surface is safe; direct table policies remain the relevant custom-role path.

### 20.4 Required repair and tests

1. Replace the boolean-only is_protected flag with an explicit permission grant-authority classification and scope. At minimum distinguish platform-only, Owner-only, delegated-Admin, and ordinary role-assignment capabilities.
2. Mark grade approval/finalization, result revision/release, membership/role administration, policy administration, and other sensitive capabilities according to the approved Owner governance decisions. Do not assume every currently unprotected permission should be globally Owner-only; review the intended operational scope for each permission.
3. Reject protected capabilities in custom roles based on grant authority, not a manually maintained partial list of role keys.
4. Ensure generic role assignment cannot assign system roles or roles whose effective permission set contains Owner-only/platform-only capabilities.
5. Add negative tests: Admin cannot attach grading.approve to a custom role; cannot attach any Owner-only or platform-only permission; cannot assign a role carrying such a permission; cannot edit a role to acquire the capability after it has already been assigned.
6. Add positive tests proving an authorized Owner can grant a narrowly scoped delegated permission through the approved grant workflow, and ordinary role permissions still work.
7. Reconcile migration lineage and test all direct table and RPC paths on a disposable database before any hosted change.

**Conclusion:** the current preview's custom-role authorization is not safe for the approved governance model. A school Admin can potentially create a custom role that carries grade-approval authority because the permission catalog does not mark grading.approve as protected and the policies rely on that incomplete flag. This is a high-priority finding for remediation design, not authorization to alter the preview or production database.


### 20.5 Permission-resolution confirmation

A separate read-only inspection of private.has_permission(uuid,text) confirms that it resolves capabilities by joining the caller's active school membership to active membership_roles, role_definitions, and role_permissions, then returns true when the requested permission_code is present. It does not independently reject custom roles or inspect the permission's grant-authority classification. Therefore, once grading.approve is attached to a custom role and that role is assigned to a member, the standard permission resolver recognizes the capability. The helper also retains a private.is_super_admin() bypass, which must be addressed separately under the approved platform-operator/support separation model.


## 21. Platform super-admin identity and school-policy bypass checkpoint (2027-01-02)

A read-only inspection of live helper definitions and RLS policies confirms that the current platform super-admin model is coupled to school membership and bypasses school-level authorization. No database changes were made.

### 21.1 Identity coupling

The live private.is_super_admin() SECURITY DEFINER helper returns true when auth.uid() has an active profile, an active/in-date school_memberships row, and an active/in-date membership_roles assignment to an active global role_definitions row where school_id IS NULL and is_platform_role=true. Therefore, platform identity is not independent of school membership in the current schema: the platform role assignment is attached to a school membership, and the helper requires that membership to remain active and in date.

This conflicts with the approved target model: platform operator identity must be independent of school membership. Existing super_admin assignments must not be automatically converted into support operators or school Owners.

### 21.2 Helper-level bypass

Both private.has_permission(school_id, permission_code) and private.has_school_membership(school_id) begin with private.is_super_admin() OR the ordinary school-scoped membership/role check. Consequently, the platform super-admin predicate bypasses the normal school membership and permission requirements for any school ID passed to these helpers.

The live has_permission helper otherwise checks active profile, active/in-date school membership, active/in-date membership-role assignment, active role, matching school/global role scope, and the requested permission code. The platform bypass short-circuits all those school-specific checks.

### 21.3 Direct policy bypass surface

The live policy inventory contains explicit private.is_super_admin() alternatives in policies for audit_logs, curricula, curriculum_versions, grading_policies, membership_roles, permissions, profiles, role_definitions, role_permissions, and schools. The policies include both read and write operations. Other policies reach the same bypass transitively through has_permission or has_school_membership.

The explicit policy list is not the entire impact surface: helper-level calls can affect policies and SECURITY DEFINER functions that invoke those helpers. A complete migration repair must enumerate direct and transitive callers before changing the helper semantics.

### 21.4 Governance implications and required repair

1. Establish a platform-operator identity/authorization source independent of school_memberships. Do not infer platform identity from a school membership or global school role assignment.
2. Remove platform-operator bypass from school-level permission and membership helpers. School-level authorization must always evaluate the target school's actual membership, assignment, role, scope, and effective dates.
3. Provide support access only through explicit case-bound, purpose-limited grants with expiry, scope, actor attribution, and audit. A platform operator must not gain blanket school access merely by holding a platform identity.
4. Review profiles and school-creation policies separately: global platform operations may legitimately need narrowly defined platform capabilities, but those capabilities must not be embedded as blanket alternatives in school RLS policies.
5. Inventory every function, policy, trigger, and storage helper that calls is_super_admin, has_permission, or has_school_membership, including transitive callers. Classify each as school-scoped, platform-scoped, or support-case-scoped before altering helpers.
6. Add regression tests proving that a platform operator with no school membership cannot read or mutate school data by default; a support grant opens only the specified school/resources/actions for the approved case and period; expiry/revocation closes access; and ordinary school roles continue to work.
7. Preserve existing platform assignments and historical audit evidence during transition. Do not silently migrate them to the new operator registry or support grants.

**Conclusion:** the live preview's current super_admin helper is a broad school-level bypass and depends on an active school membership. This is incompatible with the approved independent platform-operator and case-bound support model. The finding is recorded for design and regression coverage only; no role, policy, helper, grant, or data was changed.
