-- EduCore Migration 0038: audited ECR extraction review and promotion
-- Extracted rows remain non-canonical until an assigned subject editor or authorized
-- administrator reviews every row and explicitly verifies the submission.

begin;

alter table public.ecr_extracted_rows
  drop constraint if exists ecr_extracted_rows_match_status_check;
alter table public.ecr_extracted_rows
  add constraint ecr_extracted_rows_match_status_check
  check (match_status in ('matched', 'possible_match', 'unmatched', 'duplicate', 'manually_matched', 'excluded'));

create table if not exists public.ecr_extraction_row_revisions (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete restrict,
  extracted_row_id uuid not null,
  previous_values jsonb not null check (jsonb_typeof(previous_values) = 'object'),
  new_values jsonb not null check (jsonb_typeof(new_values) = 'object'),
  reason text not null check (char_length(btrim(reason)) between 5 and 1000),
  actor_profile_id uuid not null references public.profiles(id) on delete restrict,
  actor_role text not null check (actor_role in ('subject_teacher', 'administrator')),
  created_at timestamptz not null default now(),
  foreign key (school_id, extracted_row_id)
    references public.ecr_extracted_rows(school_id, id) on delete restrict
);

create index if not exists idx_ecr_extraction_revisions_row
  on public.ecr_extraction_row_revisions (school_id, extracted_row_id, created_at desc);

alter table public.ecr_extraction_row_revisions enable row level security;

create policy ecr_extraction_revisions_select_scoped
  on public.ecr_extraction_row_revisions for select to authenticated
  using (
    private.has_permission(school_id, 'results.read_school')
    or private.has_permission(school_id, 'results.finalize')
    or exists (
      select 1
      from public.ecr_extracted_rows er
      join public.ecr_submissions es
        on es.school_id = er.school_id and es.id = er.submission_id
      where er.school_id = ecr_extraction_row_revisions.school_id
        and er.id = ecr_extraction_row_revisions.extracted_row_id
        and private.is_assigned_teacher(es.school_id, es.class_offering_id)
    )
  );

revoke insert, update, delete on public.ecr_extraction_row_revisions from anon, authenticated;

create trigger trg_ecr_extraction_revisions_immutable
  before update or delete on public.ecr_extraction_row_revisions
  for each row execute function private.prevent_mutation();

create or replace function public.review_ecr_extracted_row(
  p_extracted_row_id uuid,
  p_student_name text,
  p_student_number text,
  p_lrn text,
  p_matched_student_id uuid,
  p_quarterly_grades jsonb,
  p_final_grade jsonb,
  p_remark text,
  p_reason text,
  p_exclude boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_actor uuid := auth.uid();
  v_row public.ecr_extracted_rows%rowtype;
  v_submission public.ecr_submissions%rowtype;
  v_offering public.class_offerings%rowtype;
  v_section_year uuid;
  v_actor_role text;
  v_revision_id uuid;
  v_next_status text;
  v_previous jsonb;
  v_next jsonb;
  v_matched_count integer;
  v_possible_count integer;
  v_unmatched_count integer;
  v_duplicate_count integer;
  v_excluded_count integer;
  v_missing_grade_count integer;
  v_missing_final_grade_count integer;
  v_missing_count integer;
  v_missing_students jsonb;
begin
  if v_actor is null then
    raise exception 'Authentication is required.' using errcode = '42501';
  end if;
  if char_length(btrim(coalesce(p_student_name, ''))) < 1 then
    raise exception 'A learner name is required.' using errcode = '22023';
  end if;
  if jsonb_typeof(coalesce(p_quarterly_grades, '{}'::jsonb)) <> 'object' then
    raise exception 'Quarterly grades must be a JSON object.' using errcode = '22023';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) not between 5 and 1000 then
    raise exception 'Provide a review reason between 5 and 1000 characters.' using errcode = '22023';
  end if;

  select * into v_row
  from public.ecr_extracted_rows
  where id = p_extracted_row_id
  for update;
  if not found then
    raise exception 'Extracted row was not found.' using errcode = 'P0002';
  end if;

  select * into v_submission
  from public.ecr_submissions
  where school_id = v_row.school_id and id = v_row.submission_id
  for share;
  if not found then
    raise exception 'ECR submission was not found.' using errcode = 'P0002';
  end if;

  select * into v_offering
  from public.class_offerings
  where school_id = v_submission.school_id and id = v_submission.class_offering_id;
  if not found then
    raise exception 'Subject offering was not found.' using errcode = 'P0002';
  end if;

  if private.has_permission(v_submission.school_id, 'results.revise') then
    v_actor_role := 'administrator';
  elsif private.is_ecr_subject_editor(v_submission.school_id, v_submission.class_offering_id) then
    v_actor_role := 'subject_teacher';
  else
    raise exception 'Only the assigned subject teacher or an authorized administrator may review this ECR row.' using errcode = '42501';
  end if;

  if v_submission.extraction_status <> 'extracted'
     or v_submission.review_status not in ('needs_review', 'processing') then
    raise exception 'This ECR submission is not available for extraction review.' using errcode = '23514';
  end if;

  if p_exclude and p_matched_student_id is not null then
    raise exception 'An excluded extraction row cannot be linked to a learner.' using errcode = '22023';
  end if;

  if p_exclude then
    v_next_status := 'excluded';
  elsif p_matched_student_id is not null then
    select s.school_year_id into v_section_year
    from public.sections s
    where s.school_id = v_offering.school_id
      and s.id = v_offering.section_id;

    if not found or not exists (
      select 1
      from public.student_section_enrollments sse
      where sse.school_id = v_submission.school_id
        and sse.section_id = v_offering.section_id
        and sse.school_year_id = v_section_year
        and sse.student_id = p_matched_student_id
        and sse.enrollment_status = 'active'
    ) then
      raise exception 'The selected learner is not on the active enrolled section roster.' using errcode = '23514';
    end if;
    v_next_status := case
      when v_row.match_status = 'matched' and v_row.matched_student_id = p_matched_student_id
        then 'matched'
      else 'manually_matched'
    end;
  else
    v_next_status := 'unmatched';
  end if;

  v_previous := jsonb_build_object(
    'extracted_student_name', v_row.extracted_student_name,
    'extracted_student_number', v_row.extracted_student_number,
    'extracted_lrn', v_row.extracted_lrn,
    'matched_student_id', v_row.matched_student_id,
    'match_status', v_row.match_status,
    'match_candidates', v_row.match_candidates,
    'quarterly_grades', v_row.quarterly_grades,
    'final_grade', v_row.final_grade,
    'remark', v_row.remark
  );
  v_next := jsonb_build_object(
    'extracted_student_name', btrim(p_student_name),
    'extracted_student_number', nullif(btrim(coalesce(p_student_number, '')), ''),
    'extracted_lrn', nullif(btrim(coalesce(p_lrn, '')), ''),
    'matched_student_id', p_matched_student_id,
    'match_status', v_next_status,
    'match_candidates', case when p_matched_student_id is not null or p_exclude then '[]'::jsonb else v_row.match_candidates end,
    'quarterly_grades', coalesce(p_quarterly_grades, '{}'::jsonb),
    'final_grade', p_final_grade,
    'remark', p_remark
  );

  update public.ecr_extracted_rows
  set extracted_student_name = btrim(p_student_name),
      extracted_student_number = nullif(btrim(coalesce(p_student_number, '')), ''),
      extracted_lrn = nullif(btrim(coalesce(p_lrn, '')), ''),
      matched_student_id = p_matched_student_id,
      match_status = v_next_status,
      match_candidates = case when p_matched_student_id is not null or p_exclude then '[]'::jsonb else match_candidates end,
      quarterly_grades = coalesce(p_quarterly_grades, '{}'::jsonb),
      final_grade = p_final_grade,
      remark = p_remark,
      reviewed_by = v_actor,
      reviewed_at = now()
  where id = v_row.id;

  insert into public.ecr_extraction_row_revisions (
    school_id, extracted_row_id, previous_values, new_values, reason, actor_profile_id, actor_role
  ) values (
    v_row.school_id, v_row.id, v_previous, v_next, btrim(p_reason), v_actor, v_actor_role
  ) returning id into v_revision_id;


  select
    count(*) filter (where er.match_status in ('matched', 'manually_matched')),
    count(*) filter (where er.match_status = 'possible_match'),
    count(*) filter (where er.match_status = 'unmatched'),
    count(*) filter (where er.match_status = 'duplicate'),
    count(*) filter (where er.match_status = 'excluded')
  into v_matched_count, v_possible_count, v_unmatched_count, v_duplicate_count, v_excluded_count
  from public.ecr_extracted_rows er
  where er.school_id = v_submission.school_id
    and er.submission_id = v_submission.id;

  select
    count(*) filter (where er.final_grade is null),
    count(*) filter (where er.final_grade is null and er.quarterly_grades = '{}'::jsonb)
  into v_missing_final_grade_count, v_missing_grade_count
  from public.ecr_extracted_rows er
  where er.school_id = v_submission.school_id
    and er.submission_id = v_submission.id
    and er.match_status in ('matched', 'manually_matched');

  select s.school_year_id into v_section_year
  from public.sections s
  where s.school_id = v_offering.school_id
    and s.id = v_offering.section_id;

  select
    count(*),
    coalesce(jsonb_agg(jsonb_build_object(
      'student_id', sp.id,
      'student_number', sp.student_number,
      'display_name', concat_ws(' ', sp.first_name, sp.middle_name, sp.last_name, sp.suffix)
    )), '[]'::jsonb)
  into v_missing_count, v_missing_students
  from public.student_section_enrollments sse
  join public.student_profiles sp
    on sp.school_id = sse.school_id and sp.id = sse.student_id
  where sse.school_id = v_submission.school_id
    and sse.section_id = v_offering.section_id
    and sse.school_year_id = v_section_year
    and sse.enrollment_status = 'active'
    and sp.status = 'active'
    and not exists (
      select 1 from public.ecr_extracted_rows er
      where er.school_id = v_submission.school_id
        and er.submission_id = v_submission.id
        and er.matched_student_id = sse.student_id
        and er.match_status in ('matched', 'manually_matched')
    );

  update public.ecr_submissions
  set extraction_summary = extraction_summary || jsonb_build_object(
    'matched_count', v_matched_count,
    'possible_match_count', v_possible_count,
    'unmatched_count', v_unmatched_count,
    'duplicate_count', v_duplicate_count,
    'excluded_count', v_excluded_count,
    'missing_final_grade_count', v_missing_final_grade_count,
    'missing_grade_count', v_missing_grade_count,
    'missing_roster_count', v_missing_count,
    'missing_roster_students', v_missing_students
  )
  where school_id = v_submission.school_id and id = v_submission.id;

  return v_revision_id;
end;
$fn$;

revoke all on function public.review_ecr_extracted_row(uuid, text, text, text, uuid, jsonb, jsonb, text, text, boolean) from public, anon;
grant execute on function public.review_ecr_extracted_row(uuid, text, text, text, uuid, jsonb, jsonb, text, text, boolean) to authenticated;


create or replace function public.get_ecr_review_roster(
  p_submission_id uuid
)
returns table (
  student_id uuid,
  student_number text,
  first_name text,
  middle_name text,
  last_name text,
  suffix text
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_submission public.ecr_submissions%rowtype;
  v_offering public.class_offerings%rowtype;
  v_school_year_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication is required.' using errcode = '42501';
  end if;

  select * into v_submission
  from public.ecr_submissions
  where id = p_submission_id;

  if not found then
    raise exception 'ECR submission was not found.' using errcode = 'P0002';
  end if;

  if not (
    private.has_permission(v_submission.school_id, 'results.revise')
    or private.is_ecr_subject_editor(v_submission.school_id, v_submission.class_offering_id)
  ) then
    raise exception 'Only the assigned subject teacher or an authorized administrator may access this roster.' using errcode = '42501';
  end if;

  select * into v_offering
  from public.class_offerings
  where school_id = v_submission.school_id
    and id = v_submission.class_offering_id;

  if not found then
    raise exception 'Subject offering was not found.' using errcode = 'P0002';
  end if;

  select s.school_year_id into v_school_year_id
  from public.sections s
  where s.school_id = v_offering.school_id
    and s.id = v_offering.section_id;

  return query
  select
    sp.id,
    sp.student_number,
    sp.first_name,
    sp.middle_name,
    sp.last_name,
    sp.suffix
  from public.student_section_enrollments sse
  join public.student_profiles sp
    on sp.school_id = sse.school_id and sp.id = sse.student_id
  where sse.school_id = v_submission.school_id
    and sse.section_id = v_offering.section_id
    and sse.school_year_id = v_school_year_id
    and sse.enrollment_status = 'active'
    and sp.status = 'active'
  order by sp.last_name, sp.first_name, sp.student_number;
end;
$fn$;

revoke all on function public.get_ecr_review_roster(uuid) from public, anon;
grant execute on function public.get_ecr_review_roster(uuid) to authenticated;

create or replace function public.verify_ecr_submission(
  p_submission_id uuid,
  p_reason text
)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_actor uuid := auth.uid();
  v_submission public.ecr_submissions%rowtype;
  v_offering public.class_offerings%rowtype;
  v_actor_role text;
  v_row_count integer;
  v_promotable_count integer;
  v_conflict_count integer;
  v_duplicate_match_count integer;
begin
  if v_actor is null then
    raise exception 'Authentication is required.' using errcode = '42501';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) not between 5 and 1000 then
    raise exception 'Provide a verification reason between 5 and 1000 characters.' using errcode = '22023';
  end if;

  select * into v_submission
  from public.ecr_submissions
  where id = p_submission_id
  for update;
  if not found then
    raise exception 'ECR submission was not found.' using errcode = 'P0002';
  end if;

  if private.has_permission(v_submission.school_id, 'results.revise') then
    v_actor_role := 'administrator';
  elsif private.is_ecr_subject_editor(v_submission.school_id, v_submission.class_offering_id) then
    v_actor_role := 'subject_teacher';
  else
    raise exception 'Only the assigned subject teacher or an authorized administrator may verify this ECR.' using errcode = '42501';
  end if;

  if v_submission.extraction_status <> 'extracted'
     or v_submission.review_status <> 'needs_review' then
    raise exception 'Only an extracted ECR awaiting review can be verified.' using errcode = '23514';
  end if;

  if (
    coalesce((v_submission.extraction_summary -> 'metadata_mismatch' ->> 'subject')::boolean, false)
    or coalesce((v_submission.extraction_summary -> 'metadata_mismatch' ->> 'section')::boolean, false)
    or coalesce((v_submission.extraction_summary -> 'metadata_mismatch' ->> 'gradingPeriod')::boolean, false)
  ) and v_actor_role <> 'administrator' then
    raise exception 'A subject, section, or grading-period mismatch requires administrator review.' using errcode = '23514';
  end if;

  select count(*) into v_row_count
  from public.ecr_extracted_rows er
  where er.school_id = v_submission.school_id
    and er.submission_id = v_submission.id;

  if v_row_count = 0 then
    raise exception 'The ECR contains no learner rows to verify.' using errcode = '23514';
  end if;

  if exists (
    select 1
    from public.ecr_extracted_rows er
    where er.school_id = v_submission.school_id
      and er.submission_id = v_submission.id
      and (
        er.match_status not in ('matched', 'manually_matched', 'excluded')
        or er.reviewed_by is null
        or er.reviewed_at is null
        or (
          er.match_status in ('matched', 'manually_matched')
          and er.matched_student_id is null
        )
        or (er.match_status = 'excluded' and er.matched_student_id is not null)
      )
  ) then
    raise exception 'Review every extracted row. Resolve learner matches or explicitly exclude non-learner rows; matched rows need at least one grade value.' using errcode = '23514';
  end if;

  select count(*) into v_promotable_count
  from public.ecr_extracted_rows er
  where er.school_id = v_submission.school_id
    and er.submission_id = v_submission.id
    and er.match_status in ('matched', 'manually_matched');

  if v_promotable_count = 0 then
    raise exception 'There are no matched learner grade rows to verify.' using errcode = '23514';
  end if;

  select count(*) into v_duplicate_match_count
  from (
    select er.matched_student_id
    from public.ecr_extracted_rows er
    where er.school_id = v_submission.school_id
      and er.submission_id = v_submission.id
      and er.match_status in ('matched', 'manually_matched')
    group by er.matched_student_id
    having count(*) > 1
  ) duplicate_matches;

  if v_duplicate_match_count > 0 then
    raise exception 'Two or more extracted rows are matched to the same learner. Resolve the duplicate rows before verification.' using errcode = '23514';
  end if;

  select count(*) into v_conflict_count
  from public.ecr_extracted_rows er
  join public.ecr_subject_grade_records gr
    on gr.school_id = er.school_id
   and gr.class_offering_id = v_submission.class_offering_id
   and gr.student_id = er.matched_student_id
   and gr.record_status in ('verified', 'corrected')
  where er.school_id = v_submission.school_id
    and er.submission_id = v_submission.id
    and er.match_status in ('matched', 'manually_matched');

  if v_conflict_count > 0 then
    raise exception 'One or more learners already have a current verified grade for this subject offering. Resolve the existing submission before replacing it.' using errcode = '23514';
  end if;

  select * into v_offering
  from public.class_offerings
  where school_id = v_submission.school_id
    and id = v_submission.class_offering_id;
  if not found then
    raise exception 'Subject offering was not found.' using errcode = 'P0002';
  end if;

  insert into public.ecr_subject_grade_records (
    school_id, class_offering_id, student_id, submission_id, extracted_row_id,
    quarterly_grades, final_grade, remark, record_status, source_kind, verified_by, verified_at
  )
  select
    er.school_id, v_submission.class_offering_id, er.matched_student_id, v_submission.id, er.id,
    er.quarterly_grades, er.final_grade, er.remark, 'verified', 'pdf_ecr', v_actor, now()
  from public.ecr_extracted_rows er
  where er.school_id = v_submission.school_id
    and er.submission_id = v_submission.id
    and er.match_status in ('matched', 'manually_matched');

  insert into public.ecr_grade_record_revisions (
    school_id, grade_record_id, previous_values, new_values, reason, actor_profile_id, actor_role
  )
  select
    gr.school_id,
    gr.id,
    '{}'::jsonb,
    jsonb_build_object(
      'quarterly_grades', gr.quarterly_grades,
      'final_grade', gr.final_grade,
      'remark', gr.remark,
      'source_kind', 'pdf_ecr',
      'submission_id', v_submission.id
    ),
    btrim(p_reason),
    v_actor,
    v_actor_role
  from public.ecr_subject_grade_records gr
  where gr.school_id = v_submission.school_id
    and gr.submission_id = v_submission.id;

  update public.ecr_submissions
  set review_status = 'verified',
      verified_by = v_actor,
      verified_at = now(),
      last_error = ''
  where school_id = v_submission.school_id
    and id = v_submission.id;

  return v_promotable_count;
end;
$fn$;

revoke all on function public.verify_ecr_submission(uuid, text) from public, anon;
grant execute on function public.verify_ecr_submission(uuid, text) to authenticated;

commit;
