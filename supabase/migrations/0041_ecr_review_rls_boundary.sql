-- EduCore Migration 0041: tighten ECR review data access
-- Advisers use the purpose-built consolidation and signed-source-file RPCs. They do
-- not need direct access to raw extraction payloads or submission internals.
-- Administrators granted results.revise must be able to load the review workspace.
-- This migration changes RLS only; it does not modify academic records.

begin;

drop policy if exists ecr_submissions_select_scoped on public.ecr_submissions;
create policy ecr_submissions_select_scoped
  on public.ecr_submissions for select to authenticated
  using (
    private.has_permission(school_id, 'results.read_school')
    or private.has_permission(school_id, 'results.finalize')
    or private.has_permission(school_id, 'results.revise')
    or private.is_ecr_subject_editor(school_id, class_offering_id)
  );

drop policy if exists ecr_extracted_rows_select_scoped on public.ecr_extracted_rows;
create policy ecr_extracted_rows_select_scoped
  on public.ecr_extracted_rows for select to authenticated
  using (
    private.has_permission(school_id, 'results.read_school')
    or private.has_permission(school_id, 'results.finalize')
    or private.has_permission(school_id, 'results.revise')
    or exists (
      select 1
      from public.ecr_submissions s
      where s.school_id = ecr_extracted_rows.school_id
        and s.id = ecr_extracted_rows.submission_id
        and private.is_ecr_subject_editor(s.school_id, s.class_offering_id)
    )
  );

commit;
