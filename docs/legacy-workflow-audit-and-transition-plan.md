# Legacy Workflow Audit and Safe Transition Plan

Status: Audit findings recorded 2026-12-28. This document is a review plan, not authorization to merge, deploy, or run database changes.

## Executive finding

The approved EduCore direction is a school records and operations system. It receives completed teacher ECR PDFs, extracts existing teacher-issued values, supports human review, and consolidates verified records. It does not calculate grades or use uploaded Excel ECR templates as operational grading rules.

The product blueprint on this branch has been updated to reflect that direction, but the application still contains reachable legacy grade-calculation and Excel-template workflows. PR #19 adds PDF ECR intake alongside those older workflows rather than replacing them. PR #19 must not be merged or deployed as-is.

## Findings

### 1. Active production workspace still exposes the legacy workflows — critical

Inspected `src/pages/ProductionStaffWorkspace.tsx` on `feat/pdf-ecr-grade-consolidation-current`:

- The `/teacher/gradebook` route still renders `TeacherGradebookPage`.
- The `/templates` route still renders `TemplateLabPage`.
- Workspace cards still describe a teacher gradebook for entering assessment results and an ECR Template Lab for inspecting Excel workbooks.

Inspected `src/pages/TeacherGradebookPage.tsx`:

- Loads enrolled learners and assessment items.
- Provides a “Calculate & submit” action.
- Describes a server-side grading engine and published grading configuration.
- This is an operational score-entry/calculation workflow, not the approved completed-PDF intake workflow.

Inspected `src/pages/TemplateLabPage.tsx`:

- Accepts `.xlsx` grading workbooks.
- Inspects workbook structure and formulas.
- Describes converting workbook mappings into grading-configuration drafts.
- This is the legacy Excel ECR template workflow and should not remain an active product workflow.

Inspected `src/pages/GradebookPage.tsx`:

- Imports and calls `calculateLearnerResult`.
- Offers blank ECR XLSX download and PDF/Excel report export.
- Refers to attached school ECR workbooks and automated weights.
- This is additional legacy calculator functionality that must be included in dependency review, even if it is not the main staff route.

**Recommendation:** Remove the legacy gradebook and Excel Template Lab from active navigation and route access as part of a reviewed application change. Keep source files, historical migrations, records, and audit data intact until dependency and data-impact reviews are complete. Do not perform destructive cleanup as part of UI deactivation.

### 2. PR #19 is additive, not a clean replacement — critical

PR #19 is titled “Build PDF ECR intake and adviser grade consolidation foundation.” Its own description says it leaves the existing grading engine and report-publication workflow untouched. Its changed files include:

- New PDF ECR upload, extraction-review, and adviser-consolidation pages.
- ECR migrations `0032`–`0041`.
- Grading-engine enforcement migrations `0030` and `0031`.
- Existing calculation-engine code and tests remain part of the branch.
- The production workspace continues to expose the legacy gradebook and Excel Template Lab.

The ECR migrations add useful PDF intake, evidence, verification, and access-control foundations, but they must be reviewed against the current product scope and the target branch's actual migration history before reuse. Do not assume that the complete PR can be merged merely because its PDF workflow avoids recalculation.

**Recommendation:** Keep PR #19 unmerged. Create a clean follow-up implementation branch from the approved product baseline, then selectively port and review only the ECR work that meets the current requirements. Exclude the legacy grading-engine enforcement migrations unless a separately approved, non-grading use is demonstrated.

### 3. ECR intake depends on an approved roster — incomplete dependency

The inspected ECR extraction worker matches extracted rows against the enrolled section roster. This is appropriate only when the roster is accurate and approved.

PR #19 does not implement the approved bulk-paste roster intake, optional PDF roster draft intake, name-format selection, correction preview, and approval workflow described in the product scope.

**Recommendation:** Treat approved roster intake as a prerequisite for dependable ECR matching. Until it exists, label existing-roster matching as dependent on the current roster process; do not describe the end-to-end workflow as complete.

### 4. Product blueprint is aligned, but blueprint alignment is not implementation

On the product-scope branch, the module and roadmap data now describe completed-PDF extraction and consolidation without grade mathematics. The README also explicitly warns that legacy Excel and calculation code remains and requires a separate review.

This is a useful documentation boundary, but it does not disable the legacy routes or calculator code. The application must be brought into alignment through a separate, tested code change.

### 5. Verification status and safety boundary

PR #19's description reports frontend CI checks, but also states that SQL integration tests have not been executed. The added structural SQL tests are not proof that RLS behavior works against a real disposable database.

No migration or database operation was performed during this audit. No deployment was made. No secrets were accessed or changed.

## Safe transition plan

1. **Keep PR #19 on hold.** Do not merge or deploy it as-is.
2. **Map the migration graph.** Compare the current approved baseline with PR #19 and identify the exact dependencies of migrations `0032`–`0041`. Separate PDF record functionality from grade-engine enforcement and other obsolete grading dependencies.
3. **Define the canonical record model.** Confirm how verified teacher-issued PDF values relate to existing grade/result tables, student profiles, class offerings, school years, periods, and audit records. Preserve existing historical values and source evidence.
4. **Implement roster intake first or as a clearly gated dependency.** Bulk paste is primary; PDF roster upload is optional. Both create editable drafts and require review/approval before enrollment.
5. **Deactivate legacy workflows safely.** Remove the legacy gradebook calculator and Excel Template Lab from production navigation and route access. Retain old source and schema until dependency review establishes what can be archived or deprecated safely.
6. **Port the PDF ECR workflow selectively.** Preserve private original PDFs, evidence-backed extraction, conservative roster matching, human review, role boundaries, immutable corrections, and verified-only consolidation. Keep external AI processing disabled by default.
7. **Keep consolidation distinct from calculation.** Consolidation maps verified teacher-issued values into the applicable school-approved report template. It must not calculate, recalculate, convert, round, or transmute grades.
8. **Test in layers.** Run frontend/unit/type/build checks first. Review SQL structurally. Run SQL/RLS integration tests only against a disposable non-production project after explicit authorization using the phrase “run non-prod.” Never infer SQL test success from frontend CI.
9. **Plan archival and retention separately.** Preserve student identity and academic/enrollment history across school years, promotion, retention, graduation, and transfer. Export is not deletion; any archival or deletion policy needs its own approval and audit controls.

## Acceptance gates before a replacement ECR PR can be considered ready

- No active staff route offers assessment-score entry and EduCore grade calculation.
- No active operational workflow uploads Excel ECR templates to configure grade mathematics.
- Completed PDF ECR upload is scoped to the assigned subject, section, school year, and period.
- Extracted values remain unverified until reviewed; evidence links back to the original PDF.
- Roster matching uses approved student identities and flags ambiguous, duplicate, missing, and unexpected learners.
- Advisers can view and flag/request corrections but cannot directly revise subject grades.
- Subject teachers or authorized administrators can revise only within granted scope, with audit history.
- Administrators retain approval and grade-release control.
- Only verified teacher-issued values enter consolidated views.
- Historical records, original PDFs, and audit history remain preserved.
- CI, SQL/RLS verification status, and any untested integrations are reported accurately.

## Explicit non-actions

This audit does not authorize merging or closing PR #19 or PR #22, running migrations, modifying database records, deleting legacy code or data, changing Render settings, or deploying the application.
