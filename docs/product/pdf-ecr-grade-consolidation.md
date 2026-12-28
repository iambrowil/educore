# PDF ECR Digitization and Automated Grade Consolidation

Status: Product requirements approved; implementation branch: `feat/pdf-ecr-grade-consolidation-current`.

## 1. Product intent

EduCore is an academic-record digitization, verification, consolidation, and publication system. Teachers have already calculated grades in their existing E-Class Records (ECRs). EduCore must not become a second grading calculator or silently recalculate/replace teacher-issued grades.

The primary input is a completed subject ECR exported as PDF. EduCore extracts the learner identity and subject grade results, checks consistency and completeness, and routes verified records into one central grade-consolidation dataset.

## 2. Sources of truth

- **Enrollment roster:** Admin-maintained active class roster for the applicable school year and section. This is the reference for learner matching and completeness checks.
- **Uploaded ECR PDF:** Source evidence for the subject grades reported by the teacher.
- **Central grade records:** One canonical, school-scoped set of extracted and verified subject-grade records. Workspaces and generated documents read from this shared dataset.
- **Approved/released snapshots:** Immutable versions for official reporting and student visibility. A correction must not silently rewrite a previously approved or released artifact.

Names alone are not sufficient identity keys. Match using student number/LRN when present and authorized; otherwise use conservative normalized-name matching with human review for ambiguous candidates. Never auto-merge ambiguous people.

## 3. ECR upload and extraction workflow

1. Admin enrolls learners and assigns them to a school year, grade level, and section.
2. Admin configures required learning areas/subjects for each applicable section and period, and assigns responsible subject teachers.
3. Subject teacher selects school year, section, subject/offering, grading period, and uploads the completed PDF ECR.
4. EduCore stores the original PDF and creates an extraction job.
5. Extraction identifies document metadata and, at minimum, learner names/identifiers, subject, grading period, quarterly/term grades, final grade, and remarks where present.
6. EduCore compares extracted learners with the active enrolled roster and flags:
   - enrolled learner absent from PDF;
   - PDF learner not found in roster;
   - possible name variation or ambiguous match;
   - duplicate learner row;
   - missing, unreadable, or malformed grade;
   - subject, section, or period mismatch;
   - conflicting duplicate submissions.
7. Teacher reviews extraction, corrects OCR/transcription errors, and confirms the subject submission.
8. Verified subject results automatically feed the central consolidation for the matching section and period.

Detailed quiz/activity/project/exam score extraction is not required for the core workflow. It may be supported later as optional evidence, but it is not a prerequisite for consolidation.

## 4. Calculation and discrepancy policy

- Preserve the teacher's recorded quarterly and final grades exactly as extracted/confirmed.
- Do not compute a replacement final grade or apply a transmutation table as part of ordinary PDF intake.
- Checks may compare completeness, record counts, student/subject/period alignment, duplicate/conflicting values, and internal consistency where the source document provides sufficient data and an approved rule exists.
- A possible mathematical discrepancy is a review flag, not permission to overwrite the teacher's grade.
- If a comparison cannot be made reliably, mark it as not checked/insufficient evidence rather than guessing.
- Keep source values, normalized display values, and any separately derived check values distinct.

## 5. Consolidation behavior

- Consolidation is part of the automated intake workflow, not a separate manual encoding task.
- Each verified subject submission populates that subject's grade fields in the corresponding section/period conso.
- The adviser sees the conso update as verified subjects arrive.
- Partial conso is available while required subjects are missing or unresolved. It must visibly identify incomplete subjects and learners.
- Final conso is eligible for administrative review only after required subjects and discrepancies meet configured completion rules.
- Admin approval creates an immutable approved version. Grade release is a separate admin-controlled action.
- A later authorized correction creates a new current version and, where applicable, a replacement approved/released snapshot. Historical versions remain retrievable.

## 6. Workspaces and permissions

### Admin Dashboard
- Manage student enrollment and class rosters.
- Configure school year, grade level, section, required subjects, offerings, teachers, and advisers.
- Monitor uploads, extraction status, unmatched learners, missing grades, and discrepancy queues.
- Perform authorized manual entries/revisions with reasons and audit history.
- Review and approve final consolidation.
- Control grade release and individual release exceptions.
- Generate administrative reports and official documents.

### Subject Teacher Workspace
- Upload the completed ECR PDF for assigned subject/section/period.
- View extraction results and original PDF evidence.
- Correct extraction errors and manually enter missing subject-grade records when authorized.
- Submit/verify the subject results.
- Request/perform authorized revisions to their own assigned subject records according to policy.
- See processing, discrepancy, and correction-request status.

### Class Adviser Workspace
- View live/partial/final consolidation for assigned advisory section(s).
- Monitor subject submission status and roster matching.
- Flag a questionable grade or request correction with a reason.
- Download partial conso and approved final conso.
- Download subject teachers' submitted ECR PDFs, subject to school permissions.
- Generate and download individual grading slips and other permitted class documents.
- **Cannot directly revise or manually enter subject grades.**

### Student Workspace
- View only the currently released grades and documents authorized for that learner.
- Never access drafts, unverified extraction, internal discrepancy queues, or unreleased grades.

### Permission matrix

| Action | Subject teacher | Class adviser | Authorized admin |
|---|---:|---:|---:|
| Upload assigned subject ECR | Yes | No by default | Yes |
| View extraction evidence | Assigned submission | Read-only where assigned | Yes |
| Correct OCR/extraction fields | Assigned subject | No | Yes |
| Manually enter subject grade | Assigned subject | No | Yes |
| Revise subject grade | Assigned subject, authorized | No | Yes |
| Flag/request correction | Yes | Yes | Yes |
| View advisory consolidation | If permitted | Assigned section | Yes |
| Download partial/final conso | If permitted | Assigned section | Yes |
| Generate grading slips | If permitted | Assigned section | Yes |
| Approve final conso | No | No | Yes |
| Release grades | No | No | Yes |

Enforce these permissions server-side with database policies/functions, not merely hidden UI controls. A subject teacher's scope is limited to assigned offerings; an admin's scope is school-scoped. Adviser access is read-only for subject grades.

## 7. Audit and integrity requirements

Every manual entry, extraction correction, grade revision, match override, approval, and release must record actor, timestamp, action, reason, prior value, new value, source submission, and applicable version. Preserve the original uploaded PDF and extraction evidence. Prevent self-approval where a separate reviewer is required by the school's approval policy. Never let an adviser alter a grade by calling an API directly.

## 8. Documents

Initial generated outputs should reproduce the school's existing Summary of Quarterly Grades workbook structure (eight subject sheets: English, Filipino, Mathematics, Science, Araling Panlipunan, TLE, Values, and MAPEH; learner lists; quarterly grades; final grade; remarks), subject to validation against the actual workbook template.

Required document actions:
- Live/view-only Summary of Grades;
- downloadable partial Summary of Grades;
- downloadable approved final Summary of Grades;
- original subject ECR PDF download;
- individual student grading slip generated from the approved/released record;
- additional school-approved reports/cards as configurable templates.

Document generation must show version/status and generation time. Downloading a partial report must not label it final or official.

## 9. Required acceptance tests

1. Enrolled learner missing from PDF is listed as missing; no learner is silently omitted.
2. Unknown PDF learner is flagged and never auto-enrolled.
3. Ambiguous name match requires human resolution.
4. Duplicate learner rows and duplicate/conflicting submissions are flagged.
5. Missing/unreadable grade is distinct from missing student and missing subject submission.
6. Verified subject grades appear automatically in the correct conso without adviser re-encoding.
7. A new verified submission updates the live conso while preserving the prior generated artifact version.
8. Partial conso clearly identifies missing/unresolved subjects and is not marked final.
9. Final conso cannot be approved while required blocking discrepancies remain.
10. Adviser can flag/request correction but cannot update subject-grade records through UI, API, or direct database access.
11. Assigned subject teacher can only revise grades for authorized assigned offerings.
12. Admin revision requires permission and reason; original value and full audit history remain.
13. A correction after approval/release creates a new version and does not mutate historical released documents.
14. Student can access only the latest authorized released record for their own identity.
15. Cross-school reads/writes and downloads are denied.
16. Generated grading slips reflect the approved/released grade version and correct learner identity.
17. PDF extraction failures, low confidence, or unsupported layouts fail visibly and never create silently trusted grades.

## 10. Implementation sequencing

1. Reconcile existing grade submission/review/publication schema and permissions with this PDF-first source-of-truth model.
2. Design additive schema for PDF submissions, extraction jobs/results, roster-match decisions, verified subject results, correction requests, consolidation views, and versioned generated documents.
3. Implement server-side authorization and audit rules before UI writes.
4. Implement PDF storage/extraction pipeline and human verification. **In progress:** private PDF storage, server-authorized upload, durable extraction queue, Gemini PDF extraction, source-page/row evidence, conservative roster matching, and discrepancy summary are implemented in code; teacher/admin human review and verified-grade promotion remain outstanding.
5. Implement central live consolidation and completion checks.
6. Build teacher upload/review, adviser read-only workspace, and admin monitoring/review.
7. Generate workbook and grading-slip outputs from approved canonical records.
8. Add tests for permissions, roster matching, versioning, cross-school isolation, and document correctness.

Do not run database migrations against any connected Supabase project or deploy to any Render service as part of branch implementation. Use disposable/local test infrastructure only after its target is explicitly identified and verified.


## 11. Current implementation status (2026-12-28)

Implemented in the current draft branch:
- Private `ecr-documents` storage bucket with PDF-only MIME allowlist and 20 MB limit.
- API upload route verifies the caller JWT and invokes a database authorization function before service-role storage writes.
- SHA-256 digest and original file metadata are recorded; duplicate identical uploads for the same offering are rejected.
- Durable Supabase queue with service-role-only job claiming, retry count, stale-job recovery, and failure status.
- Gemini PDF extraction returns metadata, learner identifiers, quarter/final grades, remarks, confidence, page/row coordinates, and verbatim row evidence.
- Extraction output is schema-validated; it does not calculate or transmute grades.
- Matching compares extracted learners against the active enrolled section roster, with exact normalized name/identifier matching and conservative possible-match/duplicate states.
- Missing roster learners and subject/section/period metadata mismatches are summarized.
- Subject-teacher PDF upload screen is available in the staff workspace.

Still outstanding:
- Teacher/admin extraction review screen and OCR correction/match override controls.
- Verified-submission RPC that promotes only confirmed extracted rows into canonical grade records.
- Admin submission monitoring and correction queue.
- Live conso quarter/final columns, partial/final approval snapshot, downloads, and grading slips.
- TypeScript build, unit test execution, SQL integration tests, and end-to-end verification.

The extraction worker runs inside the API process and remains idle unless `ECR_GEMINI_EXTRACTION_ENABLED=true` is explicitly configured, together with `GEMINI_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, and the Supabase URL. Because ECRs contain student data, external Gemini processing must remain disabled until the school approves the provider and applicable data-processing/privacy terms. No migration has been executed and no production database or Render service has been changed.
