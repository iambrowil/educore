-- Migration 0039 structural regression checks.
-- Run only after migrations 0001-0039 in a disposable non-production database.

begin;

do $$
declare
  v_definition text;
begin
  if to_regprocedure('public.verify_ecr_submission(uuid,text,boolean)') is null then
    raise exception 'The ECR verification RPC with explicit replacement control is required.';
  end if;

  v_definition := pg_get_functiondef(
    to_regprocedure('public.verify_ecr_submission(uuid,text,boolean)')
  );

  if v_definition not ilike '%p_replace_existing%'
     or v_definition not ilike '%v_actor_role <> %administrator%'
     or v_definition not ilike '%ecr_grade_record_revisions%'
     or v_definition not ilike '%record_status = %superseded%'
     or v_definition not ilike '%review_status = %superseded%' then
    raise exception 'ECR replacement must be administrator-only, explicit, and audited for old records and submissions.';
  end if;

  if has_function_privilege('anon', 'public.verify_ecr_submission(uuid,text,boolean)', 'EXECUTE') then
    raise exception 'Anonymous clients must not verify or replace ECR submissions.';
  end if;
end;
$$;

rollback;
