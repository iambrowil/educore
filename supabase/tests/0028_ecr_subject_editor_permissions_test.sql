-- Migration 0033 structural regression checks.
-- Run only after migrations 0001-0033 in a disposable non-production database.

begin;

do $$
declare
  v_definition text;
  v_policy text;
begin
  if to_regprocedure('private.is_ecr_subject_editor(uuid,uuid)') is null then
    raise exception 'The ECR subject-editor authorization helper is required.';
  end if;

  v_definition := pg_get_functiondef(
    to_regprocedure('private.is_ecr_subject_editor(uuid,uuid)')
  );
  if v_definition not ilike '%assignment_role in (%primary%, %co_teacher%, %substitute%)%' then
    raise exception 'ECR subject-editor helper must exclude observer assignments.';
  end if;

  v_definition := pg_get_functiondef(
    to_regprocedure('public.revise_ecr_subject_grade_record(uuid,jsonb,jsonb,text,text)')
  );
  if v_definition not ilike '%is_ecr_subject_editor%' then
    raise exception 'Grade revision must use the restricted ECR subject-editor helper.';
  end if;

  v_definition := pg_get_functiondef(
    to_regprocedure('public.create_manual_ecr_grade_record(uuid,uuid,jsonb,jsonb,text,text)')
  );
  if v_definition not ilike '%is_ecr_subject_editor%' then
    raise exception 'Manual grade entry must use the restricted ECR subject-editor helper.';
  end if;

  select pg_get_expr(pol.polwithcheck, pol.polrelid)
    into v_policy
  from pg_policy pol
  where pol.polrelid = 'public.ecr_submissions'::regclass
    and pol.polname = 'ecr_submissions_insert_assigned';

  if v_policy is null
     or v_policy not ilike '%is_ecr_subject_editor%'
     or v_policy not ilike '%results.revise%' then
    raise exception 'ECR submission inserts must be restricted to subject editors or authorized administrators.';
  end if;
end;
$$;

rollback;
