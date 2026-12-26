-- EduCore Migration 0030: Database-enforced grading engine approval
-- submit_grade_batch now accepts a result only when its engine version is registered
-- as approved. Computed results are not rewritten or recalculated.
-- The registry is changed only by migrations (the table owner). No application role,
-- including service_role, has any privilege on it.
-- Also resolves pgcrypto in the extensions schema (the fix 0023 applied elsewhere):
-- the 0013 function called public.digest, which fails on that layout.

begin;

create table if not exists private.grading_engine_versions (
  engine_version    text primary key
                    check (char_length(btrim(engine_version)) between 1 and 40),
  status            text not null check (status in ('approved', 'not_approved', 'revoked')),
  approved_at       timestamptz null,
  revoked_at        timestamptz null,
  release_reference text not null check (char_length(btrim(release_reference)) >= 5),
  created_at        timestamptz not null default timezone('utc', now()),
  updated_at        timestamptz not null default timezone('utc', now()),
  constraint grading_engine_versions_status_dates check (
    (status = 'approved' and approved_at is not null and revoked_at is null)
    or (status = 'not_approved' and approved_at is null and revoked_at is null)
    or (status = 'revoked' and revoked_at is not null)
  )
);

alter table private.grading_engine_versions enable row level security;
revoke all on table private.grading_engine_versions from public, anon, authenticated, service_role;

drop trigger if exists trg_grading_engine_versions_updated_at on private.grading_engine_versions;
create trigger trg_grading_engine_versions_updated_at
  before update on private.grading_engine_versions
  for each row execute function private.set_updated_at();

-- Revoke a version; never delete its history.
drop trigger if exists trg_grading_engine_versions_no_delete on private.grading_engine_versions;
create trigger trg_grading_engine_versions_no_delete
  before delete on private.grading_engine_versions
  for each row execute function private.prevent_mutation();

-- No version is approved here. Approval for official grading is a separate, later migration
-- made after parity review. "on conflict do nothing" means a rerun never changes a status.
insert into private.grading_engine_versions (engine_version, status, approved_at, release_reference) values
  ('1.2.0-deterministic', 'not_approved', null, 'DepEd two-decimal profile, awaiting review'),
  ('1.1.0-deterministic', 'not_approved', null, 'Conversion integrity fix, superseded before approval'),
  ('1.0.0-deterministic', 'not_approved', null, 'Legacy engine string stored on results before 1.1.0'),
  ('1.0.0', 'not_approved', null, 'Legacy short form listed in GRADING-INTEGRITY-002')
on conflict (engine_version) do nothing;

create or replace function public.submit_grade_batch(
  p_school_id uuid,
  p_class_offering_id uuid,
  p_result_ids jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_batch_id uuid := gen_random_uuid();
  v_config_version_id uuid;
  v_offering_status text;
  v_expected_count integer;
  v_assignment_count integer;
  v_result_count integer;
  v_distinct_count integer;
  v_result_id uuid;
  v_result public.computed_results%rowtype;
  v_config_json jsonb;
  v_items_json jsonb;
  v_scores_json jsonb;
  v_engine_status text;
begin
  if v_actor is null then
    raise exception 'Authentication is required.' using errcode = '42501';
  end if;
  select status into v_offering_status from public.class_offerings
  where school_id = p_school_id and id = p_class_offering_id
  for update;
  if not found or v_offering_status <> 'active' then
    raise exception 'Only active class offerings can be submitted.' using errcode = '22000';
  end if;

  if not private.has_permission(p_school_id, 'assessments.manage_assigned')
     or not private.is_assigned_teacher(p_school_id, p_class_offering_id) then
    raise exception 'You are not authorized to submit this class offering.' using errcode = '42501';
  end if;
  if exists (
    select 1 from public.grade_submission_batches b
    where b.school_id = p_school_id
      and b.class_offering_id = p_class_offering_id
      and b.status = 'submitted'
  ) then
    raise exception 'This class already has a submission awaiting review.' using errcode = '55000';
  end if;

  if jsonb_typeof(p_result_ids) <> 'array' or jsonb_array_length(p_result_ids) = 0 then
    raise exception 'At least one learner result is required.' using errcode = '22023';
  end if;

  select count(*) into v_assignment_count
  from public.configuration_assignments ca
  join public.grading_configuration_versions gcv
    on gcv.school_id = ca.school_id and gcv.id = ca.config_version_id
  where ca.school_id = p_school_id
    and ca.class_offering_id = p_class_offering_id
    and ca.status = 'active'
    and gcv.status = 'published';

  if v_assignment_count <> 1 then
    raise exception 'Exactly one active published grading configuration must be assigned.' using errcode = '22000';
  end if;

  select ca.config_version_id into v_config_version_id
  from public.configuration_assignments ca
  join public.grading_configuration_versions gcv
    on gcv.school_id = ca.school_id and gcv.id = ca.config_version_id
  where ca.school_id = p_school_id
    and ca.class_offering_id = p_class_offering_id
    and ca.status = 'active'
    and gcv.status = 'published'
  for update of ca;

  if v_config_version_id is null then
    raise exception 'The active published grading configuration changed during submission.' using errcode = '40001';
  end if;
  select definition_json into v_config_json
  from public.grading_configuration_versions
  where school_id = p_school_id and id = v_config_version_id;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'item_id', ai.id::text,
      'component_key', ai.component_key,
      'title', ai.title,
      'assessment_mode', ai.assessment_mode
    ) || case when ai.max_score is not null then jsonb_build_object('max_score', ai.max_score) else '{}'::jsonb end
    order by ai.sequence_no, ai.id
  ), '[]'::jsonb)
  into v_items_json
  from public.assessment_items ai
  where ai.school_id = p_school_id
    and ai.class_offering_id = p_class_offering_id
    and ai.is_archived = false;

  if jsonb_array_length(v_items_json) = 0 then
    raise exception 'At least one active assessment is required.' using errcode = '22023';
  end if;


  select count(*) into v_expected_count
  from public.student_subject_enrollments sse
  where sse.school_id = p_school_id
    and sse.class_offering_id = p_class_offering_id
    and sse.enrollment_status = 'enrolled';

  select count(*), count(distinct value::uuid)
    into v_result_count, v_distinct_count
  from jsonb_array_elements_text(p_result_ids);

  if v_result_count <> v_distinct_count then
    raise exception 'Duplicate result IDs are not allowed.' using errcode = '22023';
  end if;
  if v_result_count <> v_expected_count then
    raise exception 'Submit one computed result for every currently enrolled learner.' using errcode = '22023';
  end if;

  for v_result_id in select value::uuid from jsonb_array_elements_text(p_result_ids)
  loop
    select * into v_result
    from public.computed_results cr
    where cr.school_id = p_school_id
      and cr.id = v_result_id
      and cr.class_offering_id = p_class_offering_id
      and cr.config_version_id = v_config_version_id
      and cr.result_status = 'draft'
      and (cr.final_numeric_grade is not null or cr.final_descriptor is not null)
    for update;

    if not found then
      raise exception 'Each result must be a valid draft using the active published configuration.' using errcode = '22023';
    end if;

    -- The share lock makes a concurrent revocation wait for this transaction,
    -- or makes this submission see the committed revocation.
    select gev.status into v_engine_status
    from private.grading_engine_versions gev
    where gev.engine_version = v_result.engine_version
    for share;
    if not found or v_engine_status <> 'approved' then
      raise exception 'Grading engine version "%" is not approved for submission. Recalculate and submit again.',
        v_result.engine_version using errcode = '55000';
    end if;
    if not exists (
      select 1 from public.student_subject_enrollments sse
      where sse.school_id = p_school_id
        and sse.class_offering_id = p_class_offering_id
        and sse.student_id = v_result.student_id
        and sse.enrollment_status = 'enrolled'
    ) then
      raise exception 'A submitted result does not belong to a currently enrolled learner.' using errcode = '22023';
    end if;

    select coalesce(jsonb_agg(
      jsonb_build_object(
        'item_id', sc.assessment_item_id::text,
        'status', sc.score_status,
        'numeric_score', sc.numeric_score,
        'descriptive_value', sc.descriptive_value,
        'rubric_level_key', nullif(sc.rubric_levels_json->>'level_key', ''),
        'competency_rating', sc.competency_rating
      )
      order by sc.assessment_item_id
    ), '[]'::jsonb)
    into v_scores_json
    from public.assessment_scores sc
    join public.assessment_items ai
      on ai.school_id = sc.school_id
     and ai.id = sc.assessment_item_id
     and ai.class_offering_id = p_class_offering_id
     and ai.is_archived = false
    where sc.school_id = p_school_id
      and sc.student_id = v_result.student_id;

    if v_result.input_snapshot_json->'config' is distinct from v_config_json
       or v_result.input_snapshot_json->'items' is distinct from v_items_json
       or v_result.input_snapshot_json->'scores' is distinct from v_scores_json
       or v_result.input_snapshot_json->>'engine_version' is distinct from v_result.engine_version then
      raise exception 'Assessment evidence changed after calculation. Recalculate and submit again.' using errcode = '40001';
    end if;
  end loop;

  -- The database, not the browser, generates the SHA-256 checksum stored with each result.
  update public.computed_results cr
  set snapshot_checksum = encode(extensions.digest(cr.input_snapshot_json::text, 'sha256'), 'hex')
  where cr.school_id = p_school_id
    and cr.id in (select value::uuid from jsonb_array_elements_text(p_result_ids));

  insert into public.grade_submission_batches (
    id, school_id, class_offering_id, config_version_id, submitted_by, status, result_ids
  ) values (
    v_batch_id, p_school_id, p_class_offering_id, v_config_version_id, v_actor, 'submitted', p_result_ids
  );

  insert into public.grade_submission_events (
    school_id, batch_id, actor_profile_id, event_code
  ) values (p_school_id, v_batch_id, v_actor, 'submitted');

  insert into public.audit_logs (
    school_id, actor_profile_id, action_code, entity_table, entity_id, details_json
  ) values (
    p_school_id, v_actor, 'grades.submitted', 'grade_submission_batches', v_batch_id,
    jsonb_build_object('class_offering_id', p_class_offering_id, 'result_count', v_result_count)
  );

  return v_batch_id;
end;
$$;

revoke all on function public.submit_grade_batch(uuid, uuid, jsonb) from public, anon;
grant execute on function public.submit_grade_batch(uuid, uuid, jsonb) to authenticated;

commit;
