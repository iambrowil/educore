-- EduCore Integrity Test 0009: Grading Configuration Review Workflow
-- Run AFTER Migration 0016 on a dedicated non-production Supabase project.

begin;

do $$
declare
  v_approval_trigger boolean;
  v_approval_function text;
  v_publish_function text;
begin
  select exists (
    select 1 from pg_trigger
    where tgname = 'trg_grading_config_approval_separation'
      and tgrelid = 'public.grading_config_approvals'::regclass
      and not tgisinternal
  ) into v_approval_trigger;

  if not v_approval_trigger then
    raise exception 'FAIL: independent reviewer approval trigger is missing.';
  end if;

  select pg_get_functiondef('private.enforce_grading_config_approval_separation()'::regprocedure)
    into v_approval_function;

  if position('new.approver_profile_id = v_submitter' in v_approval_function) = 0
     or position('in_review' in v_approval_function) = 0 then
    raise exception 'FAIL: approval workflow does not enforce submitted-state and separation of duties.';
  end if;

  select pg_get_functiondef('private.protect_grading_config_version()'::regprocedure)
    into v_publish_function;

  if position('old.status <> ''approved''' in v_publish_function) = 0
     or position('new.published_by is distinct from auth.uid()' in v_publish_function) = 0
     or position('at least 2 distinct approvers' in v_publish_function) = 0 then
    raise exception 'FAIL: publishing does not require approved status, authenticated publisher, and configured approval threshold.';
  end if;

  raise notice 'PASS: grading configuration approval is independent and publishing is gated by approved status and approval threshold.';
end;
$$;

rollback;
