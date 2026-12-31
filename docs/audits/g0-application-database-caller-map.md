# G0 application-to-database caller map

**Status:** source inspection only. No application code, SQL, database, PR, or deployment changes.
**Repository:** `iambrowil/educore`
**Application ref inspected:** `feat/admin-dashboard-roster-intake-pilot`
**Governance audit ref:** `feature/roster-persistence-foundation`
**Date:** 2026-12-31

## Executive result

The current frontend does **not** call the new roster persistence RPCs or ECR RPC family. The roster pilot is still in-memory. However, other parts of the existing app perform direct table writes for academic setup, student creation, and Excel-template storage. These are important compatibility dependencies before tightening table ACLs or retiring legacy template features.

The source review did not find frontend calls to the preview's privileged roster RPC family, Owner/Admin appointment RPCs, or legacy grade submission/review/publish/revision RPCs in the inspected application ref. This is a source-level finding for the checked frontend paths, not proof that no server, external client, older deployment, or manual SQL caller exists.

## 1. Caller inventory

| Frontend path | Database/API calls | Current behavior | Governance disposition |
|---|---|---|---|
| `src/features/auth/AuthContext.tsx` | Direct SELECT `profiles`, `school_memberships` with nested `schools`, `membership_roles`, `role_definitions`, `role_permissions`; UPDATE own `profiles.display_name`. | Loads session identity/membership and updates the signed-in user's display name. | Retain as read path only after confirming least-privilege RLS/column access. Profile display-name update should be self-only and must not allow protected profile fields. |
| `src/features/academic/academicService.ts` | Direct SELECT on school years, periods, grade levels, curricula/versions, learning areas, teacher profiles, sections, offerings, student profiles/view, section enrollments, subject enrollments. | Reads academic snapshot filtered by selected school ID. | Retain with school-scoped read RLS, license checks and sensitive-field isolation. Client-supplied school ID is a filter, never an authority source. |
| `academicService.ts` | Direct INSERT on school years, academic periods, grade levels, curricula, curriculum versions, learning areas, sections, class offerings. | Creates academic structure in the browser using table writes. | Must be mapped to approved capabilities and licensed-school gate. Decide whether simple reference-data creation remains direct RLS DML or moves to audited RPCs; teacher assignment and class reassignment must be reasoned/audited. |
| `academicService.ts` | Direct INSERT on `student_profiles`, optional separate INSERT on `student_identifiers`, direct INSERT on `student_subject_enrollments`. | Creates a student row, then optionally adds LRN in a separate request; creates subject enrollment directly. | **Replace for pilot.** Use atomic enrollment/placement RPCs with license, explicit permission, audit and idempotency. Current student+LRN sequence can partially succeed; do not treat frontend permission booleans as authorization. |
| `src/features/templates/templateService.ts` | Direct SELECT/INSERT on `excel_templates`, `excel_template_versions`, `excel_template_sheets`, `excel_template_findings`; Storage upload to `educore-templates`. | Stores inspected XLSX template and analysis metadata using multiple browser requests. | Legacy/deprioritized feature. Do not build new pilot dependencies on this path. If retained temporarily, enforce central license gate, explicit template permission, strict path ownership, atomic metadata workflow/cleanup, and bucket ACL review. |
| `src/pages/RosterWorkspacePage.tsx` | No Supabase table, RPC, or Storage calls. | Local component state, simulated approval, CSV export. | Correctly remains a synthetic UI pilot. Do not connect until roster RPC and Storage policies are rewritten and tested. |
| `src/features/school/ecrTemplateStorage.ts` | No Supabase calls. | Uses browser `localStorage` for template assignment metadata/data URLs. | Legacy local-only helper; not a secure source of truth or a Storage integration. |
| `src/features/reports/reportExportService.ts`, `GradebookPage.tsx`, `RecordsReportsPage.tsx` | No direct Supabase table/RPC/Storage calls found in inspected files. | Client-side processing/export of supplied records/snapshots. | Verify their upstream data providers separately before connecting official grade release/report generation. |

## 2. Important frontend-to-RPC mismatches

### Student creation and enrollment
The current `createStudent` flow writes `student_profiles` and then, optionally, `student_identifiers` in separate requests. If the second request fails, the student remains created and the UI reports partial success. The `canManageLrn` boolean is a UI argument; it cannot be trusted as the security boundary.

The source migration already contains atomic enrollment concepts/RPCs for creating a learner with optional homeroom placement, placing an existing learner into a section, transferring section placement, and progression. The app should call the reviewed, redesigned RPCs rather than recreate these multi-table transactions in the browser. LRN must remain a separately authorized field.

### Academic structure
Direct writes to school years, academic periods, grade levels, curriculum records, learning areas, sections, class offerings, and subject enrollments are compatible only if the database independently validates actor, active school membership, explicit capability, school license, and all foreign-key school boundaries. UI role checks do not replace those controls.

Teacher reassignment is a special governed action: require a reason and immutable before/after audit, and do not let ordinary `academics.manage` silently bypass the Owner-approved delegation model.

### Excel template storage
The existing template upload sequence creates/looks up metadata, uploads the object, inserts version metadata, then inserts sheet and finding rows in separate requests. Failure after upload can leave orphaned objects or partially persisted inspection metadata. It also remains outside the approved first pilot scope. Before retaining it, either provide an idempotent server-side orchestration RPC/API with compensating cleanup or formally freeze the feature and preserve existing records.

## 3. Privileged RPC caller scan

In the inspected frontend files, no call site was found for:
- `approve_roster_import`, `create_roster_import`, `submit_roster_import`, `update_roster_import_row`, `cancel_roster_import`, `attach_roster_import_file`, `get_roster_import_rows`, `roster_import_matches`, `my_roster_sections`, `set_section_roster_editor`;
- `request_school_admin_appointment`, `approve_school_admin_appointment`;
- `submit_grade_batch`, `review_grade_submission`, `publish_grade_submission`, `revise_computed_result`;
- the ECR-specific correction, manual-entry, review, verify, and PDF access RPC family.

This supports a staged compatibility plan: identify any non-frontend callers; add replacement APIs and tests; switch app callers; then revoke legacy authenticated EXECUTE. Do not revoke solely because no current frontend reference was found.

## 4. Required next actions

1. Search server/API routes, background jobs, scripts, test fixtures, and deployment versions for every RPC/table/storage path before revocation.
2. Build a capability matrix for each direct academic write; migrate multi-table enrollment and teacher reassignment to audited atomic RPCs.
3. Keep the roster pilot synthetic until roster batch/file RPCs have Owner-issued capability and central license enforcement.
4. Freeze/deprecate Excel template writes in line with the product pivot; do not remove existing records or schema until all consumers are identified.
5. Implement a server-side or database-backed transaction boundary for template upload metadata if the legacy feature remains.
6. Add integration tests for app user flows with suspended school, revoked permission, cross-school IDs, partial upload failure, and replay/idempotency.
7. Re-run this caller scan after any app branch is rebased or changed; the result is ref-specific.

## 5. No-change statement

This document records source observations and target requirements only. No SQL privileges were revoked, no RPCs were changed, no migrations were written/applied, no code was edited, and no deployment was triggered.
