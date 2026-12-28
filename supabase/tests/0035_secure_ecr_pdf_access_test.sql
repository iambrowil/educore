-- Migration 0040 structural regression checks.
-- Run only after migrations 0001-0040 in a disposable non-production database.

begin;

do $$
declare
  v_definition text;
begin
  if to_regprocedure('public.get_ecr_submission_file_access(uuid)') is null then
    raise exception 'The secure ECR file-access authorization RPC is required.';
  end if;

  v_definition := pg_get_functiondef(to_regprocedure('public.get_ecr_submission_file_access(uuid)'));
  if v_definition not ilike '%is_ecr_subject_editor%'
     or v_definition not ilike '%is_section_adviser%'
     or v_definition not ilike '%storage_path%' then
    raise exception 'Original ECR PDF access must be scoped to assigned subject editors, authorized administrators, or the section adviser.';
  end if;

  if to_regprocedure('public.get_adviser_ecr_submission_files(uuid,uuid,uuid)') is null then
    raise exception 'The adviser source ECR list RPC is required.';
  end if;

  v_definition := pg_get_functiondef(to_regprocedure('public.get_adviser_ecr_submission_files(uuid,uuid,uuid)'));
  if v_definition not ilike '%is_section_adviser%'
     or v_definition not ilike '%review_status <> %superseded%' then
    raise exception 'Adviser source ECR listing must be scoped to the assigned section and omit superseded submissions.';
  end if;

  if has_function_privilege('anon', 'public.get_ecr_submission_file_access(uuid)', 'EXECUTE')
     or has_function_privilege('anon', 'public.get_adviser_ecr_submission_files(uuid,uuid,uuid)', 'EXECUTE') then
    raise exception 'Anonymous clients must not access ECR file metadata.';
  end if;
end;
$$;

rollback;
