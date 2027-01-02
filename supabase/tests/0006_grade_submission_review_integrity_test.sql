-- EduCore Integrity Test 0006: legacy grading RPC retirement and retained historical safeguards.
-- Run after Stage 6. Catalog/privilege assertions only; no legacy workflow is executable.

begin;

do $$
declare
  v_preflight_definer boolean;
  v_submit_definer boolean;
  v_review_definer boolean;
  v_publish_definer boolean;
begin
  if has_table_privilege('authenticated', 'public.computed_results', 'INSERT')
     or has_table_privilege('authenticated', 'public.computed_results', 'UPDATE')
     or has_table_privilege('authenticated', 'public.computed_results', 'DELETE') then
    raise exception 'FAIL: authenticated clients can forge or mutate computed grade results.';
  end if;

  if has_table_privilege('authenticated', 'public.grade_submission_batches', 'INSERT')
     or has_table_privilege('authenticated', 'public.grade_submission_batches', 'UPDATE')
     or has_table_privilege('authenticated', 'public.grade_submission_batches', 'DELETE') then
    raise exception 'FAIL: clients can directly mutate grade submission batches.';
  end if;

  if has_table_privilege('authenticated', 'public.grade_submission_events', 'INSERT')
     or has_table_privilege('authenticated', 'public.grade_submission_events', 'UPDATE')
     or has_table_privilege('authenticated', 'public.grade_submission_events', 'DELETE') then
    raise exception 'FAIL: clients can directly mutate the grade submission event history.';
  end if;

  -- Stage 6 revokes every legacy assertion/submission/revision/review/publication RPC.
  if has_function_privilege('authenticated', 'public.assert_teacher_offering_submission(uuid, uuid)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.submit_grade_batch(uuid, uuid, jsonb)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.review_grade_submission(uuid, text, text)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.publish_grade_submission(uuid)', 'EXECUTE') then
    raise exception 'FAIL: an authenticated client can still execute a retired legacy grading RPC.';
  end if;

  select prosecdef into v_preflight_definer
  from pg_proc
  where oid = 'public.assert_teacher_offering_submission(uuid, uuid)'::regprocedure;

  select prosecdef into v_submit_definer
  from pg_proc
  where oid = 'public.submit_grade_batch(uuid, uuid, jsonb)'::regprocedure;

  select prosecdef into v_publish_definer
  from pg_proc
  where oid = 'public.publish_grade_submission(uuid)'::regprocedure;

  select prosecdef into v_review_definer
  from pg_proc
  where oid = 'public.review_grade_submission(uuid, text, text)'::regprocedure;

  if v_preflight_definer is distinct from true or v_submit_definer is distinct from true or v_review_definer is distinct from true or v_publish_definer is distinct from true then
    raise exception 'FAIL: submission and review RPCs must run as SECURITY DEFINER.';
  end if;

  if not exists (
    select 1 from pg_trigger
    where tgname = 'trg_lock_submitted_assessment_items'
      and tgrelid = 'public.assessment_items'::regclass
      and not tgisinternal
  ) then
    raise exception 'FAIL: assessment definitions are not frozen during independent review.';
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.grade_submission_batches'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) like '%published%'
  ) then
    raise exception 'FAIL: published submission status is not allowed.';
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.grade_submission_events'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) like '%published%'
  ) then
    raise exception 'FAIL: published review event is not allowed.';
  end if;

  if not exists (
    select 1 from pg_trigger
    where tgname = 'trg_lock_submitted_assessment_scores'
      and tgrelid = 'public.assessment_scores'::regclass
      and not tgisinternal
  ) then
    raise exception 'FAIL: assessment evidence is not frozen during independent review.';
  end if;

  if not exists (
    select 1 from pg_trigger
    where tgname = 'trg_lock_submitted_configuration_assignments'
      and tgrelid = 'public.configuration_assignments'::regclass
      and not tgisinternal
  ) then
    raise exception 'FAIL: grading configuration assignments are not frozen during review.';
  end if;

  if not exists (
    select 1 from pg_trigger
    where tgname = 'trg_lock_submitted_subject_enrollments'
      and tgrelid = 'public.student_subject_enrollments'::regclass
      and not tgisinternal
  ) then
    raise exception 'FAIL: subject roster changes are not blocked during independent review.';
  end if;

  if not exists (
    select 1 from pg_trigger
    where tgname = 'trg_lock_submitted_computed_results'
      and tgrelid = 'public.computed_results'::regclass
      and not tgisinternal
  ) then
    raise exception 'FAIL: submitted computed results are not locked.';
  end if;

  if not exists (
    select 1 from pg_trigger
    where tgname = 'trg_grade_submission_events_immutable'
      and tgrelid = 'public.grade_submission_events'::regclass
      and not tgisinternal
  ) then
    raise exception 'FAIL: grade submission event history is not immutable.';
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'report_snapshots'
      and policyname = 'report_snapshots_select_reviewers'
  ) then
    raise exception 'FAIL: authorized reviewers cannot inspect official report snapshots.';
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'report_snapshots'
      and policyname = 'report_snapshots_insert_draft_only'
      and position('is_official = false' in with_check) > 0
  ) then
    raise exception 'FAIL: authenticated direct inserts are not restricted to draft report snapshots.';
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'computed_results'
      and policyname = 'computed_results_select_reviewers'
  ) then
    raise exception 'FAIL: authorized reviewers cannot inspect submitted result snapshots.';
  end if;

  raise notice 'PASS: legacy grading RPCs are revoked while historical definitions, immutable records, and read-only protections remain.';
end;
$$;

rollback;
