-- Regression test for the RLS auto-enable event trigger execution boundary.
-- Run after migration 0032. Transaction rollback removes the synthetic probe table.

begin;

do $$
begin
  if has_function_privilege('anon', 'public.rls_auto_enable()', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.rls_auto_enable()', 'EXECUTE') then
    raise exception 'FAIL: API roles retain direct EXECUTE on the DDL event-trigger function.';
  end if;
  if not exists (
    select 1 from pg_event_trigger
    where evtname = 'ensure_rls'
      and evtevent = 'ddl_command_end'
      and evtenabled = 'O'
      and evtfoid = 'public.rls_auto_enable()'::regprocedure
  ) then
    raise exception 'FAIL: ensure_rls event trigger is missing or disabled.';
  end if;
end;
$$;

create table public.__wp2_rls_auto_enable_probe (id integer);

do $$
begin
  if not (
    select c.relrowsecurity
    from pg_class c
    where c.oid = 'public.__wp2_rls_auto_enable_probe'::regclass
  ) then
    raise exception 'FAIL: ensure_rls did not enable RLS after direct EXECUTE was revoked.';
  end if;
end;
$$;

drop table public.__wp2_rls_auto_enable_probe;

rollback;
