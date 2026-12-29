# Legacy code and workflow inventory

Date: 2026-12-29. Companion to [legacy-workflow-audit-and-transition-plan.md](legacy-workflow-audit-and-transition-plan.md); scope is set by [product-scope-pdf-records.md](product-scope-pdf-records.md).

Class: **A** active and required; **B** kept for history; **C** obsolete, safe to retire now; **D** unused, harmless; **E** needs dependency work or a decision.

| Item | Location | Callers | Database | Alignment | Risk | Class / action |
|---|---|---|---|---|---|---|
| Calculation engine | `src/features/grading/` | gradeSubmission, policies, gradebook, records, readiness | none | Conflicts | High | E: retire with package F |
| Submit/calculate endpoint | `server/gradeSubmission.ts`, `/api/teacher/gradebook/submit` | Teacher gradebook | `computed_results`, `submit_grade_batch` | Conflicts | High, **callable** | E |
| Teacher gradebook (score entry) | `TeacherGradebookPage` | production route | `assessment_items`, `assessment_scores` | Conflicts | High, **writes directly** | E |
| Sandbox gradebook | `GradebookPage` | development only | none | Conflicts | Low | E |
| Grading rules screens | `ProductionGradingConfigurationsPage`, `PoliciesApprovalsPage` | production, development | `grading_configurations*` | Conflicts | Medium | E |
| Grade review and publish | `GradeSubmissionReviewPage` | production route | `review_/publish_grade_submission`, `report_snapshots` | Model is legacy | Medium | A until replacement; history B |
| Student published records | `StudentAcademicRecordsPage` | production | `report_snapshots` | Read-only | Low | B: keep |
| `revise_computed_result` | migration 0010 | **none in app** | `result_revisions` | Obsolete | Revoked in 0033 (not applied to hosted) | B: keep revoked, do not drop |
| Excel Template Lab and inspector | `features/templates`, `server/templateInspector.ts` | production route, API | `excel_template_*`, `educore-templates` | Conflicts | Medium | E |
| Excel bulk enrollment | `EnrollmentTab` | production | enrollment RPC | Not in scope doc for rosters | Low | E: keep until PR #31 replaces |
| Dev-only portals and localStorage app | Admin, Student, Applicants, SchoolHub, Overview, Records pages; `features/school` | development build | none | Mocked | Confusing | E: remove as real screens land |
| XLSX report export service | `features/reports/reportExportService.ts` | no page import found (test only); `/api/reports/xlsx` live | none | Partly | Low | E |
| Blueprint pages and data | Architecture, Database, PolicyModel, Roadmap pages, `src/data` | development routes | none | Stale | Low | D |
| `ProtectedRoute` | `features/auth` | none | none | n/a | none | **C: removed** |
| `@google/genai`, `dotenv` | `package.json` | no imports (PR #19 calls Gemini with `fetch`) | none | n/a | Supply chain | **C: removed** |

## Permissions that serve the old workflow

`assessments.manage_assigned` (teacher), `assessments.read_school`, `grading.draft`, `grading.approve`, `grading.read_assigned`, `templates.manage`. Some are also used by storage, template policies, and `assessments.manage_assigned` guards the submit endpoint. None were deleted. Retire by removing role grants first, after package F; `results.finalize` and `results.revise` stay (protected, needed by the new workflow).

## Retirement sequence

1. Hide routes and navigation (needs decision D1).
2. Disable the submit endpoint; revoke `submit_grade_batch` and score writes; add SQL tests proving denial.
3. Keep read access to published snapshots, results, revisions and audit.
4. Move users to the PDF workflow.
5. Delete code once nothing imports it.
6. Remove role grants, then consider schema changes in a separately approved migration.

## Documentation conflicts

`README.md` project tree and `school-operations-model.md` still describe earlier phases; the latter now carries a superseded banner. Adviser PDF access differs between the scope document and a later brief (decision D3).

## Cleanup performed and tests

Removed one unused file and two unused dependencies; added scope and superseded notes. No database change, no behaviour change, no screen retired. Deferred: everything marked E. Test results are in the commit message.
