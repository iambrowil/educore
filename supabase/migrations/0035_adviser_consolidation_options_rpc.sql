-- EduCore Migration 0035: adviser consolidation selector options
-- Provides section/period choices independently of submitted grades so advisers can
-- open an empty section and still see the complete enrolled roster.

begin;

create or replace function public.get_adviser_ecr_consolidation_options(
  p_school_id uuid
)
returns table (
  section_id uuid,
  section_name text,
  academic_period_id uuid,
  period_label text
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
begin
  if auth.uid() is null then
    raise exception 'Authentication is required.' using errcode = '42501';
  end if;

  if not (
    private.has_permission(p_school_id, 'results.read_school')
    or private.has_permission(p_school_id, 'results.finalize')
    or private.has_permission(p_school_id, 'results.read_advisory')
  ) then
    raise exception 'You are not authorized to view consolidation options.' using errcode = '42501';
  end if;

  return query
  select distinct
    s.id,
    s.name,
    ap.id,
    ap.label
  from public.class_offerings co
  join public.sections s
    on s.school_id = co.school_id and s.id = co.section_id
  join public.academic_periods ap
    on ap.school_id = co.school_id and ap.id = co.academic_period_id
  where co.school_id = p_school_id
    and co.status in ('active', 'locked')
    and (
      private.has_permission(p_school_id, 'results.read_school')
      or private.has_permission(p_school_id, 'results.finalize')
      or (
        private.has_permission(p_school_id, 'results.read_advisory')
        and private.is_section_adviser(p_school_id, s.id)
      )
    )
  order by s.name, ap.label;
end;
$fn$;

revoke all on function public.get_adviser_ecr_consolidation_options(uuid) from public, anon;
grant execute on function public.get_adviser_ecr_consolidation_options(uuid) to authenticated;

commit;
