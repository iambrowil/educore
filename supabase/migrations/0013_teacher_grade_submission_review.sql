-- EduCore Migration 0013: Teacher grade submission and independent review workflow
-- Apply after migrations 0001-0012 on a dedicated test project first.
-- No production data is modified by adding this migration.

begin;

create table if not exists public.grade_submission_batches (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete restrict,
  class_offering_id uuid not null,
  config_version_id uuid not null,
  submitted_by uuid not null references public.profiles(id) on delete restrict,
  reviewed_by uuid references public.profiles(id) on delete restrict,
  status text not null check (status in ('submitted', 'returned', 'approved', 'published')),
  result_ids jsonb not null check (jsonb_typeof(result_ids) = 'array' and jsonb_array_length(result_ids) > 0),
  review_note text not null default '',
  submitted_at timestamptz not null default now(),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (school_id, id),
  foreign key (school_id, class_offering_id)
    references public.class_offerings(school_id, id) on delete restrict,
  foreign key (school_id, config_version_id)
    references public.grading_configuration_versions(school_id, id) on delete restrict
);

create index if not exists idx_grade_submission_batches_offering
  on public.grade_submission_batches (school_id, class_offering_id, submitted_at desc);

create table if not exists public.grade_submission_events (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete restrict,
  batch_id uuid not null,
  actor_profile_id uuid not null references public.profiles(id) on delete restrict,
  event_code text not null check (event_code in ('submitted', 'returned', 'approved', 'published')),
  note text not null default '',
  created_at timestamptz not null default now(),
  foreign key (school_id, batch_id)
    references public.grade_submission_batches(school_id, id) on delete restrict
);

create trigger trg_grade_submission_events_immutable
  before update or delete on public.grade_submission_events
  for each row execute function private.prevent_mutation();

alter table public.grade_submission_batches enable row level security;
alter table public.grade_submission_events enable row level security;

-- Only the trusted server-side calculator may create or refresh computed result drafts.
-- Authenticated users may read results through RLS but cannot submit client-forged grade values.
revoke insert, update, delete on public.computed_results from anon, authenticated;

-- Reviewers need scoped learner and class labels to inspect submitted class records.
create policy student_profiles_select_grade_reviewers
  on public.student_profiles for select to authenticated
  using (private.has_permission(school_id, 'results.finalize'));

create policy class_offerings_select_grade_reviewers
  on public.class_offerings for select to authenticated
  using (private.has_permission(school_id, 'results.finalize'));

create policy sections_select_grade_reviewers
  on public.sections for select to authenticated
  using (private.has_permission(school_id, 'results.finalize'));

create policy learning_areas_select_grade_reviewers
  on public.learning_areas for select to authenticated
  using (private.has_permission(school_id, 'results.finalize'));

create policy academic_periods_select_grade_reviewers
  on public.academic_periods for select to authenticated
  using (private.has_permission(school_id, 'results.finalize'));

drop policy if exists report_snapshots_insert_authorized on public.report_snapshots;
create policy report_snapshots_insert_draft_only
  on public.report_snapshots for insert to authenticated
  with check (
    generated_by = auth.uid()
    and is_official = false
    and (
      private.has_permission(school_id, 'results.read_school')
      or (class_offering_id is not null and private.is_assigned_teacher(school_id, class_offering_id))
    )
  );

create policy report_snapshots_select_reviewers
  on public.report_snapshots for select to authenticated
  using (private.has_permission(school_id, 'results.finalize'));

create policy computed_results_select_reviewers
  on public.computed_results for select to authenticated
  using (private.has_permission(school_id, 'results.finalize'));

create policy grade_submission_batches_read_scoped
  on public.grade_submission_batches for select to authenticated
  using (
    private.has_permission(school_id, 'results.read_school')
    or private.has_permission(school_id, 'results.finalize')
    or private.is_assigned_teacher(school_id, class_offering_id)
  );

create policy grade_submission_events_read_scoped
  on public.grade_submission_events for select to authenticated
  using (
    private.has_permission(school_id, 'results.read_school')
    or private.has_permission(school_id, 'results.finalize')
    or exists (
      select 1 from public.grade_submission_batches b
      where b.school_id = grade_submission_events.school_id
        and b.id = grade_submission_events.batch_id
        and private.is_assigned_teacher(b.school_id, b.class_offering_id)
    )
  );

revoke insert, update, delete on public.grade_submission_batches from anon, authenticated;
revoke insert, update, delete on public.grade_submission_events from anon, authenticated;

-- Freeze the submitted evidence and its calculated drafts until review is completed.
create or replace function private.prevent_submitted_grade_evidence_change()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $fn$
declare
  v_school_id uuid;
  v_old_offering_id uuid;
  v_new_offering_id uuid;
  v_old_item_id uuid;
  v_new_item_id uuid;
begin
  if tg_table_name = 'assessment_items' then
    if tg_op <> 'INSERT' then
      v_school_id := old.school_id;
      v_old_offering_id := old.class_offering_id;
    end if;
    if tg_op <> 'DELETE' then
      v_school_id := new.school_id;
      v_new_offering_id := new.class_offering_id;
    end if;
  else
    if tg_op <> 'INSERT' then
      v_school_id := old.school_id;
      v_old_item_id := old.assessment_item_id;
    end if;
    if tg_op <> 'DELETE' then
      v_school_id := new.school_id;
      v_new_item_id := new.assessment_item_id;
    end if;
    if v_old_item_id is not null then
      select ai.class_offering_id into v_old_offering_id
      from public.assessment_items ai
      where ai.school_id = v_school_id and ai.id = v_old_item_id;
    end if;
    if v_new_item_id is not null then
      select ai.class_offering_id into v_new_offering_id
      from public.assessment_items ai
      where ai.school_id = v_school_id and ai.id = v_new_item_id;
    end if;
  end if;

  if v_old_offering_id is not null then
    perform 1 from public.class_offerings
    where school_id = v_school_id and id = v_old_offering_id
    for update;
  end if;
  if v_new_offering_id is not null and v_new_offering_id is distinct from v_old_offering_id then
    perform 1 from public.class_offerings
    where school_id = v_school_id and id = v_new_offering_id
    for update;
  end if;

  if exists (
    select 1 from public.grade_submission_batches b
    where b.school_id = v_school_id
      and b.status = 'submitted'
      and b.class_offering_id in (v_old_offering_id, v_new_offering_id)
  ) then
    raise exception 'Assessment evidence is locked while the class record is under administrator review.'
      using errcode = '55000';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$fn$;

drop trigger if exists trg_lock_submitted_assessment_items on public.assessment_items;
create trigger trg_lock_submitted_assessment_items
  before insert or update or delete on public.assessment_items
  for each row execute function private.prevent_submitted_grade_evidence_change();

drop trigger if exists trg_lock_submitted_assessment_scores on public.assessment_scores;
create trigger trg_lock_submitted_assessment_scores
  before insert or update or delete on public.assessment_scores
  for each row execute function private.prevent_submitted_grade_evidence_change();

create or replace function private.prevent_submitted_enrollment_change()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $fn$
declare
  v_school_id uuid;
  v_old_offering_id uuid;
  v_new_offering_id uuid;
begin
  if tg_op <> 'INSERT' then
    v_school_id := old.school_id;
    v_old_offering_id := old.class_offering_id;
  end if;
  if tg_op <> 'DELETE' then
    v_school_id := new.school_id;
    v_new_offering_id := new.class_offering_id;
  end if;

  if v_old_offering_id is not null then
    perform 1 from public.class_offerings
    where school_id = v_school_id and id = v_old_offering_id
    for update;
  end if;
  if v_new_offering_id is not null and v_new_offering_id is distinct from v_old_offering_id then
    perform 1 from public.class_offerings
    where school_id = v_school_id and id = v_new_offering_id
    for update;
  end if;

  if exists (
    select 1 from public.grade_submission_batches b
    where b.school_id = v_school_id
      and b.status = 'submitted'
      and b.class_offering_id in (v_old_offering_id, v_new_offering_id)
  ) then
    raise exception 'The learner roster is locked while the class record is under administrator review.'
      using errcode = '55000';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$fn$;

drop trigger if exists trg_lock_submitted_subject_enrollments on public.student_subject_enrollments;
create trigger trg_lock_submitted_subject_enrollments
  before insert or update or delete on public.student_subject_enrollments
  for each row execute function private.prevent_submitted_enrollment_change();

create or replace function private.prevent_submitted_configuration_assignment_change()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $fn$
declare
  v_school_id uuid;
  v_old_offering_id uuid;
  v_new_offering_id uuid;
begin
  if tg_op <> 'INSERT' then
    v_school_id := old.school_id;
    v_old_offering_id := old.class_offering_id;
  end if;
  if tg_op <> 'DELETE' then
    v_school_id := new.school_id;
    v_new_offering_id := new.class_offering_id;
  end if;

  if v_old_offering_id is not null then
    perform 1 from public.class_offerings
    where school_id = v_school_id and id = v_old_offering_id
    for update;
  end if;
  if v_new_offering_id is not null and v_new_offering_id is distinct from v_old_offering_id then
    perform 1 from public.class_offerings
    where school_id = v_school_id and id = v_new_offering_id
    for update;
  end if;

  if exists (
    select 1 from public.grade_submission_batches b
    where b.school_id = v_school_id
      and b.status = 'submitted'
      and b.class_offering_id in (v_old_offering_id, v_new_offering_id)
  ) then
    raise exception 'The grading configuration assignment is locked while the class record is under administrator review.'
      using errcode = '55000';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$fn$;

drop trigger if exists trg_lock_submitted_configuration_assignments on public.configuration_assignments;
create trigger trg_lock_submitted_configuration_assignments
  before insert or update or delete on public.configuration_assignments
  for each row execute function private.prevent_submitted_configuration_assignment_change();

create or replace function private.prevent_submitted_result_change()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $fn$
declare
  v_school_id uuid;
  v_old_offering_id uuid;
  v_new_offering_id uuid;
begin
  if tg_op <> 'INSERT' then
    v_school_id := old.school_id;
    v_old_offering_id := old.class_offering_id;
  end if;
  if tg_op <> 'DELETE' then
    v_school_id := new.school_id;
    v_new_offering_id := new.class_offering_id;
  end if;

  if v_old_offering_id is not null then
    perform 1 from public.class_offerings
    where school_id = v_school_id and id = v_old_offering_id
    for update;
  end if;
  if v_new_offering_id is not null and v_new_offering_id is distinct from v_old_offering_id then
    perform 1 from public.class_offerings
    where school_id = v_school_id and id = v_new_offering_id
    for update;
  end if;

  if tg_op = 'INSERT' then
    if exists (
      select 1 from public.grade_submission_batches b
      where b.school_id = v_school_id
        and b.class_offering_id = v_new_offering_id
        and b.status = 'submitted'
    ) then
      raise exception 'Computed results are locked while the class record is awaiting review.'
        using errcode = '55000';
    end if;
    return new;
  end if;

  if exists (
    select 1 from public.grade_submission_batches b
    where b.school_id = v_school_id
      and b.class_offering_id = v_old_offering_id
      and b.status = 'submitted'
      and b.result_ids @> jsonb_build_array(old.id::text)
  ) then
    if not private.has_permission(v_school_id, 'results.finalize')
       or exists (
         select 1 from public.grade_submission_batches b
         where b.school_id = v_school_id
           and b.class_offering_id = v_old_offering_id
           and b.status = 'submitted'
           and b.result_ids @> jsonb_build_array(old.id::text)
           and b.submitted_by = auth.uid()
       ) then
      raise exception 'Calculated results are locked while awaiting independent review.'
        using errcode = '55000';
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$fn$;

drop trigger if exists trg_lock_submitted_computed_results on public.computed_results;
create trigger trg_lock_submitted_computed_results
  before insert or update or delete on public.computed_results
  for each row execute function private.prevent_submitted_result_change();

create or replace function public.assert_teacher_offering_submission(
  p_school_id uuid,
  p_class_offering_id uuid
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
begin
  if auth.uid() is null
     or not private.has_permission(p_school_id, 'assessments.manage_assigned')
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
end;
$fn$;

revoke all on function public.assert_teacher_offering_submission(uuid, uuid) from public, anon;
grant execute on function public.assert_teacher_offering_submission(uuid, uuid) to authenticated;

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
  set snapshot_checksum = encode(public.digest(cr.input_snapshot_json::text, 'sha256'), 'hex')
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

revoke all on function public.publish_grade_submission(uuid) from public, anon;
grant execute on function public.publish_grade_submission(uuid) to authenticated;

revoke all on function public.submit_grade_batch(uuid, uuid, jsonb) from public, anon;
revoke all on function public.review_grade_submission(uuid, text, text) from public, anon;
grant execute on function public.submit_grade_batch(uuid, uuid, jsonb) to authenticated;
grant execute on function public.review_grade_submission(uuid, text, text) to authenticated;

commit;
