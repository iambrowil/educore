# Migration and test-history reconciliation

**Baseline reviewed:** 2026-12-28  
**Product-aligned base:** `feat/product-aligned-pdf-records` at `4dd82c8205549fd573cfc64bb52e5c239f1d77a7`  
**Security prerequisite:** PR #28, `feat/wp1-protected-role-boundaries`, based on that exact product-aligned commit.

## Decision

Do not merge PR #19 as-is and do not copy its migration history wholesale. Its branch is based on the older `fix/grading-conversion-integrity` line and contains two obsolete grading-engine enforcement migrations before the PDF ECR migrations. Selectively port only product-aligned ECR functionality after the security corrections in Issues #25–#27.

## Migration number reconciliation

| Sequence | Product-aligned line | Older PR #19 line | Treatment |
|---|---|---|---|
| `0001`–`0029` | Existing product-aligned schema history | Older shared ancestry | Preserve; do not rewrite historical migrations. |
| `0030` | PR #28: protected role/permission boundary | `0030_grading_engine_version_enforcement.sql` | Keep PR #28's WP1 migration. Do not port the obsolete grading-engine enforcement migration. |
| `0031` | Reserved for WP2 school-admin lifecycle | `0031_grading_engine_approval_publication_checks.sql` | Use for WP2 on the product-aligned line. Do not port the obsolete grading-engine migration. |
| `0032`–`0033` | Used by WP2: event-trigger grant (0032), RPC audit hardening (0033) | PR #19 files with these numbers | Renumber on port. |
| `0034`–`0041` | Reserved for selectively ported PDF ECR capabilities | PR #19 PDF ECR migrations | Preserve the sequence only after each migration is reviewed and adapted to the approved permission/state model. Do not assume the current SQL is safe to merge. |
| `0042+` | Future additive work | Not part of the selected product baseline | Allocate after the selective ECR port and schema inventory are finalized. |

PR #19 migration files identified:
- `0030_grading_engine_version_enforcement.sql`
- `0031_grading_engine_approval_publication_checks.sql`
- `0032_pdf_ecr_grade_consolidation.sql`
- `0033_ecr_subject_editor_permissions.sql`
- `0034_adviser_consolidation_roster_rpc.sql`
- `0035_adviser_consolidation_options_rpc.sql`
- `0036_private_ecr_pdf_storage_and_upload_access.sql`
- `0037_durable_ecr_extraction_queue.sql`
- `0038_ecr_extraction_review_and_verification.sql`
- `0039_admin_ecr_replacement_workflow.sql`
- `0040_secure_ecr_pdf_access.sql`
- `0041_ecr_review_rls_boundary.sql`

## SQL test-number reconciliation

- PR #28 adds `0024_protected_role_and_permission_boundaries_test.sql`.
- PR #19 also adds a different `0024_grading_engine_version_enforcement_test.sql`; this is a direct filename/sequence collision and tests an obsolete feature.
- PR #19's `0025_grading_engine_approval_publication_test.sql` and `0026_legacy_batch_recovery_test.sql` are tied to the obsolete grading workflow and should not be ported as active product tests.
- PR #19's PDF ECR tests `0027`–`0036` may be selectively retained, but each must be rewritten or extended for the approved independent-verifier, separate source-download, per-school AI opt-in, minimized adviser access, and safe replacement boundaries.
- Allocate new WP2 tests after the WP1 test without reusing a path already present on the selected branch. Confirm the complete test directory before committing any new test.

## Required porting changes before ECR integration

1. Replace overloaded `results.revise` checks with the separate ECR capabilities specified in Issue #27.
2. Enforce first-verifier identity separation from the uploader at the database boundary.
3. Remove adviser access to raw extraction payloads and original PDFs by default; require separate `ecr.source.download` authorization.
4. Add per-school AI opt-in and provider/terms approval in addition to the global feature flag; fail closed on either missing gate.
5. Make whole-offering replacement require complete approved-roster coverage, or implement explicit per-student replacement that leaves omitted learners untouched.
6. Keep extraction correction distinct from teacher-issued grade revision, consolidation, approval, and release.
7. Reconcile the SQL test directory and all migration dependencies before creating a consolidated integration PR.

## Safety boundaries

- This report changes no database and executes no SQL.
- Never edit already-applied historical migrations to resolve the branch conflict.
- Use synthetic identities and records in all tests.
- Keep migration authoring, non-production application, SQL/RLS execution, PR merge, and deployment as separate steps.
- Production data and production deployment are not authorized by this work.


## Update 2026-12-29

`0043_hide_platform_owner_and_audit_role_changes.sql` and test `0037` are used by WP2 (0034-0041 ECR port, 0042 roster intake remain reserved).
