-- Migration 0041 RLS regression checks.
-- Run only after migrations 0001-0041 in a disposable non-production database.

begin;

do $$
declare
  v_submission_policy text;
  v_extracted_policy text;
begin
  select qual into v_submission_policy
  from pg_policies
  where schemaname = 'public'
    and tablename = 'ecr_submissions'
    and policyname = 'ecr_submissions_select_scoped';

  if v_submission_policy is null then
    raise exception 'The scoped ECR submission SELECT policy is required.';
  end if;

  if v_submission_policy not ilike '%results.revise%'
     or v_submission_policy not ilike '%is_ecr_subject_editor%'
     or v_submission_policy ilike '%is_section_adviser%' then
    raise exception 'Submission SELECT must support authorized revisers and subject editors, without direct adviser access.';
  end if;

  select qual into v_extracted_policy
  from pg_policies
  where schemaname = 'public'
    and tablename = 'ecr_extracted_rows'
    and policyname = 'ecr_extracted_rows_select_scoped';

  if v_extracted_policy is null then
    raise exception 'The scoped extracted-row SELECT policy is required.';
  end if;

  if v_extracted_policy not ilike '%results.revise%'
     or v_extracted_policy not ilike '%is_ecr_subject_editor%'
     or v_extracted_policy ilike '%is_section_adviser%' then
    raise exception 'Extracted-row SELECT must support authorized revisers and subject editors, without direct adviser access.';
  end if;

  if has_table_privilege('anon', 'public.ecr_extracted_rows', 'SELECT')
     or has_table_privilege('anon', 'public.ecr_submissions', 'SELECT') then
    raise exception 'Anonymous users must not read ECR submissions or extracted rows.';
  end if;
end;
$$;

rollback;
