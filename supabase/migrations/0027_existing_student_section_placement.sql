-- EduCore Migration 0027: safe placement of existing students into sections
-- Existing student records must use the same server-side capacity and tenancy
-- checks as newly encoded students. The RPC makes placement one atomic write.

begin;

create or replace function public.assign_existing_student_to_section(
  p_school_id uuid,
  p_student_id uuid,
  p_section_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_student public.student_profiles%rowtype;
  v_section public.sections%rowtype;
  v_active_count integer;
  v_enrollment_id uuid;
begin
  if auth.uid() is null
     or not private.has_permission(p_school_id, 'academics.manage') then
    raise exception 'You do not have permission to assign students to sections.'
      using errcode = '42501';
  end if;

  select * into v_student
  from public.student_profiles
  where school_id = p_school_id
    and id = p_student_id
    and status = 'active';

  if not found then
    raise exception 'Selected student does not exist or is not active in this school.'
      using errcode = '23514';
  end if;

  -- Lock the target section so concurrent placements cannot exceed capacity.
  select * into v_section
  from public.sections
  where school_id = p_school_id
    and id = p_section_id
    and status = 'active'
  for update;

  if not found then
    raise exception 'Selected section is unavailable or inactive.'
      using errcode = '23514';
  end if;

  if exists (
    select 1
    from public.student_section_enrollments
    where school_id = p_school_id
      and student_id = p_student_id
      and school_year_id = v_section.school_year_id
      and enrollment_status = 'active'
  ) then
    raise exception 'This student already has an active section in this school year. Use the section-transfer workflow.'
      using errcode = '23505';
  end if;

  select count(*) into v_active_count
  from public.student_section_enrollments
  where school_id = p_school_id
    and section_id = p_section_id
    and school_year_id = v_section.school_year_id
    and enrollment_status = 'active';

  if v_section.capacity is not null and v_active_count >= v_section.capacity then
    raise exception 'Selected section has reached its capacity.'
      using errcode = '23514';
  end if;

  insert into public.student_section_enrollments (
    school_id, student_id, school_year_id, section_id, enrollment_status
  ) values (
    p_school_id, p_student_id, v_section.school_year_id, v_section.id, 'active'
  ) returning id into v_enrollment_id;

  return v_enrollment_id;
end;
$$;

revoke all on function public.assign_existing_student_to_section(uuid, uuid, uuid)
  from public, anon;
grant execute on function public.assign_existing_student_to_section(uuid, uuid, uuid)
  to authenticated;

commit;
