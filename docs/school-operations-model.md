# EduCore School Operations Model

> **Partly superseded (2026-12-28).** Grade calculation and Excel-template content here is historical. See [product-scope-pdf-records.md](product-scope-pdf-records.md).

Status: implementation guide for the first Manila-school deployment
Target operating scale: approximately 200 learners, multiple grade levels/sections, and multiple teachers
Architecture: one school initially; every operational record remains school-scoped for future multi-school use.

## 1. Core academic model

EduCore must keep these concepts separate:

- **Grade level**: the grade/program label configured for a school year (Kindergarten, Grades 1–12, or a school-defined level).
- **Learning area / subject**: what is taught (for example, Mathematics, English, Science, or a configured SHS subject).
- **Section**: the homeroom/advisory cohort for a school year (for example, Grade 7 – Rizal).
- **Class offering**: one subject taught to one section during one academic period, with its own primary teacher and grading configuration.
- **Section enrollment**: the learner's homeroom placement for a school year.
- **Subject enrollment**: the learner's enrollment in a specific class offering. This is required for SHS, irregular learners, back subjects, and cross-section arrangements.

A student can have one active homeroom section per school year, but may have multiple subject enrollments. Never infer a learner's subject schedule from the homeroom section alone.

## 2. Administration workflow

1. Configure the school year and its academic periods. Period names and dates are school-configurable; do not hardcode quarters or semesters.
2. Configure grade levels and curriculum versions.
3. Add learning areas / subjects under the selected curriculum version.
4. Create sections for each grade level and school year; set a capacity and optional class adviser.
5. Create class offerings by connecting an academic period, section, learning area, and primary teacher.
6. Add student master records with an internal school-issued student number. DepEd LRN remains optional and separately protected.
7. Assign each student to a homeroom section.
8. Enroll students in subject offerings when their schedule differs from the default homeroom pattern.
9. Provision login accounts separately through a trusted server-side invitation workflow. Creating a student or teacher record must not silently create credentials.
10. Review gradebook configuration and teacher submissions before results are finalized or published.

## 3. Role boundaries

| Capability | School admin / principal | Academic coordinator | Teacher / adviser | Student |
|---|---|---|---|---|
| Create or update master student records | Yes | By delegated permission | No | No |
| Create teacher accounts / memberships | Yes | By delegated permission | No | No |
| Configure school year, subjects, sections | Yes | By delegated permission | No | No |
| Assign teachers to class offerings | Yes | By delegated permission | No | No |
| Assign students to homeroom / subject offerings | Yes | By delegated permission | No | No |
| View all school learners | Yes | By delegated permission | No; assigned learners only | Own record only |
| Enter grades | Review / approve | Review / coordinate | Assigned offerings only | No |
| Publish / revise official results | By explicit permission and workflow | By explicit permission | Submit only | View published results only |

The database permission system and RLS policies are authoritative. Hiding a button in React is not an authorization control.

## 4. Teacher workspace

The teacher landing page should show assigned class offerings, grouped by section and subject. Each class workspace should have stable tabs:

- Overview
- Student roster
- Assessments / activities
- Gradebook
- Submissions and review status

The active school year and academic period must be visible and changeable where permitted. A teacher must never see another teacher's class roster or gradebook merely by guessing an ID or changing a URL.

A teacher's work unit is the class offering, not a generic subject name. The same subject can have multiple sections and different teachers, each with independent rosters and gradebooks.

## 5. Administrator master records

The administrator workspace should expose distinct, searchable areas:

- Student masterlist: internal student number, full name, grade, current homeroom, status, optional authorized LRN.
- Student accounts: account invitation / activation status, linked student record, reset or resend invitation action.
- Teacher directory: employee number, display name, email, employment status, assigned subjects/sections, teaching load.
- Subjects: subject code/title, curriculum version, grade/track applicability, active status.
- Sections: school year, grade, section name, adviser, capacity, current enrollment.
- Class offerings: period, section, subject, teacher, enrollment count, grading setup status.
- Gradebook review: draft / submitted / returned / approved / published state, with audit trail.

Student records and login accounts are related but distinct. LRN is sensitive personal data and must not be included in ordinary teacher-facing lists.

## 6. Usability and scale targets

For the initial ~200-student school:

- Default roster page size: 25; allow 50 and 100.
- Search by student number and normalized name; filter by grade, section, school year, and status.
- Keep filters visible and preserve them when opening a student and returning to the list.
- Provide clear empty, loading, success, and error states. Never display synthetic records as if they were real.
- Use responsive layouts that work on a phone, tablet, and desktop; table views may scroll horizontally on narrow screens.
- Use visible labels, keyboard-operable tabs, focus indicators, semantic headings, and at least 44px touch targets.
- Never communicate status by color alone; include text labels and icons where useful.
- Use Asia/Manila as the school display timezone, but store timestamps in UTC. Render dates in a school-configurable format (default DD/MM/YYYY).
- Support English-first labels with room for Filipino localization; avoid unexplained technical terms in admin-facing controls.
- Use server-side pagination and filtering as record counts grow. The 200-learner target is not a reason to remove database indexes or school scoping.

## 7. Integrity and privacy rules

- All student, teacher, section, offering, and enrollment queries must include the active school scope and remain protected by RLS.
- Keep the internal student number separate from the optional 12-digit DepEd LRN.
- Never expose Supabase service-role credentials in browser code or Vite environment variables.
- Do not create accounts by storing passwords in localStorage or in plain text.
- A student cannot be assigned to two active homeroom sections in the same school year.
- Changing a homeroom placement must close the old enrollment and create the new one in a transaction while preserving history.
- Subject enrollment is independent of homeroom placement.
- Teacher grade entry is limited to assigned class offerings.
- Draft grades, submissions, approvals, and published results must retain the immutable revision / audit model.
- A teacher submits a complete class offering against exactly one active published grading configuration. Every enrolled learner must have an explicit evidence/status row for every assessment before submission.
- Official grade calculation runs in a trusted server endpoint using the teacher's RLS-scoped source data; authenticated browsers cannot insert or update `computed_results` directly.
- At submission, the database compares the stored calculation snapshot against the live published configuration, assessment definitions, and saved learner evidence. A mismatch blocks submission rather than finalizing stale calculations.
- Submitted assessment evidence, subject roster, grading assignment, and computed draft snapshots are locked while the submission is awaiting review. A reviewer with `results.finalize` must be a different user from the submitting teacher.
- Returning a submission requires a correction note; the teacher may then edit and submit a new batch. Approval finalizes all included result snapshots in one database transaction and records an immutable event plus audit log. A separate authorized publication step creates an immutable class-record snapshot and individual learner-progress snapshots; the checksum and publication audit are generated by the database.
- Snapshot SHA-256 checksums are generated in the database at submission time; browser-provided checksum values are not trusted.
- Excel templates are inspected as data; macros and arbitrary formulas are never executed. AI may suggest mappings but must not approve grading rules or calculate official grades.

## 8. External product references

These are workflow references, not implementation dependencies:

- PowerSchool: [Sections](https://ps.powerschool-docs.com/pssis-admin/latest/sections) and [Student Menu](https://ps.powerschool-docs.com/pssis-admin/latest/student-menu). Useful patterns: sections as scheduled course instances, teacher assignment, roster access, and student profile navigation.
- openSIS: [Academic structure](https://help.opensis.com/portal/en/kb/articles/understanding-academic-structure-in-opensis), [Teacher classes](https://help.opensis.com/portal/en/kb/articles/view-and-access-my-classes-in-opensis), and [Role-based portals](https://help.opensis.com/portal/en/kb/articles/understanding-student-staff-and-parent-portals-in-opensis). Useful patterns: Subject → Course → Section hierarchy, teacher-facing assigned class cards, and role-separated workspaces.
- Moodle: [Admin quick guide](https://docs.moodle.org/500/en/Admin_quick_guide) and [Manual enrolment](https://docs.moodle.org/500/en/enrol/manual/edit). Useful patterns: account creation and course enrollment are separate steps; search/filter rather than rendering unbounded user lists.
- Ed-Fi: [Teaching and Learning best practices](https://docs.ed-fi.org/reference/data-exchange/data-standard/5/model-reference/teaching-and-learning-domain/best-practices/). Useful patterns: course offering, section, staff-section association, and student-section association are distinct entities.

## 9. Delivery order

1. Database-backed masterlist, grade/subject/section setup, teacher assignment overview, and read-only grading review (implemented in the current feature branch).
2. Secure teacher invitation endpoint and initial student invitation/link workflow for an existing active learner record (implemented). Existing-account linking, invitation resend/revoke, and account-status management remain follow-up work.
3. Teacher class workspace with assigned-offering tabs, enrolled subject rosters, version-pinned assessment definitions, and persisted numerical, descriptive, rubric, and competency evidence (first pass implemented).
4. Trusted deterministic grade calculation and teacher class submission, with complete-roster and live-source snapshot checks (first pass implemented in migration 0013).
5. Independent administrator review, return-for-correction, finalization, and immutable official class-record / learner-progress snapshot publication (first pass implemented in migration 0013 and `/admin/grade-review`).
6. Database-backed Reports & Records page and production Student Academic Records portal (implemented in the feature branch). Staff production access remains gated until the remaining staff pages are migrated from browser-local identity and records.
7. Dedicated non-production Supabase validation: apply migrations 0001–0014; execute SQL tests 0001–0007; run runtime RLS persona tests for teacher offering boundaries, reviewer separation, student own-record access, cross-student denial, rollback, and immutable publication before production enablement.
8. Bulk CSV import with preview, validation, duplicate detection, and an explicit commit step.
9. Parent/guardian access only after relationship verification and scoped RLS tests.

A passing frontend CI run does not replace running the SQL migrations and RLS tests against a dedicated Supabase test project.
