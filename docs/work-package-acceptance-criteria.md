# Work package acceptance criteria

Date: 2026-12-29. Companion to `master-implementation-roadmap.md`. A package is done only if it also meets the shared Definition of Done there.

Each entry: **Problem / Now / Change / Touches / Depends / Accept / Not in scope.** Migration numbers are assigned when the branch is cut (next free: 0046). Completion evidence for all: PR link, CI run, SQL test output from `educore-preview`, screenshots for UI.

## A. Foundation (S-M)
- Problem: no lockfile, forked migrations, no SQL CI, auto-deploy.
- Now: PR #30 open; tests 0001-0004 fail.
- Change: lockfile and `npm ci`; CI for stacked branches plus PostgreSQL job; repair fixtures; disable auto-deploy.
- Touches: `package.json`, `.github/workflows`, `render.yaml`, `supabase/tests`.
- Depends: none.
- Accept: every PR runs unit, type, build and all SQL tests green; merging does not deploy.
- Not: features.

## B. Land security stack (M)
- Problem: fixes exist only on branches.
- Now: PR #28, #29 (0030-0033, 0043); hosted has 0030-0032.
- Change: apply 0033 and 0043 to preview; run all tests; merge in order.
- Touches: migrations only.
- Depends: A.
- Accept: tests 0024-0027 and 0037 pass on `educore-preview`; a school admin cannot see the platform owner or assign themself `principal` there.
- Not: two-person rule for every protected role.

## C. Accounts and roles screens (M)
- Problem: no way to appoint, suspend or offboard.
- Change: screens over existing RPCs and tables; audit viewer.
- Touches: new `src/features/accounts`; `school_memberships`, `membership_roles`, appointment RPCs.
- Depends: B.
- Accept: a suspended user's next request returns no school data; appointment needs two different people; each change appears in the viewer with actor.
- Not: parent accounts.
- Partly done (branch `feature/staff-offboarding`, migration 0045, test 0039): Staff screen to remove/restore a non-administrator's access and reassign classes and advisories, each with a required reason and audit entry. Tested on a local database and against a mocked backend only.
- Still open: appointing accounts, Owner role and admin privilege (replaces the two-person rule above), removing administrators, staff without a teacher profile, audit viewer, decision on admins assigning classes to themselves.

## D. Roster intake and student records (M)
- Problem: no approved import; no learner correction.
- Now: PR #31, unreviewed latest commits, SQL never run.
- Change: review; run tests; add audited name/number/LRN correction.
- Depends: B.
- Accept: nothing is enrolled before approval; adviser without roster permission is denied; compound surnames survive; name match alone never links; corrections keep before/after.
- Not: merging identities automatically.

## E. ECR intake and independent verification (XL)
- Problem: core workflow missing; self-verification.
- Now: PR #19 (117 commits, renumbering needed).
- Change: split into upload/storage, review, verification; reviewer must differ from submitter; audit file access; explicit `anon` revoke; AI off, or per-school opt-in record; manual entry path.
- Touches: `ecr_*` tables, `ecr-documents`, `server/ecr*`, new screens.
- Depends: B, D.
- Accept: submitter verifying own ECR is denied; adviser and other-school users cannot read extracted rows (SQL proof); a partial replacement cannot remove other learners' verified grades; with no AI opt-in no network call leaves the server.
- Not: any grade arithmetic.

## F. Retire grade computation (M)
- Problem: product rule violated in production.
- Change: remove gradebook, grading rules, Template Lab from navigation and routes; disable `/api/teacher/gradebook/submit`; revoke `submit_grade_batch` and score writes. Keep history readable.
- Depends: decision D1; ideally E.
- Accept: direct API and RPC calls are denied; old published records still display; SQL tests prove no new `computed_results`.
- Not: dropping tables.

## G. Consolidation, template builder, release (L)
- Problem: none exists.
- Change: verified-only consolidated view; versioned immutable templates; release by principal or audited delegate; revoke and re-release.
- Depends: E.
- Accept: unverified values are labelled and never released; missing subjects are blank, not zero; published template versions cannot be edited; released snapshot reproduces exactly.

## H. Grading slips and reports (M)
- Depends: G. Accept: documents state status, source version and date; downloads are audited. Not: QR validation until designed.

## I. School identity (S-M)
- Depends: B. Accept: school A's logo and colours never appear for school B.

## J. Operational readiness (M)
- Change: backups including files, restore drill, monitoring, incident contacts, privacy sign-off, training.
- Depends: can start now. Accept: a restore into a scratch project is timed and documented; DPO sign-off recorded.

## K. Developer support access (M)
- Problem: permanent global bypass.
- Change: time-limited, school-authorized, audited support sessions.
- Depends: B, C. Accept: without an open session the developer reads no learner rows.

## L. Attendance and QR (L), M. Year-end export and archive (M), N. Portals (M)
- After pilot. Specify acceptance when scheduled. Export is never deletion; no invented retention period.
