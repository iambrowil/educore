# EduCore Data Retention, School-Year Export & Archival

**Status:** Proposed product design for review  
**Date:** 2026-12-28  
**Scope:** School-controlled export, archival, retention, and cleanup of school records.

## 1. Purpose

EduCore should avoid indefinite accumulation of unnecessary active and temporary data. Schools must be able to export and download their records to storage destinations they choose, while retaining student academic and enrollment history as required.

Export, archival, and deletion are separate operations. An export deadline passing must never trigger automatic deletion of school records.

This policy must be configurable by each school and must respect applicable DepEd, Philippine data-protection, records-retention, and other legal requirements. Suggested defaults in this document are product workflow proposals, not legal retention periods.

## 2. School-year export cycle

Provide an administrator-facing **Data & Archives** workspace.

Offer two complementary export triggers:

- **School-year closing:** EduCore recommends an export as the current school year is being closed and its records are finalized.
- **Next-school-year preparation:** Admins can initiate an export when preparing the next school year, including before the current year's formal close if they need a backup or handover copy.

The school administrator configures the preferred timing, reminder schedule, and responsible staff. EduCore may recommend a default schedule around the school's academic calendar, but must not force one universal date.

For each export cycle:
1. Keep active school-year records accessible during normal operations.
2. Notify authorized administrators ahead of the configured school-year closing and/or next-year preparation window.
3. Allow an authorized administrator to generate a full school-year export or a scoped interim export.
4. Let the administrator download the package to their device and store it wherever the school chooses. Do not require a specific third-party cloud provider.
5. Record export status, actor, timestamp, school year, package scope, file manifest, and export result.
6. Allow administrators to verify package contents and download it again while it remains available.
7. After export, retain records in EduCore according to the school's approved retention schedule. Export completion alone does not authorize deletion.
8. If a school-year export is still incomplete when the next-year preparation window begins, show a prominent reminder and let the admin complete it then. Do not block legitimate next-year setup solely because an export is pending.
9. At the end of the configured retention period, identify eligible records for review and require the school's authorized approval before permanent deletion, unless a separately approved legal retention policy explicitly requires another process.

Support configurable reminders (for example, 30 days and 7 days before the selected export window, at the start of next-year preparation, and after an overdue date). Show pending, completed, failed, and overdue exports in the admin dashboard. A school may complete more than one export when it needs a closing archive and a separate pre-opening backup.

## 3. Export scope and formats

Allow exports by school, school year, grade level, section, student, record category, and date range, subject to permissions.

A school-year archive should support a complete package containing applicable:
- Student identity and enrollment records, including prior-year enrollment/section history.
- Approved class rosters and roster-import source/approval metadata.
- Teacher-submitted original ECR PDFs.
- Extracted ECR data, verification states, corrections, and source-page evidence.
- Verified/consolidated grade records and released snapshots.
- Attendance records.
- Generated grading slips, reports, and school documents.
- Relevant audit history and metadata needed to understand the records.

Offer appropriate formats:
- CSV for portable tabular data.
- XLSX for administrator-friendly spreadsheet review where appropriate; this is data export only, not an Excel grading workflow.
- PDF for human-readable reports and documents.
- Original uploaded files in their original formats.
- ZIP package for a multi-file school-year archive, with a manifest describing contents, versions, timestamps, and checksums where practical.

Do not silently omit restricted, failed, or unavailable items. Show an export summary with included, excluded, and failed items and explain why.

## 4. Export integrity and security

- Exports must be school-scoped and permission-checked server-side.
- Only authorized school administrators or explicitly delegated export managers can export full school datasets.
- More limited roles may export only records within their authorized scope.
- Generate exports through a background job for large datasets; show progress and a clear completion/failure state.
- Use short-lived, access-controlled download links or authenticated downloads.
- Do not expose private storage buckets or service credentials.
- Include a manifest and checksums for archive integrity where practical.
- Record who initiated, generated, downloaded, and approved an export, including timestamp, scope, school year, and result.
- Avoid placing sensitive learner information in filenames or public links.
- Apply retention and secure cleanup rules to generated export packages themselves.

## 5. Retention categories

Retention periods must be configurable by category and approved by the school, subject to legal requirements.

Suggested categories:
- Active student and enrollment records.
- Historical student academic and enrollment history.
- Original ECR PDFs and extracted records.
- Attendance records.
- Released reports and grading slips.
- Audit and security logs.
- Roster import source files and processing artifacts.
- Temporary OCR/PDF processing files.
- Generated export packages.

Temporary processing artifacts may have a short automatic cleanup period after successful processing, provided the original source, required evidence, and audit history are preserved.

Do not assume all records share one retention period. In particular, student identity and academic history must not be deleted merely because a school year has ended.

## 6. Archive, deletion, and legal hold

- Export does not equal deletion.
- Archiving does not equal deletion.
- Expired retention candidates must appear in a review queue.
- Permanent deletion requires authorized approval, an auditable reason, and checks for legal holds, active investigations, unresolved corrections, and applicable retention obligations.
- If a record is under legal hold or is needed for an unresolved school process, block deletion.
- Preserve required audit evidence of approved deletion without retaining the deleted personal content unnecessarily.
- Provide a clear deletion report listing record categories, scope, approval, execution date, and outcome.
- No bulk destructive action should be irreversible without a confirmation and a review of scope.

## 7. Student history continuity

Promotion, retention, section transfer, graduation, and transfer-out must preserve the student's identity and historical enrollment/academic records according to the approved retention schedule.

A new school-year enrollment should link to the existing student profile rather than create a duplicate identity. Previous school-year records must remain retrievable by authorized users and included in appropriate exports.

## 8. Acceptance criteria

- An authorized administrator can export records by school year and narrower permitted scopes.
- The school can download exports to its device without being forced to connect a third-party cloud provider.
- A complete school-year package includes a manifest and reports included, excluded, and failed items.
- Export formats include appropriate structured data, human-readable reports, original source files, and ZIP packaging.
- Admins can trigger exports both during school-year closing and while preparing the next school year.
- Schools can configure export timing and reminders; EduCore recommends a school-calendar-aware schedule without enforcing one universal date.
- A pending export does not block next-year setup and does not trigger automatic deletion.
- Export activity is auditable.
- Export completion never automatically deletes source records.
- Retention schedules are configurable by category and constrained by applicable legal requirements.
- Temporary processing files can be cleaned automatically without removing originals, verified grades, or required audit evidence.
- Expired retention candidates require review and authorized approval before permanent deletion.
- Legal holds and unresolved workflows block deletion.
- Student identity and academic/enrollment history remain linked across school years and are not erased by promotion, transfer, or graduation.
- Export and download permissions are enforced server-side and respect school tenant boundaries.
