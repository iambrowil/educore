-- EduCore Integrity Test 0017: grade submission and independent reviewer guardrails.
-- Catalog-level verification of the SECURITY DEFINER RPC boundaries.
-- Runtime assigned-teacher isolation is separately exercised by test 0002.

begin;

do $$
declare
  v_submit text;
  v_review text;
  v_publish text;
begin
  v_submit := lower(pg_get_functiondef('public.submit_grade_batch(uuid, uuid, jsonb)'::regprocedure));
  v_review := lower(pg_get_functiondef('public.review_grade_submission(uuid, text, text)'::regprocedure));
  v_publish := lower(pg_get_functiondef('public.publish_grade_submission(uuid)'::regprocedure));

  -- Submission must be bound to an assigned teacher and the selected school/offering.
  if position('assessments.manage_assigned' in v_submit) = 0
     or position('is_assigned_teacher' in v_submit) = 0
     or position('p_school_id' in v_submit) = 0
     or position('p_class_offering_id' in v_submit) = 0 then
    raise exception 'FAIL: grade submission is missing school-scoped assigned-teacher authorization.';
  end if;

  -- Reviewer must have the independent finalize permission and cannot review their own batch.
  if position('results.finalize' in v_review) = 0
     or position('v_batch.submitted_by = v_actor' in v_review) = 0 then
    raise exception 'FAIL: reviewer permission or submitter/reviewer separation guard is missing.';
  end if;

  if position('v_batch.status <> ''submitted''' in v_review) = 0
     or position('p_decision not in' in v_review) = 0 then
    raise exception 'FAIL: review RPC does not restrict decisions to submitted batches.';
  end if;

  -- Publication requires independent reviewer authority and an approved batch.
  if position('results.finalize' in v_publish) = 0
     or position('v_batch.status <> ''approved''' in v_publish) = 0
     or position('is_official' in v_publish) = 0
     or position('student_progress' in v_publish) = 0 then
    raise exception 'FAIL: official publication is not gated by reviewer authority and approval.';
  end if;

  -- The RPCs must remain unavailable to anonymous/public callers.
  if has_function_privilege('anon', 'public.submit_grade_batch(uuid, uuid, jsonb)', 'EXECUTE')
     or has_function_privilege('anon', 'public.review_grade_submission(uuid, text, text)', 'EXECUTE')
     or has_function_privilege('anon', 'public.publish_grade_submission(uuid)', 'EXECUTE') then
    raise exception 'FAIL: anonymous callers can execute grade workflow RPCs.';
  end if;

  raise notice 'PASS: assigned-teacher submission, independent reviewer separation, approved-only publication, and anonymous RPC denial are present.';
end;
$$;

rollback;
