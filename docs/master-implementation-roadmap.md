# Master implementation roadmap

Date: 2026-12-29. Reconciles the audits: [RPC](security-definer-rpc-audit.md), [database and tenancy](database-security-and-tenant-isolation-audit.md), [product workflow](product-workflow-integrity-audit.md), [architecture](architecture-performance-and-technical-debt-audit.md), [pilot readiness](pilot-readiness-and-disaster-recovery.md). Issues: #23, #25, #26, #27.

## 1. Current state

Nothing from WP1/WP2 is merged. All SQL results are local; hosted preview has 0030-0032 (owner-reported). The approved PDF workflow is not on any releasable branch.

## 2. Findings register

| ID | Source | Finding | Sev | Area | Depends | Action / package | Status |
|---|---|---|---|---|---|---|---|
| SEC-001 | RPC | Direct revision of finalized grades | P1 | DB | B | 0033 | Fixed on branch |
| SEC-002 | RPC | Placement changes unaudited | P2 | DB | B | 0033 | Fixed on branch |
| SEC-003 | DB | Admin can see and suspend platform owner | P1 | RBAC | B | 0043 | Fixed on branch |
| SEC-004 | DB | Admin self-assigns principal | P1 | RBAC | B | 0043; decision D2 for others | Fixed (self) |
| SEC-005 | DB | School reactivates itself; role changes unaudited | P2 | RBAC | B | 0043 | Fixed on branch |
| WF-001 | Workflow | No ECR PDF workflow here | P1 | Product | B, D | E | Open |
| WF-002 | Workflow | App computes grades | P1 | Product | D1 | F | Open |
| WF-003 | DB | Teacher self-verifies | P1 | PR #19 | | E | Open |
| WF-004 | DB | No release or reapproval | P1 | PR #19 | E | G | Open |
| WF-005 | Workflow | No learner correction, no role screens | P1 | UI | B | C, D | Open |
| SEC-006 | DB | Server-wide AI flag, no school consent | P1 | Privacy | | E | Open, off |
| ARCH-001..003 | Arch | Two apps; no lockfile; auto-deploy | P1 | Build | | A, F | Open |
| OPS-001 | Pilot | No verified backup or restore | P1 | Ops | | J | Open |
| OPS-002 | Pilot | Privacy governance not evidenced | P1 | Legal | | J | Open |
| ARCH-004..010 | Arch | Dependencies, bundle, paging, indexes, CI, tests | P2 | Build | A | A, later | Open |
| DB-001 | DB | `anon` privileges on ECR tables | P3 | DB | | E | Open |
| DB-002 | RPC | `has_permission` ignores school status | P3 | DB | | decide | Open |

No P0 found. One earlier statement was wrong and is withdrawn: school members **cannot** insert into `audit_logs` (0012 removed that).

**Requirement conflict:** `product-scope-pdf-records.md` lets class advisers download subject ECR PDFs; the audit 3 brief says only when specifically permitted. The database-audit item F7 depends on which you mean (D3).

## 3. Dependency map

```
A foundation ─► B security stack ─┬─► C accounts ─► K support access
                                  ├─► D roster ─► E ECR + verification ─► G consolidation/release ─► H reports
                                  └─► I identity                      └─► F retire computation
J operations and privacy: parallel from today; blocks real data
```
No circular dependency. F can ship early if you accept having no grade intake until E.

## 4. Order, size, parallel work

A (S-M) → B (M) → C, D in parallel (M) → E (XL) → F (M) → G (L) → H (M). I (S) any time after B. J (M) alongside everything. After pilot: K, L, M, N. Sizes are relative; E is the least certain because PR #19 has not been reviewed line by line. K moves before the pilot if the school requires it.

## 5. PR strategy

One package or slice per branch, explicit base, migration number claimed in the PR, SQL evidence required, no merge without your approval.

| PR | Recommendation |
|---|---|
| #30 CI for stacked branches | Continue, first |
| #22 product scope docs | Continue; bottom of the stack |
| #24 roster preview | Continue, after #22 |
| #28, #29 WP1/WP2 | Continue; keep draft until preview tests pass |
| #31 roster approval | Keep draft until reviewed and run |
| #19 ECR PDF | Split; do not merge as is |
| #21 DepEd calculation profile | Mark obsolete and close **if you agree**: it extends grade computation |
| #18 and older | Triage: close what `feature/school-operations-workspace` already contains (not checked here) |

Nothing was closed, merged or retargeted.

## 6. Definition of Done

Working screen; database authorization; input validation; loading, empty and error states; audit where sensitive; responsive; unit tests; SQL/RLS allow and deny tests actually run; docs; no grade arithmetic; no cross-school access; results recorded in the PR.

## 7. Minimum pilot

A, B, C, D, E, F, G, H, J. Deferred: parent portal, analytics, external AI, attendance and QR, scheduling, automation, template builder beyond one fixed school-approved layout.

**Honest scope note:** that is a large pilot for one person with AI helpers. A smaller first pilot is roster plus PDF filing and retrieval with manual value entry and independent verification: no extraction, no AI. Recommended.

## 8. Decisions (2026-12-29)

- D1 Hide score entry and grading rules: **yes** (production screens hidden; submit endpoint returns 410 and migration 0044 blocks score, result and grading-rule writes; not applied to any hosted database).
- D2 Protected roles: **the Owner grants admin privilege**. Package C must implement this; it replaces the two-person appointment in WP2, so decide before PR #29 merges.
- D3 Advisers download subject ECR PDFs: **yes**; no changes to others' entries without permission. Audit item F7 is closed; download auditing remains.
- D4 External AI extraction: open, not needed for the pilot. Keep off.
- D5 Smaller first pilot (roster plus PDF filing, manual entry, second-person check, no AI): **yes**. This drops extraction from package E.
