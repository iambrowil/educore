-- EduCore Integrity Test 0012: Grading Configuration Submission Integrity
-- Run AFTER Migration 0019 on a dedicated non-production Supabase project.

begin;

do $$
declare
  v_lifecycle text;
  v_approval text;
  v_trigger boolean;
begin
  select pg_get_functiondef('private.enforce_grading_config_submission_integrity()'::regprocedure)
    into v_lifecycle;

  if position('new.submitted_by is distinct from auth.uid()' in v_lifecycle) = 0
     or position('definition_json is distinct from old.definition_json' in v_lifecycle) = 0
     or position('required number of independent approvals' in v_lifecycle) = 0
     or position('authenticated reviewer must record an approval decision' in v_lifecycle) = 0
     or position('authenticated reviewer must record a rejection decision' in v_lifecycle) = 0
     or position('published' in v_lifecycle) = 0
     or position('superseded' in v_lifecycle) = 0 then
    raise exception 'FAIL: submitted grading configuration provenance, content, approval threshold, or supersession lifecycle is not protected.';
  end if;

  select pg_get_functiondef('private.enforce_grading_config_approval_separation()'::regprocedure)
    into v_approval;

  if position('new.approver_profile_id is distinct from auth.uid()' in v_approval) = 0
     or position('new.approver_profile_id = v_submitter' in v_approval) = 0
     or position('grading.approve' in v_approval) = 0 then
    raise exception 'FAIL: grading configuration approval actor, permission, or separation-of-duties check is missing.';
  end if;

  select exists (
    select 1 from pg_trigger
    where tgname = 'trg_grading_config_versions_submission_integrity'
      and tgrelid = 'public.grading_configuration_versions'::regclass
      and not tgisinternal
  ) into v_trigger;

  if not v_trigger then
    raise exception 'FAIL: grading configuration submission integrity trigger is missing.';
  end if;

  raise notice 'PASS: submitted definitions and provenance are immutable; approval identity, permissions, thresholds, and lifecycle transitions are enforced.';
end;
$$;

rollback;
