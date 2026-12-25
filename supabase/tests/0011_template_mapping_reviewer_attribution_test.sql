-- EduCore Integrity Test 0011: Template Mapping Reviewer Attribution
-- Run AFTER Migration 0018.

begin;

do $$
declare
  v_definition text;
  v_trigger_exists boolean;
begin
  select pg_get_functiondef('private.enforce_template_mapping_reviewer()'::regprocedure)
    into v_definition;

  select exists (
    select 1
    from pg_trigger
    where tgname = 'trg_template_mapping_reviewer'
      and not tgisinternal
      and tgrelid = 'public.template_interpretation_mappings'::regclass
  ) into v_trigger_exists;

  if v_definition not ilike '%auth.uid()%' then
    raise exception 'FAIL: mapping reviewer attribution must be bound to auth.uid().';
  end if;

  if not v_trigger_exists then
    raise exception 'FAIL: mapping reviewer attribution trigger is missing.';
  end if;

  raise notice 'PASS: mapping reviewer attribution is enforced by the database.';
end;
$$;

rollback;
