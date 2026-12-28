-- ECR extraction review and verification structural regression checks.
-- Compatible with the original verification RPC and the administrator-replacement signature.

begin;

do $$
declare
  v_definition text;
  v_check text;
  v_verify_proc regprocedure;
begin
  if to_regclass('public.ecr_extraction_row_revisions') is null then
    raise exception 'Immutable extraction-row revision history is required.';
  end if;

  if not exists (
    select 1 from pg_trigger
    where tgrelid = 'public.ecr_extraction_row_revisions'::regclass
      and tgname = 'trg_ecr_extraction_revisions_immutable'
      and not tgisinternal
  ) then
    raise exception 'Extraction-row revision history must be immutable.';
  end if;

  select pg_get_constraintdef(oid) into v_check
  from pg_constraint
  where conrelid = 'public.ecr_extracted_rows'::regclass
    and conname = 'ecr_extracted_rows_match_status_check';

  if v_check is null or v_check not ilike '%excluded%' then
    raise exception 'Extraction rows must support explicit audited exclusion.';
  end if;

  if to_regprocedure('public.review_ecr_extracted_row(uuid,text,text,text,uuid,jsonb,jsonb,text,text,boolean)') is null then
    raise exception 'The audited extraction-row review RPC is required.';
  end if;

  v_definition := pg_get_functiondef(
    to_regprocedure('public.review_ecr_extracted_row(uuid,text,text,text,uuid,jsonb,jsonb,text,text,boolean)')
  );
  if v_definition not ilike '%is_ecr_subject_editor%'
     or v_definition not ilike '%ecr_extraction_row_revisions%'
     or v_definition not ilike '%reviewed_by%'
     or v_definition not ilike '%excluded%' then
    raise exception 'Extraction-row review must enforce subject-editor/admin access, audit changes, and support explicit exclusion.';
  end if;

  if to_regprocedure('public.get_ecr_review_roster(uuid)') is null then
    raise exception 'The authorized enrolled-roster lookup for ECR review is required.';
  end if;

  v_definition := pg_get_functiondef(to_regprocedure('public.get_ecr_review_roster(uuid)'));
  if v_definition not ilike '%is_ecr_subject_editor%'
     or v_definition not ilike '%student_section_enrollments%' then
    raise exception 'ECR review roster lookup must enforce assigned subject-editor/admin access and use the active section roster.';
  end if;

  v_verify_proc := coalesce(
    to_regprocedure('public.verify_ecr_submission(uuid,text,boolean)'),
    to_regprocedure('public.verify_ecr_submission(uuid,text)')
  );
  if v_verify_proc is null then
    raise exception 'The ECR verification and promotion RPC is required.';
  end if;

  v_definition := pg_get_functiondef(v_verify_proc);
  if v_definition not ilike '%is_ecr_subject_editor%'
     or v_definition not ilike '%ecr_subject_grade_records%'
     or v_definition not ilike '%ecr_grade_record_revisions%'
     or v_definition not ilike '%reviewed_at%' then
    raise exception 'Submission verification must require reviewed rows and create canonical records with audit history.';
  end if;

  if has_function_privilege('anon', 'public.review_ecr_extracted_row(uuid,text,text,text,uuid,jsonb,jsonb,text,text,boolean)', 'EXECUTE')
     or has_function_privilege('anon', 'public.get_ecr_review_roster(uuid)', 'EXECUTE')
     or (
       to_regprocedure('public.verify_ecr_submission(uuid,text)') is not null
       and has_function_privilege('anon', 'public.verify_ecr_submission(uuid,text)', 'EXECUTE')
     )
     or (
       to_regprocedure('public.verify_ecr_submission(uuid,text,boolean)') is not null
       and has_function_privilege('anon', 'public.verify_ecr_submission(uuid,text,boolean)', 'EXECUTE')
     ) then
    raise exception 'Anonymous clients must not review or verify ECR submissions.';
  end if;
end;
$$;

rollback;
