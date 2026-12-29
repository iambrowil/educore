-- EduCore migration 0043: redact roster identity-resolution fields for advisers.
-- Roster editors may review names and workflow state, but only administrators
-- may receive assigned student numbers, existing learner IDs, or override notes.

create or replace function public.get_roster_import_rows(p_batch_id uuid)
returns table (
  id uuid,
  line_number integer,
  source_line text,
  first_name text,
  middle_name text,
  last_name text,
  suffix text,
  student_number text,
  warnings text[],
  name_confirmed boolean,
  resolution text,
  existing_student_id uuid,
  match_override_reason text,
  version integer
)
language plpgsql
stable
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_batch public.roster_import_batches%rowtype;
  v_admin boolean;
begin
  select b.* into v_batch
  from public.roster_import_batches b
  where b.id = p_batch_id;

  if not found or auth.uid() is null
     or not private.can_edit_section_roster(v_batch.school_id, v_batch.section_id) then
    raise exception 'Roster draft not available.' using errcode = '42501';
  end if;

  v_admin := private.has_permission(v_batch.school_id, 'academics.manage');

  return query
  select
    r.id,
    r.line_number,
    r.source_line,
    r.first_name,
    r.middle_name,
    r.last_name,
    r.suffix,
    case when v_admin then r.student_number else null end,
    r.warnings,
    r.name_confirmed,
    r.resolution,
    case when v_admin then r.existing_student_id else null end,
    case when v_admin then r.match_override_reason else null end,
    r.version
  from public.roster_import_rows r
  where r.school_id = v_batch.school_id
    and r.batch_id = v_batch.id
  order by r.line_number;
end;
$$;

revoke all on function public.get_roster_import_rows(uuid) from public, anon;
grant execute on function public.get_roster_import_rows(uuid) to authenticated;

-- Do not expose sensitive row columns through PostgREST table selection.
-- All authorized client reads must use the role-aware RPC above.
revoke select on public.roster_import_rows from authenticated;
