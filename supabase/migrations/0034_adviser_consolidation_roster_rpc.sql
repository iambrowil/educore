-- EduCore Migration 0034: complete adviser consolidation roster RPC
-- Returns the enrolled section roster crossed with its subject offerings, including
-- missing grades. It never computes or edits grades. Access is checked inside the
-- SECURITY DEFINER function because it reads multiple RLS-protected tables.

begin;

create or replace function public.get_adviser_ecr_consolidation(
  p_school_id uuid,
  p_section_id uuid,
  p_academic_period_id uuid
)
returns table (
  student_id uuid,
  student_number text,
  first_name text,
  middle_name text,
  last_name text,
  suffix text,
  class_offering_id uuid,
  subject_title text,
  subject_enrollment_status text,
  grade_record_id uuid,
  quarterly_grades jsonb,
  final_grade jsonb,
  remark text,
  record_status text,
  grade_status text,
  verified_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_school_year_id uuid;
  v_offering_school_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication is required.' using errcode = '42501';
  end if;

  if not (
    private.has_permission(p_school_id, 'results.read_school')
    or private.has_permission(p_school_id, 'results.finalize')
    or (
      private.has_permission(p_school_id, 'results.read_advisory')
      and private.is_section_adviser(p_school_id, p_section_id)
    )
  ) then
    raise exception 'You are not authorized to view this section consolidation.' using errcode = '42501';
  end if;

  select s.school_year_id
    into v_school_year_id
  from public.sections s
  where s.school_id = p_school_id
    and s.id = p_section_id;

  if not found then
    raise exception 'Section was not found in the selected school.' using errcode = 'P0002';
  end if;

  select co.school_id
    into v_offering_school_id
  from public.class_offerings co
  where co.school_id = p_school_id
    and co.section_id = p_section_id
    and co.academic_period_id = p_academic_period_id
  limit 1;

  if not found or v_offering_school_id is distinct from p_school_id then
    raise exception 'No subject offerings were found for this section and grading period.' using errcode = 'P0002';
  end if;

  return query
  with roster as (
    select distinct on (sse.student_id)
      sse.student_id,
      sp.student_number,
      sp.first_name,
      sp.middle_name,
      sp.last_name,
      sp.suffix
    from public.student_section_enrollments sse
    join public.student_profiles sp
      on sp.school_id = sse.school_id
     and sp.id = sse.student_id
    where sse.school_id = p_school_id
      and sse.section_id = p_section_id
      and sse.school_year_id = v_school_year_id
      and sse.enrollment_status in ('active', 'completed')
    order by sse.student_id,
      case when sse.enrollment_status = 'active' then 0 else 1 end,
      sse.effective_from desc
  ),
  offerings as (
    select co.id as class_offering_id, la.title as subject_title
    from public.class_offerings co
    join public.learning_areas la
      on la.school_id = co.school_id
     and la.id = co.learning_area_id
    where co.school_id = p_school_id
      and co.section_id = p_section_id
      and co.academic_period_id = p_academic_period_id
      and co.status in ('active', 'locked')
  )
  select
    r.student_id,
    r.student_number,
    r.first_name,
    r.middle_name,
    r.last_name,
    r.suffix,
    o.class_offering_id,
    o.subject_title,
    coalesce(se.enrollment_status, 'not_enrolled') as subject_enrollment_status,
    gr.id as grade_record_id,
    gr.quarterly_grades,
    gr.final_grade,
    gr.remark,
    gr.record_status,
    case
      when se.enrollment_status is null then 'not_enrolled'
      when gr.id is null then 'missing'
      when gr.final_grade is null then 'missing_grade'
      when gr.record_status in ('verified', 'corrected') then 'received'
      else 'missing'
    end as grade_status,
    gr.verified_at
  from roster r
  cross join offerings o
  left join lateral (
    select sse.enrollment_status
    from public.student_subject_enrollments sse
    where sse.school_id = p_school_id
      and sse.student_id = r.student_id
      and sse.class_offering_id = o.class_offering_id
      and sse.enrollment_status in ('enrolled', 'completed')
    order by case when sse.enrollment_status = 'enrolled' then 0 else 1 end,
      sse.effective_from desc
    limit 1
  ) se on true
  left join lateral (
    select g.id, g.quarterly_grades, g.final_grade, g.remark, g.record_status, g.verified_at
    from public.ecr_subject_grade_records g
    where g.school_id = p_school_id
      and g.class_offering_id = o.class_offering_id
      and g.student_id = r.student_id
      and g.record_status in ('verified', 'corrected')
    order by g.verified_at desc, g.created_at desc
    limit 1
  ) gr on true
  order by r.last_name, r.first_name, o.subject_title;
end;
$fn$;

revoke all on function public.get_adviser_ecr_consolidation(uuid, uuid, uuid) from public, anon;
grant execute on function public.get_adviser_ecr_consolidation(uuid, uuid, uuid) to authenticated;

commit;
