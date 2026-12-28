# EduCore Configurable Consolidated Grade Templates

**Status:** Proposed product design for review  
**Date:** 2026-12-28  
**Scope:** School-admin configuration of how verified, teacher-issued grades are organized and consolidated.

## 1. Purpose and non-negotiable boundary

Schools do not share one identical subject structure across all grade levels. EduCore must let each school define consolidated-grade templates that match its own academic organization.

A template is a configurable structure for organizing, displaying, and consolidating grade values already computed and submitted by teachers. It is **not** a grading formula, grade calculator, ECR replacement, or transmutation engine.

EduCore must not calculate, recalculate, weight, round, convert, or transmute teacher-issued grades. It may validate presence, identity, source consistency, and workflow status, and it may consolidate verified values without changing them.

## 2. Admin template builder

Provide an admin-only **Consolidated Grade Templates** workspace.

An administrator can:
- Create a template from scratch or duplicate an existing template.
- Give it a clear name and optional description.
- Add, remove, rename, and reorder subjects and display sections.
- Add, remove, rename, and reorder fields/columns within supported sections.
- Configure grading periods/terms that the template expects (for example, Quarter 1–4, Semester 1–2, or a school's own period labels).
- Choose which grade levels, grade bands, tracks, strands, or programs the template applies to.
- Preview the resulting consolidated view using synthetic/sample data before publishing.
- Save as draft, publish, archive, or duplicate a published template.

The editor should use explicit actions and a preview. Removing an item from a template must not delete previously uploaded ECR PDFs, extracted records, verified grades, or historical reports.

## 3. Applicability and academic structure

Do not hardcode only three fixed bands. Offer useful presets while allowing schools to define their own applicability:

- Kindergarten–Grade 3
- Grades 4–10
- Senior High School (Grades 11–12)

The administrator may select individual grade levels or a range/band, and may create additional groupings when the school's structure differs.

For Senior High School, applicability may also depend on curriculum/program, track, strand, and semester. For other grade levels, it may depend on the school's configured curriculum or program where relevant.

A template's applicability should be explicit and reviewable:
- School year or effective date range.
- Grade level(s) / grade band.
- Program/curriculum, where applicable.
- SHS track/strand, where applicable.
- Academic period structure.

Prevent accidental overlapping assignments. If two active templates both claim the same school year, grade level, program/strand, and period scope, show a conflict and require the administrator to resolve it before publishing.

## 4. Subject and field configuration

Each template contains ordered subject entries. Each subject may contain display fields such as:
- Subject name/label.
- Period/term values expected for that subject.
- Teacher/submission status.
- Verification/review status.
- Optional remarks or school-defined non-computational metadata.

The template may allow subjects to differ by grade level. Do not assume that every subject exists in every grade, or that a subject has the same label or period structure across all levels.

A subject entry can be scoped to one or more applicable grades within the template. The preview must clearly show which subjects appear for each selected grade.

Do not add formula, weight, percentage, transmutation, rounding, or calculated-final-grade configuration controls. The source teacher's final grade is the value to be preserved and consolidated.

## 5. Relationship to ECR intake and consolidation

1. Admin publishes a template and its applicability.
2. Teacher uploads a completed ECR PDF for an assigned subject, section, school year, and academic period.
3. EduCore identifies the relevant template using the school's configured academic structure and the upload's context.
4. EduCore extracts the teacher-entered grade values and records evidence back to the original PDF.
5. The system matches learners against the approved roster and checks for missing, unexpected, duplicate, ambiguous, or conflicting records.
6. Authorized users review uncertain extraction and resolve discrepancies.
7. Only verified teacher-issued values appear in the consolidated view.
8. Admin approval and grade-release controls remain separate from template editing.

The template determines where a verified subject/period value belongs in the consolidated view. It must never determine or alter the numeric value itself.

## 6. Versioning and historical integrity

Published templates are versioned and immutable.

- Editing a published template creates a new draft/version; it must not silently rewrite the structure used by previously released reports.
- Each ECR submission and consolidation snapshot records the template version used.
- A new template version may apply from a selected school year/effective date.
- Historical consolidated reports remain reproducible using their original template version.
- Archiving prevents future assignment but preserves historical references.
- Template deletion is allowed only for unused drafts; published or referenced versions should be archived, not hard-deleted.

## 7. Permissions and audit

- Only authorized school administrators can create, edit, publish, archive, and assign templates.
- Teachers can view the applicable template context for their assigned subject/section but cannot change school-wide template structure.
- Advisers can view the consolidated structure and their permitted class records; template configuration does not grant grade-edit permissions.
- Every create/edit/publish/archive/assignment action records actor, timestamp, school, version, and a concise change summary.
- Enforce permissions server-side and at the database boundary, not only in the UI.

## 8. Acceptance criteria

- Admin can create a consolidated template without uploading an Excel grading workbook.
- Admin can add, remove, rename, and reorder subjects and supported display fields.
- Admin can assign different subject sets to different grade levels.
- Presets for Kinder–Grade 3, Grades 4–10, and Senior High are available but are not hardcoded limits.
- SHS templates can be scoped by track/strand/program and semester where the school uses those distinctions.
- Admin can preview a template for each applicable grade before publishing.
- Conflicting template applicability is detected and cannot be silently published.
- Published templates are versioned; historical snapshots retain their original version.
- Template changes never delete source PDFs or previously verified grade records.
- Consolidation preserves the teacher-issued values exactly; no calculation, conversion, rounding, or transmutation occurs.
- Only verified records are shown as verified/final; extracted-but-unreviewed values remain visibly pending.
- Template editing does not grant subject-grade editing or grade-release authority.
