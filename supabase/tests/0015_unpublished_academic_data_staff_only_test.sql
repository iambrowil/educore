-- EduCore Integrity Test 0015: unpublished academic data is staff-only.
-- Catalog assertions; run after Migration 0022.

begin;

do $$
declare
  v_score_policy text;
  v_result_policy text;
  v_snapshot_policy text;
begin
  select qual into v_score_policy
  from pg_policies
  where schemaname = 'public'
    and tablename = 'assessment_scores'
    and policyname = 'assessment_scores_select_scoped';

  if v_score_policy is null then
    raise exception 'FAIL: assessment score SELECT policy is missing.';
  end if;
  if position('is_student_self' in v_score_policy) > 0
     or position('is_authorized_guardian' in v_score_policy) > 0 then
    raise exception 'FAIL: students or guardians can read raw assessment evidence before official publication.';
  end if;
  if position('is_assigned_teacher' in v_score_policy) = 0
     or position('results.read_school' in v_score_policy) = 0 then
    raise exception 'FAIL: staff access to assessment evidence is not properly scoped.';
  end if;

  select qual into v_result_policy
  from pg_policies
  where schemaname = 'public'
    and tablename = 'computed_results'
    and policyname = 'computed_results_select_scoped';

  if v_result_policy is null then
    raise exception 'FAIL: computed result SELECT policy is missing.';
  end if;
  if position('is_student_self' in v_result_policy) > 0
     or position('is_authorized_guardian' in v_result_policy) > 0 then
    raise exception 'FAIL: students or guardians can read finalized-but-unpublished computed results.';
  end if;
  if position('is_assigned_teacher' in v_result_policy) = 0
     or position('results.read_school' in v_result_policy) = 0 then
    raise exception 'FAIL: staff access to computed results is not properly scoped.';
  end if;

  select qual into v_snapshot_policy
  from pg_policies
  where schemaname = 'public'
    and tablename = 'report_snapshots'
    and policyname = 'report_snapshots_select_scoped';

  if v_snapshot_policy is null
     or position('is_official' in v_snapshot_policy) = 0
     or position('is_student_self' in v_snapshot_policy) = 0
     or position('is_authorized_guardian' in v_snapshot_policy) = 0 then
    raise exception 'FAIL: student and guardian access is not confined to official, linked report snapshots.';
  end if;

  raise notice 'PASS: students and guardians are limited to official report snapshots; staff retain scoped evidence access.';
end;
$$;

rollback;
