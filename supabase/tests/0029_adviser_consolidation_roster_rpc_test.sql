-- Migration 0034 structural regression checks.
-- Run only after migrations 0001-0034 in a disposable non-production database.

begin;

do $$
declare
  v_definition text;
begin
  if to_regprocedure('public.get_adviser_ecr_consolidation(uuid,uuid,uuid)') is null then
    raise exception 'The adviser consolidation RPC is required.';
  end if;

  v_definition := pg_get_functiondef(
    to_regprocedure('public.get_adviser_ecr_consolidation(uuid,uuid,uuid)')
  );

  if v_definition not ilike '%private.is_section_adviser%'
     or v_definition not ilike '%results.read_advisory%'
     or v_definition not ilike '%results.read_school%' then
    raise exception 'Adviser consolidation RPC must enforce advisory or school-level result access.';
  end if;

  if v_definition not ilike '%student_section_enrollments%'
     or v_definition not ilike '%cross join offerings%'
     or v_definition not ilike '%grade_status%'
     or v_definition not ilike '%missing_grade%'
     or v_definition not ilike '%gr.final_grade is null%' then
    raise exception 'Adviser consolidation must be roster-first and report missing subject grades.';
  end if;

  if has_function_privilege('anon', 'public.get_adviser_ecr_consolidation(uuid,uuid,uuid)', 'EXECUTE') then
    raise exception 'Anonymous clients must not execute the adviser consolidation RPC.';
  end if;
end;
$$;

rollback;
