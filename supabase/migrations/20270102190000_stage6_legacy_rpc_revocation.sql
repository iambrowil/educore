-- EduCore Stage 6: revoke execution of every legacy grading assertion/submission/revision/review/publication RPC.
-- Functions and historical rows are retained; this is an execution-boundary change only.
begin;

revoke all on function public.assert_teacher_offering_submission(uuid, uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.submit_grade_batch(uuid, uuid, jsonb)
  from public, anon, authenticated, service_role;
revoke all on function public.revise_computed_result(
  uuid, text, numeric, numeric, text, jsonb, jsonb, text, text
) from public, anon, authenticated, service_role;
revoke all on function public.review_grade_submission(uuid, text, text)
  from public, anon, authenticated, service_role;
revoke all on function public.publish_grade_submission(uuid)
  from public, anon, authenticated, service_role;

commit;
