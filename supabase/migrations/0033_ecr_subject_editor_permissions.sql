-- EduCore Migration 0033: restrict ECR write authority to real subject editors
-- The generic is_assigned_teacher helper intentionally includes observers for scoped
-- read access. ECR uploads, manual entry, and grade revisions must exclude observers.
-- This migration changes authorization only; it does not mutate existing grade data.

begin;

create or replace function private.is_ecr_subject_editor(
  p_school_id uuid,
  p_offering_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.profiles p
    join public.school_memberships sm
      on sm.profile_id = p.id
     and sm.school_id = p_school_id
    join public.teacher_profiles tp
      on tp.school_id = sm.school_id
     and tp.membership_id = sm.id
    join public.class_offerings co
      on co.school_id = tp.school_id
     and co.id = p_offering_id
    where p.id = auth.uid()
      and p.is_active = true
      and sm.status = 'active'
      and sm.effective_from <= current_date
      and (sm.effective_to is null or sm.effective_to >= current_date)
      and tp.employment_status = 'active'
      and (
        co.primary_teacher_id = tp.id
        or exists (
          select 1
          from public.teacher_assignments ta
          where ta.school_id = p_school_id
            and ta.class_offering_id = p_offering_id
            and ta.teacher_id = tp.id
            and ta.assignment_role in ('primary', 'co_teacher', 'substitute')
            and ta.is_active = true
            and ta.effective_from <= current_date
            and (ta.effective_to is null or ta.effective_to >= current_date)
        )
      )
  );
$$;

revoke all on function private.is_ecr_subject_editor(uuid, uuid) from public, anon;
grant execute on function private.is_ecr_subject_editor(uuid, uuid) to authenticated, service_role;

-- ECR submission rows are created only by the trusted API after it validates the
-- caller JWT and invokes assert_ecr_upload_access(). Do not allow clients to forge
-- storage paths or intake metadata by inserting submission rows directly.
drop policy if exists ecr_submissions_insert_assigned on public.ecr_submissions;
revoke insert on public.ecr_submissions from anon, authenticated;

create or replace function public.revise_ecr_subject_grade_record(
  p_grade_record_id uuid,
  p_quarterly_grades jsonb,
  p_final_grade jsonb,
  p_remark text,
  p_reason text
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_actor uuid := auth.uid();
  v_grade public.ecr_subject_grade_records%rowtype;
  v_actor_role text;
  v_revision_id uuid;
  v_previous jsonb;
  v_next jsonb;
begin
  if v_actor is null then
    raise exception 'Authentication is required.' using errcode = '42501';
  end if;
  if jsonb_typeof(coalesce(p_quarterly_grades, '{}'::jsonb)) <> 'object' then
    raise exception 'Quarterly grades must be a JSON object.' using errcode = '22023';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) not between 5 and 1000 then
    raise exception 'Provide a revision reason between 5 and 1000 characters.' using errcode = '22023';
  end if;

  select * into v_grade
  from public.ecr_subject_grade_records
  where id = p_grade_record_id
  for update;
  if not found then
    raise exception 'Grade record was not found.' using errcode = 'P0002';
  end if;

  if private.has_permission(v_grade.school_id, 'results.revise') then
    v_actor_role := 'administrator';
  elsif private.is_ecr_subject_editor(v_grade.school_id, v_grade.class_offering_id) then
    v_actor_role := 'subject_teacher';
  else
    raise exception 'Only the assigned subject teacher or an authorized administrator may revise this grade.' using errcode = '42501';
  end if;

  v_previous := jsonb_build_object(
    'quarterly_grades', v_grade.quarterly_grades,
    'final_grade', v_grade.final_grade,
    'remark', v_grade.remark,
    'record_status', v_grade.record_status
  );
  v_next := jsonb_build_object(
    'quarterly_grades', coalesce(p_quarterly_grades, '{}'::jsonb),
    'final_grade', p_final_grade,
    'remark', p_remark,
    'record_status', 'corrected'
  );

  update public.ecr_subject_grade_records
  set quarterly_grades = coalesce(p_quarterly_grades, '{}'::jsonb),
      final_grade = p_final_grade,
      remark = p_remark,
      record_status = 'corrected',
      verified_by = v_actor,
      verified_at = now()
  where id = v_grade.id;

  insert into public.ecr_grade_record_revisions (
    school_id, grade_record_id, previous_values, new_values, reason, actor_profile_id, actor_role
  ) values (
    v_grade.school_id, v_grade.id, v_previous, v_next, btrim(p_reason), v_actor, v_actor_role
  ) returning id into v_revision_id;

  update public.ecr_grade_correction_requests
  set request_status = 'resolved',
      resolution_note = btrim(p_reason),
      resolved_by = v_actor,
      resolved_at = now()
  where school_id = v_grade.school_id
    and grade_record_id = v_grade.id
    and request_status in ('open', 'in_review');

  return v_revision_id;
end;
$fn$;

revoke all on function public.revise_ecr_subject_grade_record(uuid, jsonb, jsonb, text, text) from public, anon;
grant execute on function public.revise_ecr_subject_grade_record(uuid, jsonb, jsonb, text, text) to authenticated;

create or replace function public.create_manual_ecr_grade_record(
  p_class_offering_id uuid,
  p_student_id uuid,
  p_quarterly_grades jsonb,
  p_final_grade jsonb,
  p_remark text,
  p_reason text
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_actor uuid := auth.uid();
  v_offering public.class_offerings%rowtype;
  v_record_id uuid;
begin
  if v_actor is null then
    raise exception 'Authentication is required.' using errcode = '42501';
  end if;
  if jsonb_typeof(coalesce(p_quarterly_grades, '{}'::jsonb)) <> 'object' then
    raise exception 'Quarterly grades must be a JSON object.' using errcode = '22023';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) not between 5 and 1000 then
    raise exception 'A reason of 5 to 1000 characters is required for manual grade entry.' using errcode = '22023';
  end if;

  select * into v_offering
  from public.class_offerings
  where id = p_class_offering_id
  for share;
  if not found then
    raise exception 'Class offering was not found.' using errcode = 'P0002';
  end if;

  if not (
    private.has_permission(v_offering.school_id, 'results.revise')
    or private.is_ecr_subject_editor(v_offering.school_id, v_offering.id)
  ) then
    raise exception 'Only the assigned subject teacher or an authorized administrator may enter a subject grade.' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.student_subject_enrollments se
    where se.school_id = v_offering.school_id
      and se.class_offering_id = v_offering.id
      and se.student_id = p_student_id
      and se.enrollment_status = 'enrolled'
  ) then
    raise exception 'The learner is not actively enrolled in this subject offering.' using errcode = '23514';
  end if;

  insert into public.ecr_subject_grade_records (
    school_id, class_offering_id, student_id, submission_id, extracted_row_id,
    quarterly_grades, final_grade, remark, record_status, source_kind, verified_by, verified_at
  ) values (
    v_offering.school_id, v_offering.id, p_student_id, null, null,
    coalesce(p_quarterly_grades, '{}'::jsonb), p_final_grade, p_remark,
    'verified', 'manual_entry', v_actor, now()
  ) returning id into v_record_id;

  insert into public.ecr_grade_record_revisions (
    school_id, grade_record_id, previous_values, new_values, reason, actor_profile_id, actor_role
  ) values (
    v_offering.school_id, v_record_id, '{}'::jsonb,
    jsonb_build_object(
      'quarterly_grades', coalesce(p_quarterly_grades, '{}'::jsonb),
      'final_grade', p_final_grade,
      'remark', p_remark,
      'source_kind', 'manual_entry'
    ),
    btrim(p_reason), v_actor,
    case when private.has_permission(v_offering.school_id, 'results.revise')
      then 'administrator' else 'subject_teacher' end
  );

  return v_record_id;
end;
$fn$;

revoke all on function public.create_manual_ecr_grade_record(uuid, uuid, jsonb, jsonb, text, text) from public, anon;
grant execute on function public.create_manual_ecr_grade_record(uuid, uuid, jsonb, jsonb, text, text) to authenticated;

commit;
