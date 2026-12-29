# Product workflow integrity audit

Date: 2026-12-29 (Asia/Manila). Code base: `feat/wp2-school-admin-lifecycle` (b108f06). Open branches are noted where they change the answer.

**Method:** code and schema inspection, unit tests, type check and build on this branch, plus the SQL tests from the two security audits (local PostgreSQL). **No browser end-to-end run and nothing against a hosted project**, so no workflow below is "verified end to end".

## Verdict

**The application on this branch cannot run the approved workflow.** It has no completed-ECR PDF intake, verification or consolidation, and it still does the opposite of the main product rule: teachers enter scores and EduCore computes, converts and publishes grades. The PDF workflow exists partly on unmerged PR #19; reviewed roster intake on unmerged PR #31.

Also easy to miss: **the production build is much smaller than the preview.** Production has sign-in, password reset, seven staff screens and a student records page. The dashboard, records/reports page, school chat, school registration, student portal, applicant portal and admin portal are development-only and keep data in the browser.

## 1. Feature inventory

Status key: **V** implemented and verified; **I** implemented, not fully verified; **P** partial; **M** UI only / mocked / development-only; **X** missing; **D** intentionally deferred.

| Feature | Status | Note |
|---|---|---|
| Sign-in, password reset | I | Supabase Auth |
| Cross-school database isolation | V (local) | See security audit |
| Teacher and student invitations | I | Express endpoints with server service key |
| School creation / onboarding | M | Registration screen is development-only |
| Role assignment, admin appointment, suspend account | X (UI) | Database guards exist; no screen calls them |
| School years, periods, grade levels, curricula, subjects | I | Mostly create-only |
| Sections, advisers, class offerings | I | One primary teacher; no co-teacher or substitute screen |
| Single student enrollment | I | Via RPC |
| Edit a student's name, number or LRN | X | No screen writes `student_profiles` after creation |
| Excel roster upload | I | Saves records; not part of the approved direction |
| Pasted roster | P | Preview only, saves nothing (PR #31 adds drafts and approval) |
| PDF roster | X here | PR #31 |
| Section transfer, promotion, retention, graduation, transfer-out | I | SQL boundary tested for the RPCs |
| Completed ECR PDF intake, extraction, review, verification | X here | PR #19 |
| Score entry and computed grades | I | **Conflicts with product rules** |
| Grade review and publish | I | For computed results only |
| Grading rule configuration (weights, conversion) | I | **Conflicts with product rules** |
| Consolidated grade view and template builder | X | Template Lab inspects Excel ECR files; it is not the builder |
| Policy registry | I | |
| Announcements | I | Chat is development-only |
| School logo, colours, typography | X | Theme preference is stored in the browser only |
| CSV class lists, masterlist, progression reports | I | |
| XLSX report export | P | Endpoint and service exist; no page imports the service |
| Grading slips, QR document validation | X | |
| Attendance, student QR | X | No tables. No hardware decision needed yet |
| School-year export and archive | X | |
| Parent portal | D | Needs product approval |

## 2. Role journeys

| Role | Works (I) | Missing | Concerns |
|---|---|---|---|
| School admin | Academic setup, enrollment, progression, invitations, announcements | School identity, role management, roster approval, consolidation templates, exports | Must not be able to escalate (audit 2) |
| Subject teacher | Gradebook score entry and submission | ECR upload, extraction review, verification feedback, correction requests | Core journey is the wrong one |
| Class adviser | No dedicated screen; can read by permission | Section roster view, consolidated grades, correction requests, grading slips | PR #19 lets every adviser open subject PDFs |
| Reviewer | Grade Review screen (computed results) | Source-evidence comparison | Permission is `results.finalize`, so reviewing and releasing are not separated |
| Principal / release officer | Publish computed results | Consolidated summary, audited delegation, audit viewer | No delegation record |
| Student | Own official published snapshots | Attendance, schedule, announcements, documents | The richer student portal is mocked |
| Parent/guardian | None | Whole module | Proposed only; needs consent and linking design |

## 3. Roster and enrollment (13 steps)

Steps 1-2 and 10-11 work (create structure; enroll one at a time or from Excel). Steps 3-9 (paste or PDF, draft, review, correct, duplicates, approve) do not exist on this branch beyond a non-saving preview. Step 12 (adviser receives roster) has no screen. Step 13 (identity across years) is supported by the data model; there is no merge or existing-learner matching in the intake path. PR #31 targets 3-9 but its five newest commits are unreviewed and its SQL has never been run.

## 4. ECR PDF lifecycle (16 steps)

Not present on this branch. On PR #19: steps 1-11 exist in code (upload, private storage, queued extraction, row review, correction). Problems: the teacher can verify their own submission, so steps 12-13 are not independent; steps 15-16 (release approval, student view) have no implementation; extraction depends on an external AI service with no per-school consent. Duplicate, partial, replacement and concurrency behaviour was **not executed** in this audit.

## 5. Grade consolidation integrity

- Active computation: `server/gradeSubmission.ts` calls `calculateLearnerResult` and writes `computed_results`; the Gradebook and Grading Rules screens drive it. **Active, not dormant.**
- `revise_computed_result`: execution revoked in migration 0033 (not yet applied to any hosted project).
- `submit_grade_batch` may fail on Supabase because it calls `public.digest` (inferred, not executed).
- Consolidation of teacher-issued values does not exist here.

## 6-7. Template builder and school identity

Both missing. None of the version, immutability, applicability or branding requirements is implemented.

## 8. Reports and documents

CSV exports respect the signed-in user's database access. Published snapshots are immutable and marked official. There is no grading slip, no QR validation and no download audit. Do not describe QR validation as available.

## 9. Attendance and QR

Missing entirely.

## 10. School-year transition

Promotion, retention and placement work through the database. Export deadlines, reminders, archive and retention review are missing. Nothing blocks next-year setup on exports.

## 11. UX defects (from inspection, not a usability test)

1. No way to correct a misspelled learner name: the most important gap for a registrar.
2. "Enroll Students" asks for Excel, against the paste-first direction.
3. Roster preview sits beside working enrollment controls and saves nothing.
4. Screens named "Grade review & publishing" and "Grading rules" describe the retired model.
5. Single 2.0 MB JavaScript bundle (567 kB gzipped); slow on school connections.

Mobile layout and accessibility were **not** assessed.

## 12. Tests and outcomes (this branch, local)

| Check | Result |
|---|---|
| `tsc --noEmit` | pass |
| `vite build` | pass, large-chunk warning |
| Unit tests before this audit | 67 of 68 (`rosterParser` name key) |
| Unit tests after fix | 68 of 68 |
| SQL tests | see security audit |
| Browser / end-to-end | not run |

## 13. Fix implemented

`rosterNameKey` dropped empty parts, so a blank middle name shifted the suffix into its position. Now positions are kept, matching the fix already on PR #31.

No labels or navigation were changed: hiding the grade-computation screens is a product decision (below).

## 14. Roadmap

| Order | Package | Size |
|---|---|---|
| 1 | Land the open PR stack in order, with SQL run on `educore-preview` | M |
| 2 | Roster intake (PR #31): review, run SQL, add learner correction | M |
| 3 | Decide PR #19: keep its upload/review; add independent verification, release approval, per-school AI consent or manual entry only | L |
| 4 | Retire computed-grade screens and endpoint once 3 works | M |
| 5 | Role management and admin appointment screens | M |
| 6 | Consolidated view, then template builder, then grading slips | L |
| 7 | School identity; attendance; year-end export | M each |

**Decisions for Wil:** (a) hide score entry and grading rules now, or only after PDF intake works; (b) keep any external AI extraction; (c) whether Excel roster upload stays.
