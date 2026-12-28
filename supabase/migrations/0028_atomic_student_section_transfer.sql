-- EduCore Migration 0028: atomic section transfers with preserved enrollment history
begin;

create or replace function public.transfer_student_section(
  p_school_id uuid,
  p_student_id uuid,
  p_target_section_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_student public.student_profiles%rowtype;
  v_target public.sections%rowtype;
  v_source public.student_section_enrollments%rowtype;
  v_active_count integer;
  v_new_enrollment_id uuid;
  v_transfer_date date := current_date;
begin
  if auth.uid() is null
     or not private.has_permission(p_school_id, 'academics.manage') then
    raise exception 'You do not have permission to transfer students between sections.'
      using errcode = '42501';
  end if;

  select * into v_student
  from public.student_profiles
  where school_id = p_school_id and id = p_student_id and status = 'active';

  if not found then
    raise exception 'Selected student does not exist or is not active in this school.'
      using errcode = '23514';
  end if;

  -- Lock the destination first so concurrent transfers/placements serialize
  -- capacity checks for this section.
  select * into v_target
  from public.sections
  where school_id = p_school_id
    and id = p_target_section_id
    and status = 'active'
  for update;

  if not found then
    raise exception 'Destination section is unavailable or inactive.'
      using errcode = '23514';
  end if;

  select * into v_source
  from public.student_section_enrollments
  where school_id = p_school_id
    and student_id = p_student_id
    and school_year_id = v_target.school_year_id
    and enrollment_status = 'active'
  for update;

  if not found then
    raise exception 'Student has no active section enrollment in the destination school year. Use the enrollment workflow instead.'
      using errcode = '23505';
  end if;

  if v_source.section_id = v_target.id then
    raise exception 'Student is already assigned to the destination section.'
      using errcode = '23505';
  end if;

  select count(*) into v_active_count
  from public.student_section_enrollments
  where school_id = p_school_id
    and section_id = v_target.id
    and school_year_id = v_target.school_year_id
    and enrollment_status = 'active';

  if v_target.capacity is not null and v_active_count >= v_target.capacity then
    raise exception 'Destination section has reached its capacity.'
      using errcode = '23514';
  end if;

  v_transfer_date := greatest(current_date, v_source.effective_from);

  update public.student_section_enrollments
  set enrollment_status = 'transferred_section',
      effective_to = v_transfer_date,
      updated_at = timezone('utc', now())
  where id = v_source.id
    and school_id = p_school_id
    and enrollment_status = 'active';

  if not found then
    raise exception 'Source enrollment changed during transfer. Refresh and try again.'
      using errcode = '40001';
  end if;

  insert into public.student_section_enrollments (
    school_id, student_id, school_year_id, section_id,
    enrollment_status, effective_from, notes
  ) values (
    p_school_id, p_student_id, v_target.school_year_id, v_target.id,
    'active', v_transfer_date,
    format('Transferred from section enrollment %s.', v_source.id)
  ) returning id into v_new_enrollment_id;

  return v_new_enrollment_id;
end;
$$;

revoke all on function public.transfer_student_section(uuid, uuid, uuid)
  from public, anon;
grant execute on function public.transfer_student_section(uuid, uuid, uuid)
  to authenticated;

commit;
