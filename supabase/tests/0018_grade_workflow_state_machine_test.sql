-- EduCore Integrity Test 0018: grade workflow state-machine and retry safety.
-- Verifies the database RPC definitions preserve the supported lifecycle:
-- submitted -> returned -> resubmitted -> approved -> published.
-- This is a catalog/function-definition test, not a live persona simulation.

begin;

do $$
declare
  v_submit text;
  v_review text;
  v_publish text;
  v_lock_result text;
begin
  v_submit := lower(pg_get_functiondef('public.submit_grade_batch(uuid, uuid, jsonb)'::regprocedure));
  v_review := lower(pg_get_functiondef('public.review_grade_submission(uuid, text, text)'::regprocedure));
  v_publish := lower(pg_get_functiondef('public.publish_grade_submission(uuid)'::regprocedure));
  v_lock_result := lower(pg_get_functiondef('private.prevent_submitted_result_change()'::regprocedure));

  -- A returned batch must not permanently block a teacher from submitting again.
  -- The submit RPC blocks only an outstanding submitted batch, and accepts draft results.
  if position('b.status = ''submitted''' in v_submit) = 0
     or position('cr.result_status = ''draft''' in v_submit) = 0 then
    raise exception 'FAIL: resubmission after return is not supported by the submission RPC.';
  end if;

  -- Review can only act on submitted batches; returning does not finalize grades.
  if position('v_batch.status <> ''submitted''' in v_review) = 0
     or position('set status = p_decision' in v_review) = 0
     or position('if p_decision = ''approved'' then' in v_review) = 0
     or position('set result_status = ''finalized''' in v_review) = 0 then
    raise exception 'FAIL: return/approval state transitions are not correctly separated.';
  end if;

  -- Evidence/results are locked only while a batch is awaiting review, allowing correction
  -- after a return while preserving the submitted snapshot during review.
  if position('b.status = ''submitted''' in v_lock_result) = 0
     or position('calculated results are locked while awaiting independent review' in v_lock_result) = 0 then
    raise exception 'FAIL: submitted result lock does not preserve the review boundary.';
  end if;

  -- Publishing is approved-only, and retrying a published batch returns its existing
  -- class-record snapshot rather than generating a duplicate publication.
  if position('if v_batch.status = ''published'' then' in v_publish) = 0
     or position('payload_json->>''submission_batch_id''' in v_publish) = 0
     or position('return v_snapshot_id' in v_publish) = 0
     or position('if v_batch.status <> ''approved''' in v_publish) = 0 then
    raise exception 'FAIL: publication is not approved-only and idempotent.';
  end if;

  -- Publication records immutable lifecycle events for later audit.
  if position('event_code, note' in v_publish) = 0
     or position('''published''' in v_publish) = 0
     or position('''grades.published''' in v_publish) = 0 then
    raise exception 'FAIL: publication does not append a publication event and audit entry.';
  end if;

  raise notice 'PASS: return/resubmit path, submitted-only locks, approval finalization, approved-only publication, and idempotent publication retry are present.';
end;
$$;

rollback;
