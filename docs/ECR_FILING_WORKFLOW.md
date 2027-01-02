# ECR Filing, Review, and Verification Workflow

**Status:** Product and implementation specification  
**Pilot mode:** Manual grade transcription with independent second-person verification  
**Scope:** Completed teacher ECRs and subject-grade consolidation  
**Non-goal:** Grade calculation, transmutation, or replacement of the teacher's official ECR

## 1. Governing principles

1. The teacher remains responsible for calculating grades in the official ECR.
2. EduCore stores the completed source ECR and records values already calculated by the teacher.
3. No grade becomes eligible for consolidation merely because a file was uploaded or a value was entered.
4. The person who enters or edits a grade cannot verify that same version.
5. Every correction creates an auditable revision; previous values and source evidence remain recoverable.
6. Release is a separate, explicitly authorized action. Verification does not publish grades.
7. A browser-only preview, local state, or client-supplied export is not an authoritative record.

## 2. Pilot workflow

| Stage | Actor | Required action | Result |
|---|---|---|---|
| Prepare | School Admin / authorized roster manager | Confirm school year, grade, section, learners, and subject/class assignment | Reference roster ready |
| File | Assigned subject teacher | Upload completed ECR PDF and identify class, subject, and grading period | Filed source record |
| Review | Authorized reviewer | Confirm file readability, source identity, roster match, subject, and grading period | Accepted for transcription or returned |
| Transcribe | Assigned subject teacher or explicitly authorized recorder | Enter teacher-calculated final grades against roster learners | Grade-entry revision |
| Verify | Independent authorized verifier | Compare each entered value with the source ECR; resolve every discrepancy | Verified revision or returned correction |
| Consolidate | Authorized academic role | Include only verified subject-grade revisions for the matching period | Consolidation candidate |
| Release | Owner or specifically authorized release role | Review the consolidated output and authorize student visibility | Released report snapshot |

The initial pilot may combine Review and Transcribe for operational simplicity, but it must never combine Transcribe and Verify for the same revision.

## 3. Minimum records

### ECR filing
- School, school year, grading period, grade level, section, and subject/class offering.
- Uploader identity and timestamp.
- Original file object reference, immutable checksum, filename, MIME type, and byte size.
- Submission status and append-only status history.
- Optional teacher note; no client-supplied approval flag.

### Grade entry
- Learner identity from the approved school roster, not free-text learner creation.
- Teacher-issued final grade exactly as represented in the source.
- Grade type/scale and displayed precision where applicable.
- Source ECR reference and page/evidence location when known.
- Recorder identity, timestamp, and revision number.
- No computed grade, transmutation, or recalculation fields.

### Verification
- Exact grade-entry revision being checked.
- Verifier identity and timestamp.
- Per-learner or explicitly scoped verification outcome.
- Discrepancy reason and correction request where needed.
- Verification is invalidated when the checked revision changes.

## 4. State model

Use explicit states and enforce transitions server-side.

- draft: metadata/file intake is incomplete and not submitted.
- submitted: teacher has filed the source record.
- under_review: authorized reviewer is checking filing metadata and source.
- returned: correction or clarification is required; preserve the original submission.
- accepted: source filing is accepted for transcription.
- transcribing: grade entry is in progress.
- pending_verification: a specific grade-entry revision is ready for independent checking.
- verification_returned: verifier found a discrepancy; a new revision is required.
- verified: the exact grade-entry revision passed independent verification.
- included_in_consolidation: verified grades were incorporated into a consolidation revision.
- released: authorized release action created the student-visible official output.

Do not allow a state label alone to confer permissions. Enforce each transition with an authorized server-side operation, active school license, school scope, actor eligibility, and append-only audit event.

A new grade-entry revision after verification returns that subject record to pending_verification. It must not inherit the previous revision's verification.

## 5. Access boundaries

- **Subject teacher:** file ECRs for assigned class/subject/period; enter and correct their subject's teacher-issued grades; view status and source.
- **Reviewer:** review filing metadata and source; return or accept within assigned authority. Reviewer cannot silently alter teacher grades.
- **Verifier:** independently compare a fixed revision to source evidence. Cannot verify their own entry or edit the checked revision.
- **Adviser:** view class consolidation and reports; no subject-grade editing solely by virtue of adviser assignment.
- **School Admin:** manage school operations and roster according to granted permissions; no automatic grade-edit or release authority.
- **Owner / specifically authorized release role:** grant/revoke special permissions and authorize release under the governance model.
- **Platform support:** no routine grade access; exceptional access must be case-bound, purpose-limited, and audited.

## 6. Required safeguards

- Private school-scoped storage; never expose ECR object paths publicly.
- File type and size validation, malware scanning where supported, and server-generated storage keys.
- Immutable original source file; replacement creates a new version and audit event.
- RLS and server-side authorization on every read/write path; never trust hidden UI controls.
- Enforce school license status for upload, retrieval, transcription, verification, consolidation, and release.
- No self-verification; enforce actor separation in the database/RPC, not only React.
- Lock a verified revision against mutation. Corrections create a new revision and invalidate verification.
- Append-only audit events for upload, review, transcription, correction, verification, consolidation, and release.
- Server-generated report snapshots and exports only; no browser-supplied official export payload.
- Idempotent operations and explicit concurrency/version checks.
- Retain source files and prior revisions according to the school's approved retention policy.

## 7. UI requirements

### Teacher filing screen
- Clear class/subject/period context sourced from the teacher's active assignments.
- Drag/drop and browse upload with progress, file details, and retry.
- Explicit confirmation that the uploaded PDF is the completed teacher ECR.
- Submission receipt and status timeline.
- No grade computation controls.

### Review and transcription screen
- Source PDF viewer beside roster-based grade-entry table.
- Learner rows matched to the approved roster.
- Grade input preserves the teacher's displayed value; validation checks format only.
- Save draft, submit for verification, return with reason, and revision history.
- Clear source page/evidence reference.

### Independent verification screen
- Read-only source and fixed grade-entry revision.
- Side-by-side comparison for each learner.
- Verifier records pass/discrepancy; no editing controls.
- Show submitter, recorder, verifier, and revision identifiers.

### Consolidation and release
- Include only verified subject-grade revisions for the selected school year and period.
- Show missing subjects, missing learners, returned records, and unverified entries as blockers or explicit exceptions.
- Adviser view is read-only for subject grades.
- Release is a separate permission-gated confirmation with audit event and immutable report snapshot.

## 8. Pilot acceptance tests

1. A teacher cannot file an ECR for an unassigned class/subject/period.
2. A submitted ECR cannot be silently replaced; a new source version is recorded.
3. A roster mismatch is visible and cannot silently create a learner.
4. A grade cannot enter consolidation before independent verification.
5. The recorder cannot verify their own grade-entry revision.
6. Any grade correction invalidates prior verification for that grade-entry revision.
7. A verifier cannot edit the revision they are verifying.
8. An adviser cannot edit subject grades without a separate explicit permission.
9. A generic Admin permission does not imply grade-edit or release authority.
10. An unlicensed school cannot perform filing, retrieval, grade writes, verification, consolidation, or release.
11. Official reports are generated server-side from verified records and carry source/revision references.
12. Every sensitive action has an immutable audit event with actor, school, target, timestamp, and reason where required.

## 9. Implementation sequence

1. Confirm existing schema and permission codes against the current preview migration history; do not assume this document's state names already exist.
2. Design and review storage, RLS, RPCs, audit events, and state-transition constraints.
3. Implement private file upload and immutable source metadata.
4. Implement assignment-scoped filing and roster matching.
5. Implement grade-entry revisions and independent verification.
6. Implement verified-only consolidation.
7. Implement Owner-authorized release and server-built report snapshots.
8. Add SQL/RLS/runtime tests before exposing the workflow in production navigation.

**Do not add a production ECR upload button until steps 1–4 have a real, tested server-side path.**
## 10. Legacy grading pipeline boundary

The existing grade-submission pipeline from migration 0013 is legacy grading-engine infrastructure. Its batch submission, review, publication, and computed-result model must not be repurposed as the new ECR filing workflow.

The legacy retirement migrations preserve historical rows and revoke the old RPC execution path. The new ECR workflow must use separate source-filing, grade-entry-revision, verification, consolidation, and release records with their own reviewed authorization model.

Do not reconnect UI controls to submit_grade_batch, review_grade_submission, publish_grade_submission, revise_computed_result, or any legacy calculation/transmutation path.

Any migration that introduces the new workflow must be reviewed against the actual target migration history and tested on an isolated database before application. The current preview migration history is incomplete relative to this branch's new retirement migrations; do not assume the preview has applied them.