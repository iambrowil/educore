# EduCore Product Scope: PDF Records, Roster Intake & School Identity

**This is the single authoritative product-scope reference.** Where another document differs, this one applies.  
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

## 3. Student roster intake (bulk paste primary, PDF optional)

Authorized administrators, and advisers with the separately granted roster-edit permission, can create a draft roster import using either:
- **Bulk paste (primary):** paste a copied class list into a large text area.
- **PDF upload (optional):** upload an existing student-list/roster PDF when that is the available source.

For bulk paste, show a short format guide and let the user explicitly choose the input format before parsing. The default format is surname first, followed by a comma, then given name and middle initial/name (for example: `Dela Cruz, Juan D.`). Offer these supported formats:

- **Surname, Given Name Middle Name/Initial (default):** one learner per line, e.g. `Dela Cruz, Juan D.` or `Santos, Maria Clara Reyes`.
- **Given Name Middle Name Surname:** one learner per line, e.g. `Juan Dela Cruz`; because natural-language names can be ambiguous, show uncertain splits for correction.
- **Separate columns:** tab-delimited or copied table columns in the selected order (Surname | Given Name | Middle Name/Initial | Suffix). Let the user confirm/map the column order before parsing.

The parser must preserve compound surnames such as `Dela Cruz`, must not silently guess ambiguous name boundaries, and must retain every raw source line. Show surname, given name, middle name/initial, and suffix as separate editable fields where applicable. A format guide with copyable examples should remain visible beside the paste area.

The importer must:
1. Require the user to select school year, grade level, and section from the school's configured options before approval.
2. Require an explicit input-format selection for pasted lists; provide a brief guide and examples for each supported format.
3. Parse pasted lines and/or extract entries from a PDF into a draft import; never enroll records immediately.
4. Support compound surnames and middle initials, while flagging incomplete or ambiguous name components instead of silently guessing.
5. Display a reviewable preview with the original line/source evidence, proposed name fields, and parsing warnings.
6. Allow administrators and class advisers with the separately granted, section-scoped roster-edit permission to correct individual name fields, resolve duplicates, and handle incomplete names before approval. Do not give an adviser roster-edit rights merely because they can view a class.
7. Validate and privately retain an uploaded PDF source with checksum/version metadata when PDF intake is used.
8. Flag duplicate identities, missing required fields, and conflicting school-year/grade/section context.
9. Make only approved records the active roster for later ECR matching.
10. Preserve source text/file, selected format, extraction/parser version, reviewer, timestamps, corrections, and approval history.

Bulk paste is the default fast path; PDF upload is an optional convenience. Neither method bypasses human review and approval.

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
- Administrators can correct and manage student roster records.
- Administrators may separately grant a class adviser permission to edit the student roster for the adviser's assigned section; when granted, the adviser can correct parser mistakes and maintain that section's roster.
- Adviser roster-edit permission is independent from subject-grade editing permission and does not grant authority to approve school-wide identity changes or revise subject grades.
- Class advisers may view live/partial/final consolidated grades, download subject-teacher ECR PDFs, generate/download approved documents and grading slips, and flag/request corrections.
- Class advisers cannot directly revise subject-grade values.
- Only the assigned subject teacher may revise subject-grade values, with auditable change history (owner decision 2026-12-29; this replaces "or an authorized administrator").
- If that teacher leaves, the school removes their access and assigns the class to a replacement or a temporary acting teacher, who then holds this right. The assignment records who made it, why, and its start and end dates. Admins get no standing right to edit grades.
- Permissions must be enforced by server/API and database RLS/RPC boundaries, not only by hiding UI controls.

### Account model (owner decision 2026-12-29; not implemented)

- Schools see two account types: **Admin** (registrar, principal, school head, coordinator) and **Teacher**. Class adviser is an assignment on a teacher, not a third type.
- An **Owner** (the school's owner) grants and removes admin privilege and can remove anyone's access, including an admin's.
- A teacher with admin privilege switches between Teacher and Admin views. The switch changes what is shown; the database checks the granted permissions.
- The **developer** super admin is separate, hidden from schools, and held only by the developer.
- Advisers may download subject ECR PDFs. They may not change grades or other entries made by others without a specific permission.
- Nobody verifies their own submission, admins and the Owner included.
- First pilot: roster intake and ECR PDF filing, values typed manually, checked by a second person, no external AI.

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

1. **Student Records & Roster Intake** — bulk-paste roster import as the primary path, optional PDF intake, parsing, correction, approval, and enrollment history.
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

### M2 — Bulk-paste roster import with optional PDF intake
- Design draft import, parsing, review, correction, approval, and roster-version model.
- Implement bulk-paste entry as the primary path and PDF upload as an optional path.
- Add an explicit paste-format selector and concise in-product guide with examples for surname-first, given-name-first, and separate-column formats.
- Let administrators and permissioned class advisers correct parsed name fields before approval; enforce the adviser's section scope.
- Parse surname-first names (including compound surnames and middle initials) without silently guessing ambiguous components.
- Add duplicate, uncertainty, and school-year/grade/section conflict handling.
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

- An authorized user can establish/update a section roster by bulk-pasting a list or optionally uploading a PDF, review parsing/extraction issues, correct records, and approve them.
- The paste interface explains supported formats and requires the user to select one before parsing.
- Common surname-first entries such as `Dela Cruz, Juan D.` are parsed into editable fields; compound surnames and ambiguous initials are not silently misclassified.
- Administrators can correct roster imports; a class adviser with explicit roster-edit permission can correct records only within the assigned section.
- PDF uploads can be reviewed for grouping; supplied school-year/grade/section context conflicts are flagged.
- ECR extraction matches against the approved roster version and surfaces missing, unexpected, duplicate, and uncertain entries.
- No code path calculates or transmutates an uploaded grade.
- An adviser with roster-edit permission can correct the assigned section roster but still cannot revise subject grades.
- An adviser without roster-edit permission cannot change the roster.
- Subject-grade revisions remain restricted to the responsible subject teacher or authorized administrator and are auditable.
- School A appearance changes do not alter School B appearance.
- Historical grade data, source files, and audit trails remain intact.
- CI and automated tests distinguish frontend/static checks from SQL/RLS tests; no database test is claimed unless it actually ran.
