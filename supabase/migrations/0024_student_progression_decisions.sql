-- EduCore Migration 0024: Student progression decisions
-- Stores year-end promotion/retention decisions and atomically carries learners
-- into a target-year section without overwriting prior-year enrollment history.

begin;

-- The enrollment table has a single-column primary key, but progression records
-- deliberately use a composite (school_id, id) FK to enforce tenant consistency.
-- Add the matching non-partial unique key before declaring that composite FK.
do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.student_section_enrollments'::regclass
      and conname = 'student_section_enrollments_school_id_id_unique'
  ) then
    alter table public.student_section_enrollments
      add constraint student_section_enrollments_school_id_id_unique unique (school_id, id);
  end if;
end;
$$;

create table if not exists public.student_progression_decisions (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete restrict,
  student_id uuid not null,
  source_school_year_id uuid not null,
  target_school_year_id uuid not null,
  source_section_enrollment_id uuid not null,
  target_section_id uuid null,
  decision text not null check (decision in ('promoted', 'retained', 'graduated', 'transferred_out')),
  decision_reason text not null default '',
  decided_by uuid not null references public.profiles(id) on delete restrict,
  decided_at timestamptz not null default timezone('utc', now()),
  constraint progression_decisions_school_id_id_unique unique (school_id, id),
  constraint progression_decisions_one_per_student_year unique (school_id, student_id, source_school_year_id),
  constraint progression_decisions_student_fk foreign key (school_id, student_id)
    references public.student_profiles(school_id, id) on delete restrict,
  constraint progression_decisions_source_year_fk foreign key (school_id, source_school_year_id)
    references public.school_years(school_id, id) on delete restrict,
  constraint progression_decisions_target_year_fk foreign key (school_id, target_school_year_id)
    references public.school_years(school_id, id) on delete restrict,
  constraint progression_decisions_source_enrollment_fk foreign key (school_id, source_section_enrollment_id)
    references public.student_section_enrollments(school_id, id) on delete restrict,
  constraint progression_decisions_target_section_fk foreign key (school_id, target_section_id)
    references public.sections(school_id, id) on delete restrict,
  constraint progression_decisions_years_differ check (source_school_year_id <> target_school_year_id),
  constraint progression_decisions_target_required check (
    (decision in ('promoted', 'retained') and target_section_id is not null)
    or (decision in ('graduated', 'transferred_out') and target_section_id is null)
  )
);

create index if not exists idx_progression_decisions_school_year
  on public.student_progression_decisions (school_id, source_school_year_id, decision);

alter table public.student_progression_decisions enable row level security;

create policy progression_decisions_select_academic_staff
  on public.student_progression_decisions for select to authenticated
  using (
    private.has_permission(school_id, 'academics.read')
    or private.has_permission(school_id, 'academics.manage')
  );

revoke insert, update, delete on public.student_progression_decisions from anon, authenticated;
grant select on public.student_progression_decisions to authenticated;

create or replace function public.record_student_progression(
  p_school_id uuid,
  p_student_id uuid,
  p_source_enrollment_id uuid,
  p_target_school_year_id uuid,
  p_decision text,
  p_target_section_id uuid default null,
  p_reason text default ''
)
returns uuid
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_source public.student_section_enrollments%rowtype;
  v_source_year public.school_years%rowtype;
  v_target_year public.school_years%rowtype;
  v_target_section public.sections%rowtype;
  v_source_grade public.grade_levels%rowtype;
  v_target_grade public.grade_levels%rowtype;
  v_active_count integer;
  v_decision_id uuid;
begin
  if auth.uid() is null or not private.has_permission(p_school_id, 'academics.manage') then
    raise exception 'You do not have permission to record student progression.'
      using errcode = '42501';
  end if;

  if p_decision not in ('promoted', 'retained', 'graduated', 'transferred_out') then
    raise exception 'Invalid progression decision.' using errcode = '22023';
  end if;
  if p_decision = 'retained' and char_length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'A reason is required for a retention decision.' using errcode = '23514';
  end if;

  select * into v_source
  from public.student_section_enrollments
  where school_id = p_school_id
    and id = p_source_enrollment_id
    and student_id = p_student_id
  for update;

  if not found then
    raise exception 'Source-year enrollment was not found.' using errcode = 'P0002';
  end if;

  select * into v_source_year from public.school_years
  where school_id = p_school_id and id = v_source.school_year_id;

  select * into v_target_year from public.school_years
  where school_id = p_school_id and id = p_target_school_year_id;

  if not found then
    raise exception 'Target school year was not found.' using errcode = 'P0002';
  end if;
  if v_target_year.start_date <= v_source_year.start_date then
    raise exception 'Target school year must be later than the source school year.'
      using errcode = '23514';
  end if;

  if v_source.enrollment_status not in ('active', 'completed') then
    raise exception 'Only active or completed source enrollments can be processed.'
      using errcode = '23514';
  end if;

  if p_decision in ('promoted', 'retained') then
    if p_target_section_id is null then
      raise exception 'A target section is required for promotion or retention.'
        using errcode = '23502';
    end if;
    select * into v_target_section from public.sections
    where school_id = p_school_id
      and id = p_target_section_id
      and school_year_id = p_target_school_year_id
      and status = 'active'
    for update;
    if not found then
      raise exception 'Target section must be active and belong to the target school year.'
        using errcode = '23514';
    end if;
    select gl.* into v_source_grade
    from public.sections s join public.grade_levels gl
      on gl.school_id = s.school_id and gl.id = s.grade_level_id
    where s.school_id = p_school_id and s.id = v_source.section_id;
    select gl.* into v_target_grade
    from public.grade_levels gl
    where gl.school_id = p_school_id and gl.id = v_target_section.grade_level_id;
    if v_source_grade.id is null or v_target_grade.id is null then
      raise exception 'Source and target sections must reference valid grade levels.' using errcode = '23514';
    end if;
    if p_decision = 'retained' and v_target_grade.sort_order <> v_source_grade.sort_order then
      raise exception 'Retention requires a target section at the same grade level.' using errcode = '23514';
    end if;
    if p_decision = 'promoted' and v_target_grade.sort_order <= v_source_grade.sort_order then
      raise exception 'Promotion requires a target section at a higher grade level.' using errcode = '23514';
    end if;
    select count(*) into v_active_count
    from public.student_section_enrollments
    where school_id = p_school_id and section_id = p_target_section_id and enrollment_status = 'active';
    if v_target_section.capacity is not null and v_active_count >= v_target_section.capacity then
      raise exception 'Target section has reached its capacity.' using errcode = '23514';
    end if;
    if exists (
      select 1 from public.student_section_enrollments
      where school_id = p_school_id and student_id = p_student_id
        and school_year_id = p_target_school_year_id
        and enrollment_status = 'active'
    ) then
      raise exception 'Student already has an active enrollment in the target school year.'
        using errcode = '23505';
    end if;
  elsif p_target_section_id is not null then
    raise exception 'Graduation and transfer-out decisions cannot have a target section.'
      using errcode = '23514';
  end if;

  insert into public.student_progression_decisions (
    school_id, student_id, source_school_year_id, target_school_year_id,
    source_section_enrollment_id, target_section_id, decision, decision_reason, decided_by
  ) values (
    p_school_id, p_student_id, v_source.school_year_id, p_target_school_year_id,
    p_source_enrollment_id, p_target_section_id, p_decision, coalesce(trim(p_reason), ''), auth.uid()
  ) returning id into v_decision_id;

  update public.student_section_enrollments
  set enrollment_status = case when p_decision = 'transferred_out' then 'transferred_out' else 'completed' end,
      effective_to = coalesce(effective_to, greatest(current_date, effective_from))
  where school_id = p_school_id and id = p_source_enrollment_id;

  if p_decision in ('promoted', 'retained') then
    insert into public.student_section_enrollments (
      school_id, student_id, school_year_id, section_id, enrollment_status, effective_from
    ) values (
      p_school_id, p_student_id, p_target_school_year_id, p_target_section_id, 'active', v_target_year.start_date
    );
  elsif p_decision = 'graduated' then
    update public.student_profiles set status = 'graduated'
    where school_id = p_school_id and id = p_student_id;
  elsif p_decision = 'transferred_out' then
    update public.student_profiles set status = 'transferred_out'
    where school_id = p_school_id and id = p_student_id;
  end if;

  return v_decision_id;
end;
$$;

revoke all on function public.record_student_progression(uuid, uuid, uuid, uuid, text, uuid, text) from public, anon;
grant execute on function public.record_student_progression(uuid, uuid, uuid, uuid, uuid, uuid, text) to authenticated;

commit;
