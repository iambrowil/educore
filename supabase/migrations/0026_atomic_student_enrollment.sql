-- EduCore Migration 0026: atomic student enrollment
-- Creates the student profile, optional protected DepEd LRN, and optional
-- homeroom placement in one database transaction. Any failure rolls back all
-- three writes so the UI cannot leave a partially enrolled learner.

begin;

create or replace function public.create_student_enrollment(
  p_school_id uuid,
  p_student_number text,
  p_first_name text,
  p_middle_name text default null,
  p_last_name text default null,
  p_suffix text default null,
  p_deped_lrn text default null,
  p_section_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_student_id uuid;
  v_section public.sections%rowtype;
  v_active_count integer;
  v_lrn text;
begin
  if auth.uid() is null
     or not private.has_permission(p_school_id, 'academics.manage') then
    raise exception 'You do not have permission to enroll students.'
      using errcode = '42501';
  end if;

  if nullif(trim(coalesce(p_student_number, '')), '') is null
     or nullif(trim(coalesce(p_first_name, '')), '') is null
     or nullif(trim(coalesce(p_last_name, '')), '') is null then
    raise exception 'Student number, first name, and last name are required.'
      using errcode = '23514';
  end if;

  v_lrn := nullif(trim(coalesce(p_deped_lrn, '')), '');
  if v_lrn is not null then
    if not private.has_permission(p_school_id, 'students.manage_lrn') then
      raise exception 'You do not have permission to manage DepEd LRN values.'
        using errcode = '42501';
    end if;
    if v_lrn !~ '^[0-9]{12}$' then
      raise exception 'DepEd LRN must contain exactly 12 digits.'
        using errcode = '23514';
    end if;
  end if;

  -- Serialize capacity checks for this section to prevent concurrent overfill.
  if p_section_id is not null then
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

    select count(*) into v_active_count
    from public.student_section_enrollments
    where school_id = p_school_id
      and section_id = p_section_id
      and enrollment_status = 'active';

    if v_section.capacity is not null and v_active_count >= v_section.capacity then
      raise exception 'Selected section has reached its capacity.'
        using errcode = '23514';
    end if;
  end if;

  insert into public.student_profiles (
    school_id, student_number, first_name, middle_name, last_name, suffix
  ) values (
    p_school_id,
    trim(p_student_number),
    trim(p_first_name),
    nullif(trim(coalesce(p_middle_name, '')), ''),
    trim(p_last_name),
    nullif(trim(coalesce(p_suffix, '')), '')
  ) returning id into v_student_id;

  if v_lrn is not null then
    insert into public.student_identifiers (
      school_id, student_id, deped_lrn, lrn_verification_status, updated_by
    ) values (
      p_school_id, v_student_id, v_lrn, 'unverified', auth.uid()
    );
  end if;

  if p_section_id is not null then
    insert into public.student_section_enrollments (
      school_id, student_id, school_year_id, section_id, enrollment_status
    ) values (
      p_school_id, v_student_id, v_section.school_year_id, v_section.id, 'active'
    );
  end if;

  return v_student_id;
end;
$$;

revoke all on function public.create_student_enrollment(uuid, text, text, text, text, text, text, uuid)
  from public, anon;
grant execute on function public.create_student_enrollment(uuid, text, text, text, text, text, text, uuid)
  to authenticated;

commit;
