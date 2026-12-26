-- EduCore Migration 0031: Engine approval at approval, publication and revision
-- Extends 0030 beyond submission. Returning a batch stays allowed, and retrying an
-- already published batch still returns its existing snapshot. No data is rewritten.

begin;

create or replace function private.assert_engine_version_approved(p_engine_version text)
returns void
language plpgsql
set search_path = public, pg_temp
as $fn$
declare
  v_status text;
begin
  -- The share lock serializes with a concurrent revocation.
  select status into v_status
  from private.grading_engine_versions
  where engine_version = p_engine_version
  for share;
  if not found or v_status <> 'approved' then
    raise exception 'Grading engine version "%" is not approved.', coalesce(p_engine_version, '(none)')
      using errcode = '55000';
  end if;
end;
$fn$;
revoke all on function private.assert_engine_version_approved(text) from public, anon, authenticated, service_role;

-- The stored version and the version inside the input snapshot must be the same, and approved.
create or replace function private.assert_result_engine_identity(p_engine_version text, p_input_snapshot jsonb)
returns void
language plpgsql
set search_path = public, pg_temp
as $fn$
begin
  if p_input_snapshot->>'engine_version' is distinct from p_engine_version then
    raise exception 'Result snapshot engine version does not match the stored engine version.'
      using errcode = '55000';
  end if;
  perform private.assert_engine_version_approved(p_engine_version);
end;
$fn$;
revoke all on function private.assert_result_engine_identity(text, jsonb) from public, anon, authenticated, service_role;

create or replace function public.review_grade_submission(
  p_batch_id uuid,
  p_decision text,
  p_note text default ''
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_batch public.grade_submission_batches%rowtype;
  v_actor uuid := auth.uid();
  v_result_id uuid;
begin
  if v_actor is null then
    raise exception 'Authentication is required.' using errcode = '42501';
  end if;
  if p_decision not in ('returned', 'approved') then
    raise exception 'Decision must be returned or approved.' using errcode = '22023';
  end if;
  if char_length(btrim(coalesce(p_note, ''))) > 1000 then
    raise exception 'Review note cannot exceed 1000 characters.' using errcode = '22023';
  end if;

  select * into v_batch
  from public.grade_submission_batches
  where id = p_batch_id
  for update;

  if not found then
    raise exception 'Submission not found.' using errcode = 'P0002';
  end if;
  if not private.has_permission(v_batch.school_id, 'results.finalize') then
    raise exception 'The results.finalize permission is required.' using errcode = '42501';
  end if;
  if v_batch.submitted_by = v_actor then
    raise exception 'A teacher cannot review or approve their own submission.' using errcode = '42501';
  end if;
  if v_batch.status <> 'submitted' then
    raise exception 'Only submitted batches can be reviewed.' using errcode = '22000';
  end if;
  if p_decision = 'returned' and char_length(btrim(coalesce(p_note, ''))) < 5 then
    raise exception 'A return note of at least 5 characters is required.' using errcode = '22023';
  end if;

  if p_decision = 'approved' then
    for v_result_id in select value::uuid from jsonb_array_elements_text(v_batch.result_ids)
    loop
      -- Lock before checking so the row cannot change between check and finalization.
      perform private.assert_result_engine_identity(cr.engine_version, cr.input_snapshot_json)
      from public.computed_results cr
      where cr.school_id = v_batch.school_id and cr.id = v_result_id
      for update;

      update public.computed_results
      set result_status = 'finalized',
          finalized_by = v_actor,
          finalized_at = now()
      where school_id = v_batch.school_id
        and id = v_result_id
        and class_offering_id = v_batch.class_offering_id
        and config_version_id = v_batch.config_version_id
        and result_status = 'draft';
      if not found then
        raise exception 'A submitted result changed or is no longer a draft; approval was cancelled.' using errcode = '22000';
      end if;
    end loop;
  end if;

  update public.grade_submission_batches
  set status = p_decision,
      reviewed_by = v_actor,
      review_note = btrim(coalesce(p_note, '')),
      reviewed_at = now()
  where id = v_batch.id;

  insert into public.grade_submission_events (
    school_id, batch_id, actor_profile_id, event_code, note
  ) values (
    v_batch.school_id, v_batch.id, v_actor, p_decision, btrim(coalesce(p_note, ''))
  );

  insert into public.audit_logs (
    school_id, actor_profile_id, action_code, entity_table, entity_id, details_json
  ) values (
    v_batch.school_id, v_actor,
    case when p_decision = 'approved' then 'grades.approved' else 'grades.returned' end,
    'grade_submission_batches', v_batch.id,
    jsonb_build_object('submitted_by', v_batch.submitted_by, 'note', btrim(coalesce(p_note, '')))
  );
end;
$$;

create or replace function public.publish_grade_submission(p_batch_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_batch public.grade_submission_batches%rowtype;
  v_actor uuid := auth.uid();
  v_school_year_id uuid;
  v_academic_period_id uuid;
  v_snapshot_id uuid;
  v_result_count integer;
  v_results_json jsonb;
  v_published_at timestamptz := now();
begin
  if v_actor is null then
    raise exception 'Authentication is required.' using errcode = '42501';
  end if;

  select * into v_batch
  from public.grade_submission_batches
  where id = p_batch_id
  for update;

  if not found then
    raise exception 'Approved grade submission not found.' using errcode = 'P0002';
  end if;
  if not private.has_permission(v_batch.school_id, 'results.finalize') then
    raise exception 'The results.finalize permission is required to publish official reports.' using errcode = '42501';
  end if;

  if v_batch.status = 'published' then
    select id into v_snapshot_id
    from public.report_snapshots
    where school_id = v_batch.school_id
      and report_type = 'class_record'
      and is_official = true
      and payload_json->>'submission_batch_id' = v_batch.id::text
    limit 1;
    if v_snapshot_id is null then
      raise exception 'Published batch is missing its immutable class-record snapshot.' using errcode = '55000';
    end if;
    return v_snapshot_id;
  end if;

  if v_batch.status <> 'approved' then
    raise exception 'Only approved grade submissions can be published.' using errcode = '22000';
  end if;

  -- Lock the results so their versions cannot change before the snapshot is written.
  perform 1 from public.computed_results cr
  where cr.school_id = v_batch.school_id
    and cr.id in (select value::uuid from jsonb_array_elements_text(v_batch.result_ids))
  for update;
  perform private.assert_result_engine_identity(cr.engine_version, cr.input_snapshot_json)
  from public.computed_results cr
  where cr.school_id = v_batch.school_id
    and cr.id in (select value::uuid from jsonb_array_elements_text(v_batch.result_ids));

  select ap.school_year_id, ap.id
    into v_school_year_id, v_academic_period_id
  from public.class_offerings co
  join public.academic_periods ap
    on ap.school_id = co.school_id and ap.id = co.academic_period_id
  where co.school_id = v_batch.school_id
    and co.id = v_batch.class_offering_id;

  if v_academic_period_id is null then
    raise exception 'The class offering academic period is unavailable.' using errcode = '23503';
  end if;

  select count(*) into v_result_count
  from public.computed_results cr
  where cr.school_id = v_batch.school_id
    and cr.id in (select value::uuid from jsonb_array_elements_text(v_batch.result_ids))
    and cr.class_offering_id = v_batch.class_offering_id
    and cr.config_version_id = v_batch.config_version_id
    and cr.result_status in ('finalized', 'revised');

  if v_result_count <> jsonb_array_length(v_batch.result_ids) then
    raise exception 'Every submitted learner result must be finalized before publication.' using errcode = '22000';
  end if;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'student_id', cr.student_id,
      'student_number', sp.student_number,
      'student_name', concat_ws(' ', sp.first_name, sp.middle_name, sp.last_name, sp.suffix),
      'final_numeric_grade', cr.final_numeric_grade,
      'final_descriptor', cr.final_descriptor,
      'raw_weighted_score', cr.raw_weighted_score,
      'competency_summary', cr.competency_summary,
      'input_snapshot_json', cr.input_snapshot_json,
      'snapshot_checksum', cr.snapshot_checksum,
      'engine_version', cr.engine_version,
      'config_version_id', cr.config_version_id,
      'finalized_by', cr.finalized_by,
      'finalized_at', cr.finalized_at
    )
    order by sp.last_name, sp.first_name, sp.student_number
  ), '[]'::jsonb)
  into v_results_json
  from public.computed_results cr
  join public.student_profiles sp
    on sp.school_id = cr.school_id and sp.id = cr.student_id
  where cr.school_id = v_batch.school_id
    and cr.id in (select value::uuid from jsonb_array_elements_text(v_batch.result_ids))
    and cr.class_offering_id = v_batch.class_offering_id
    and cr.config_version_id = v_batch.config_version_id
    and cr.result_status in ('finalized', 'revised');

  v_snapshot_id := gen_random_uuid();
  insert into public.report_snapshots (
    id, school_id, report_type, is_official, school_year_id, academic_period_id,
    class_offering_id, payload_json, payload_checksum, generated_by
  ) values (
    v_snapshot_id, v_batch.school_id, 'class_record', true, v_school_year_id,
    v_academic_period_id, v_batch.class_offering_id,
    jsonb_build_object(
      'submission_batch_id', v_batch.id,
      'config_version_id', v_batch.config_version_id,
      'class_offering_id', v_batch.class_offering_id,
      'published_at', v_published_at,
      'published_by', v_actor,
      'learner_count', v_result_count,
      'results', v_results_json
    ),
    repeat('0', 64),
    v_actor
  );

  insert into public.report_snapshots (
    school_id, report_type, is_official, school_year_id, academic_period_id,
    student_id, class_offering_id, payload_json, payload_checksum, generated_by
  )
  select
    cr.school_id, 'student_progress', true, v_school_year_id, v_academic_period_id,
    cr.student_id, v_batch.class_offering_id,
    jsonb_build_object(
      'submission_batch_id', v_batch.id,
      'student_id', cr.student_id,
      'student_number', sp.student_number,
      'student_name', concat_ws(' ', sp.first_name, sp.middle_name, sp.last_name, sp.suffix),
      'config_version_id', cr.config_version_id,
      'final_numeric_grade', cr.final_numeric_grade,
      'final_descriptor', cr.final_descriptor,
      'raw_weighted_score', cr.raw_weighted_score,
      'competency_summary', cr.competency_summary,
      'input_snapshot_json', cr.input_snapshot_json,
      'snapshot_checksum', cr.snapshot_checksum,
      'engine_version', cr.engine_version,
      'finalized_by', cr.finalized_by,
      'finalized_at', cr.finalized_at,
      'published_at', v_published_at,
      'published_by', v_actor
    ),
    repeat('0', 64),
    v_actor
  from public.computed_results cr
  join public.student_profiles sp
    on sp.school_id = cr.school_id and sp.id = cr.student_id
  where cr.school_id = v_batch.school_id
    and cr.id in (select value::uuid from jsonb_array_elements_text(v_batch.result_ids))
    and cr.class_offering_id = v_batch.class_offering_id
    and cr.config_version_id = v_batch.config_version_id
    and cr.result_status in ('finalized', 'revised');

  update public.grade_submission_batches
  set status = 'published'
  where id = v_batch.id and status = 'approved';

  insert into public.grade_submission_events (
    school_id, batch_id, actor_profile_id, event_code, note
  ) values (
    v_batch.school_id, v_batch.id, v_actor, 'published',
    'Official class record and learner progress snapshots published.'
  );

  insert into public.audit_logs (
    school_id, actor_profile_id, action_code, entity_table, entity_id, details_json
  ) values (
    v_batch.school_id, v_actor, 'grades.published', 'report_snapshots', v_snapshot_id,
    jsonb_build_object('submission_batch_id', v_batch.id, 'learner_count', v_result_count)
  );

  return v_snapshot_id;
end;
$fn$;

create or replace function public.revise_computed_result(
  p_computed_result_id uuid,
  p_reason text,
  p_raw_weighted_score numeric,
  p_final_numeric_grade numeric,
  p_final_descriptor text,
  p_competency_summary jsonb,
  p_input_snapshot_json jsonb,
  p_snapshot_checksum text,
  p_engine_version text
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_result public.computed_results%rowtype;
  v_revision_id uuid := gen_random_uuid();
  v_previous_snapshot jsonb;
  v_new_snapshot jsonb;
begin
  if auth.uid() is null then
    raise exception 'An authenticated user is required to revise a result.'
      using errcode = '42501';
  end if;

  if char_length(btrim(coalesce(p_reason, ''))) < 5
     or char_length(btrim(p_reason)) > 500 then
    raise exception 'Revision reason must contain 5 to 500 characters.'
      using errcode = '22023';
  end if;

  if p_input_snapshot_json is null
     or p_competency_summary is null
     or p_snapshot_checksum is null
     or p_snapshot_checksum !~ '^[0-9a-f]{64}$'
     or char_length(btrim(coalesce(p_engine_version, ''))) not between 1 and 40 then
    raise exception 'Revision snapshot, checksum, and engine version are required and must be valid.'
      using errcode = '22023';
  end if;

  select *
  into v_result
  from public.computed_results
  where id = p_computed_result_id
  for update;

  if not found then
    raise exception 'Computed result not found.'
      using errcode = 'P0002';
  end if;

  if v_result.result_status not in ('finalized', 'revised') then
    raise exception 'Only finalized results can use the revision workflow.'
      using errcode = '22000';
  end if;

  if not private.has_permission(v_result.school_id, 'results.revise') then
    raise exception 'The results.revise permission is required.'
      using errcode = '42501';
  end if;

  perform private.assert_engine_version_approved(p_engine_version);
  if p_input_snapshot_json->>'engine_version' is distinct from p_engine_version then
    raise exception 'Revision snapshot engine version does not match the stated engine version.'
      using errcode = '22023';
  end if;

  v_previous_snapshot := jsonb_build_object(
    'result_status', v_result.result_status,
    'raw_weighted_score', v_result.raw_weighted_score,
    'final_numeric_grade', v_result.final_numeric_grade,
    'final_descriptor', v_result.final_descriptor,
    'competency_summary', v_result.competency_summary,
    'input_snapshot_json', v_result.input_snapshot_json,
    'snapshot_checksum', v_result.snapshot_checksum,
    'engine_version', v_result.engine_version
  );

  v_new_snapshot := jsonb_build_object(
    'result_status', 'revised',
    'raw_weighted_score', p_raw_weighted_score,
    'final_numeric_grade', p_final_numeric_grade,
    'final_descriptor', p_final_descriptor,
    'competency_summary', p_competency_summary,
    'input_snapshot_json', p_input_snapshot_json,
    'snapshot_checksum', p_snapshot_checksum,
    'engine_version', p_engine_version
  );

  insert into public.result_revisions (
    id, school_id, computed_result_id, previous_snapshot, new_snapshot,
    reason, requested_by
  ) values (
    v_revision_id, v_result.school_id, v_result.id,
    v_previous_snapshot, v_new_snapshot, btrim(p_reason), auth.uid()
  );

  update public.computed_results
  set result_status = 'revised',
      raw_weighted_score = p_raw_weighted_score,
      final_numeric_grade = p_final_numeric_grade,
      final_descriptor = p_final_descriptor,
      competency_summary = p_competency_summary,
      input_snapshot_json = p_input_snapshot_json,
      snapshot_checksum = p_snapshot_checksum,
      engine_version = p_engine_version
  where id = v_result.id;

  insert into public.audit_logs (
    school_id, actor_profile_id, action_code, entity_table, entity_id, details_json
  ) values (
    v_result.school_id,
    auth.uid(),
    'result.revised',
    'computed_results',
    v_result.id,
    jsonb_build_object('revision_id', v_revision_id, 'reason', btrim(p_reason))
  );

  return v_revision_id;
end;
$$;

commit;
