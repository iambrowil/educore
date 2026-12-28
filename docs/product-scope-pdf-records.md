# EduCore Product Scope: PDF Records, Roster Intake & School Identity

**Status:** Product-owner-approved direction (2026-12-28)  
**Applies to:** New implementation work and review of existing ECR work  
**Supersedes:** Excel-template-driven grading roadmap and manual-first student enrollment assumptions

## 1. Product definition

EduCore is a school records management system centered on PDF intake, extraction, verification, organization, consolidation, and document generation.

EduCore does not calculate, recalculate, transmute, or overwrite teacher-issued grades. Teachers continue using their existing grading process and upload completed ECR PDFs. EduCore extracts the values, checks consistency, matches learners against the approved school roster, surfaces discrepancies, and consolidates verified records.

## 2. Explicitly out of scope as active product workflows

- Excel grading-template uploads and Excel-based grading workflows.
- Dynamic grading-rule discovery, approval, or configuration as a prerequisite to ECR processing.
- Grade computation, weighted calculations, transmutation, rounding, or grade conversion.
- Replacing teachers' existing grade calculation process with an EduCore gradebook.

Historical records, migrations, audit history, and source documents must be preserved. This scope change is not authorization to delete historical data or destructive migrations. Existing Excel-related code may be deprecated or removed from active navigation and product messaging after dependency review; data removal requires a separate decision.

## 3. Student roster intake (admin PDF workflow)

The school administrator uploads a student roster PDF and supplies or confirms applicable context such as school year, grade level, and section.

The system must:
1. Validate and privately retain the source PDF with checksum/version metadata.
2. Extract student entries and relevant fields.
3. Detect or propose grade-level and section grouping when the PDF contains multiple groups.
4. Treat explicitly supplied upload context as a constraint; flag conflicting entries rather than silently overriding context.
5. Flag uncertain names, duplicates, missing required fields, and ambiguous grouping.
6. Present extracted records for authorized human correction and approval.
7. Make only the approved roster the active reference for later ECR matching.
8. Preserve source evidence, extraction version, reviewer, timestamps, corrections, and approval history.

No manual student-by-student entry is required as the normal enrollment workflow. Manual correction of extracted entries remains available.

## 4. Teacher completed-ECR PDF workflow

The teacher uploads a completed ECR PDF for an assigned subject, section, school year, and academic period.

The system must:
1. Preserve the original PDF privately.
2. Extract learner names and already-computed grade values with page/row evidence.
3. Match extracted learners against the approved roster for the relevant section and period.
4. Flag missing roster learners, unexpected names, duplicates, ambiguous matches, missing values, and subject/section/period conflicts.
5. Never infer or calculate a grade value.
6. Require authorized human review for uncertain or conflicting records before promotion.
7. Consolidate only verified extracted values.
8. Preserve extraction and correction audit history.

## 5. Roles and permission boundaries

- School administrators control roster import, approval, school-level settings, user assignments, permissions, final consolidation approval, and grade release.
- Administrators may separately grant a class adviser permission to edit the student roster for the adviser's assigned section.
- Adviser roster-edit permission is independent from subject-grade editing permission.
- Class advisers may view live/partial/final consolidated grades, download subject-teacher ECR PDFs, generate/download approved documents and grading slips, and flag/request corrections.
- Class advisers cannot directly revise subject-grade values.
- The responsible subject teacher or an authorized administrator may revise subject-grade values, subject to authorization and auditable change history.
- Permissions must be enforced by server/API and database RLS/RPC boundaries, not only by hiding UI controls.

## 6. School appearance designer

Provide a school-scoped appearance/identity area for authorized administrators.

Minimum scope:
- School logo and identity assets.
- Primary, secondary, and accent colors.
- Typography and supported appearance settings.
- Live preview before applying changes.
- Save/apply and reset-to-school-default controls.
- Strict school scoping so one school's settings cannot affect another school's interface.
- Safe defaults and accessible contrast checks/warnings.

Do not hardcode one global accent palette as the final school identity.

## 7. Core product modules

1. **Student Records & Roster Intake** — PDF roster upload, extraction, grouping, correction, approval, and enrollment history.
2. **ECR Scanner** — completed PDF upload, extraction, evidence, roster matching, and review.
3. **Grade Consolidation** — aggregation of verified teacher-issued values only; no grade mathematics.
4. **School Management** — school years, grade levels, sections, staff, assignments, and independent permissions.
5. **School Appearance** — school-specific identity and theme designer.
6. **Reports & Documents** — outputs generated from approved, verified records.

## 8. Data protection and audit requirements

- Keep uploaded PDFs in private, school-scoped storage.
- Use least-privilege access and enforce tenant isolation.
- Never expose service-role credentials to the browser.
- Treat AI extraction as untrusted input; confidence scores do not replace human approval.
- Preserve original source files and page/row evidence.
- Record actor, timestamp, reason, source/version, and old/new values for corrections and approvals.
- Use synthetic learner data in development and automated tests.
- Do not send identifiable learner information to external AI services unless the school explicitly opts in after privacy review and the integration is disabled by default.

## 9. Delivery sequence

### M1 — Product-scope correction
- Reconcile README, roadmap, module catalog, architecture, and navigation with this document.
- Mark calculation/template features as legacy/out of active scope without deleting historical data.
- Audit existing ECR implementation for manual-roster and workbook-export assumptions.

### M2 — PDF roster intake
- Design storage, extraction, review, approval, and roster-version model.
- Implement admin upload and extraction review.
- Add grouping, duplicate, uncertainty, and context-conflict handling.
- Make approved roster versions the ECR matching source.

### M3 — Adviser roster delegation
- Add a dedicated section-scoped roster-edit permission.
- Keep it independent from subject-grade edit/revise permissions.
- Enforce and test the boundary at API and database layers.

### M4 — School appearance designer
- Add school-scoped appearance settings and asset storage.
- Add preview/apply workflow and tenant-isolation tests.

### M5 — ECR pipeline alignment
- Rebase/adapt the existing ECR intake and consolidation workflow to use approved PDF roster versions.
- Remove any assumption that EduCore calculates grades or requires workbook exports.
- Complete admin approval, immutable consolidation snapshots, release, and document outputs.

## 10. Acceptance criteria

- An administrator can establish/update a section roster from a PDF, review extraction issues, and approve it without manually entering every learner.
- Multi-section PDFs can be proposed for segregation; supplied context conflicts are flagged.
- ECR extraction matches against the approved roster version and surfaces missing, unexpected, duplicate, and uncertain entries.
- No code path calculates or transmutates an uploaded grade.
- An adviser with roster-edit permission can correct the assigned section roster but still cannot revise subject grades.
- An adviser without roster-edit permission cannot change the roster.
- Subject-grade revisions remain restricted to the responsible subject teacher or authorized administrator and are auditable.
- School A appearance changes do not alter School B appearance.
- Historical grade data, source files, and audit trails remain intact.
- CI and automated tests distinguish frontend/static checks from SQL/RLS tests; no database test is claimed unless it actually ran.
