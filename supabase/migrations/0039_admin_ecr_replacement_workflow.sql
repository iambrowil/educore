-- EduCore Migration 0039: administrator-controlled replacement of verified ECRs
-- Replacements happen atomically during verification. Previous canonical records and
-- submissions are retained as superseded with immutable audit entries.

begin;

drop function if exists public.verify_ecr_submission(uuid, text);

create or replace function public.verify_ecr_submission(
  p_submission_id uuid,
  p_reason text,
  p_replace_existing boolean default false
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

  if p_replace_existing and v_actor_role <> 'administrator' then
    raise exception 'Only an authorized administrator may replace existing verified subject grades.' using errcode = '42501';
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
    raise exception 'Review every extracted row. Resolve learner matches or explicitly exclude non-learner rows.' using errcode = '23514';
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

  select * into v_offering
  from public.class_offerings
  where school_id = v_submission.school_id
    and id = v_submission.class_offering_id;
  if not found then
    raise exception 'Subject offering was not found.' using errcode = 'P0002';
  end if;

  select count(*) into v_conflict_count
  from public.ecr_subject_grade_records gr
  where gr.school_id = v_submission.school_id
    and gr.class_offering_id = v_submission.class_offering_id
    and gr.record_status in ('verified', 'corrected');

  if v_conflict_count > 0 and not p_replace_existing then
    raise exception 'Current verified grades already exist for this subject offering. An administrator must explicitly select replacement.' using errcode = '23514';
  end if;

  if v_conflict_count > 0 and p_replace_existing then
    insert into public.ecr_grade_record_revisions (
      school_id, grade_record_id, previous_values, new_values, reason, actor_profile_id, actor_role
    )
    select
      gr.school_id,
      gr.id,
      jsonb_build_object(
        'quarterly_grades', gr.quarterly_grades,
        'final_grade', gr.final_grade,
        'remark', gr.remark,
        'record_status', gr.record_status,
        'source_kind', gr.source_kind,
        'submission_id', gr.submission_id
      ),
      jsonb_build_object(
        'quarterly_grades', gr.quarterly_grades,
        'final_grade', gr.final_grade,
        'remark', gr.remark,
        'record_status', 'superseded',
        'source_kind', gr.source_kind,
        'submission_id', gr.submission_id
      ),
      btrim(p_reason),
      v_actor,
      'administrator'
    from public.ecr_subject_grade_records gr
    where gr.school_id = v_submission.school_id
      and gr.class_offering_id = v_submission.class_offering_id
      and gr.record_status in ('verified', 'corrected');

    update public.ecr_subject_grade_records
    set record_status = 'superseded'
    where school_id = v_submission.school_id
      and class_offering_id = v_submission.class_offering_id
      and record_status in ('verified', 'corrected');

    update public.ecr_submissions es
    set review_status = 'superseded'
    where es.school_id = v_submission.school_id
      and es.review_status = 'verified'
      and exists (
        select 1
        from public.ecr_subject_grade_records gr
        where gr.school_id = es.school_id
          and gr.submission_id = es.id
          and gr.class_offering_id = v_submission.class_offering_id
          and gr.record_status = 'superseded'
      );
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

revoke all on function public.verify_ecr_submission(uuid, text, boolean) from public, anon;
grant execute on function public.verify_ecr_submission(uuid, text, boolean) to authenticated;

commit;
