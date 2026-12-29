# Architecture, performance and technical debt audit

Date: 2026-12-29. Branch `feat/wp2-school-admin-lifecycle` plus the fixes on `docs/product-workflow-audit`. Evidence is from code, a local PostgreSQL schema and local tooling. **No load test, EXPLAIN ANALYZE or hosted measurement was done**: there is no representative dataset.

## 1. Architecture map

```
Browser (React + Vite)
  ├─ supabase-js with user JWT ──► Postgres (RLS, SECURITY DEFINER RPCs) / Storage
  └─ fetch /api/* ──► Express server.ts
                        ├─ user-JWT client (authorization)
                        └─ service-role client (invitations, computed results)
Development build only: a second, localStorage-backed app (SchoolContext)
```
This shape is sound for a small team. No queue, worker or extra service is needed on this branch.

## 2. Findings

| ID | Sev | Evidence | Impact | Action | Fixed? |
|---|---|---|---|---|---|
| ARCH-001 | P1 | Production and development run different route trees and data layers (`src/App.tsx`) | Preview shows features production lacks; double maintenance | Delete or isolate the localStorage app as real screens replace it | No |
| ARCH-002 | P1 | No lockfile is tracked | Builds are not reproducible; CI and Render can install different versions | Commit `package-lock.json`, use `npm ci` | No (own PR) |
| ARCH-003 | P1 | `render.yaml`: `autoDeploy: true` from `main` | Merging deploys, with migrations applied separately by hand | Turn auto-deploy off until migration and deploy order is defined | No (config) |
| ARCH-004 | P2 | `npm audit` on a temporary lockfile: 2 high, 1 moderate (`unzipper`, `uuid`, both via `exceljs`) | Server parses uploaded `.xlsx` | Do not `--force` (breaking downgrade). Remove with the Excel features, or replace the library. Exploitability not assessed | No |
| ARCH-005 | P2 | One JS chunk, 2,002 kB (567 kB gzip); no lazy loading | Slow first load on school networks | Route-level `lazy()`; load XLSX/PDF libraries on demand | No |
| ARCH-006 | P2 | 72 `.select()` calls in `src`/`server`, 3 use `limit`/`range` | Supabase's row cap can silently truncate large lists | Paginate students, results, audit | No |
| ARCH-007 | P2 | 59 of 134 foreign keys have no covering index | Slower joins and deletes at scale (not demonstrated) | Index the ones used by real queries, after EXPLAIN on seeded data | No |
| ARCH-008 | P2 | No React error boundary | One render error blanks the app | Add one around the route outlet | No |
| ARCH-009 | P2 | CI triggers only for `main`, `fix/**`, `test/**`, `feature/**`; no SQL tests | `feat/**` stacked PRs get no checks | Merge PR #30; add a PostgreSQL job for SQL tests | No |
| ARCH-010 | P2 | Tests 0001-0004 fail on the full schema | SQL suite cannot gate merges | Update fixtures to use the appointment flow | No |
| ARCH-011 | P3 | No generated database types | Schema drift is found at runtime | Generate types in CI | No |
| ARCH-012 | P3 | 9 files over 600 lines | Hard to review | Split when next changed | No |

Healthy: no circular imports (`madge`, 100 files); no explicit `any`; 5 `as unknown as`; type check passes; the schema uses school-scoped composite keys in most places.

## 3. Database and migrations

134 foreign keys, 5 cascading deletes. Numbering is forked: 0030-0033 and 0043 here, 0030-0041 on PR #19 (**same numbers, different content**), 0042 on PR #31.

```
0001-0029 (common) ─ 0030-0033 WP1/WP2 ─ 0043
                   └ 0030-0041 PR #19 (must be renumbered 0034+ and re-tested)
                   └ 0042 PR #31
```
`educore-preview` history was not read from this session. Per the owner it has 0030-0032.

## 4. Query patterns and scale

Screens load whole school tables and join in the browser (gradebook, grade review, academic structure). Fine for one small school; expected to hurt at thousands of learners. Permission helpers run per row in RLS; measure before changing. Load test plan: seed 3 schools × 2,000 synthetic learners, EXPLAIN the roster, gradebook and audit queries, then 30 concurrent uploads once PDF intake exists.

## 5. Background work, documents, observability

Everything here is synchronous. PR #19 adds a database-backed extraction queue inside the web process; on a sleeping free instance jobs stall. Keep original PDFs immutable, one object per submission, with SHA-256 (PR #19 does this). Logging is three `console` calls: add request IDs and error logging that never records names, LRN or payloads.

## 6. Verdict

Sound: tenant model, RLS, RPC boundary. Fragile: two apps in one, forked migrations, auto-deploy, no lockfile. Fix before a pilot: ARCH-002, 003, 009, 010. Can wait: 007, 011, 012. Do not build yet: queue infrastructure, caching layers.
