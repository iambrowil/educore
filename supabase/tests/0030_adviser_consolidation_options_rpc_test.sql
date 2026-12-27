-- Migration 0035 structural regression checks.
-- Run only after migrations 0001-0035 in a disposable non-production database.

begin;

do $$
declare
  v_definition text;
begin
  if to_regprocedure('public.get_adviser_ecr_consolidation_options(uuid)') is null then
    raise exception 'The adviser consolidation options RPC is required.';
  end if;

  v_definition := pg_get_functiondef(
    to_regprocedure('public.get_adviser_ecr_consolidation_options(uuid)')
  );

  if v_definition not ilike '%private.is_section_adviser%'
     or v_definition not ilike '%results.read_advisory%'
     or v_definition not ilike '%class_offerings%' then
    raise exception 'Consolidation options must be scoped to adviser sections and existing offerings.';
  end if;

  if has_function_privilege('anon', 'public.get_adviser_ecr_consolidation_options(uuid)', 'EXECUTE') then
    raise exception 'Anonymous clients must not execute the adviser options RPC.';
  end if;
end;
$$;

rollback;
