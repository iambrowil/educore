-- EduCore Integrity Test 0005: Trusted Result Revision & Report Publication
-- Run AFTER Migration 0012. This catalog/privilege test creates no records.

begin;

do $$
declare
  v_function_is_definer boolean;
  v_report_check text;
begin
  if has_table_privilege('authenticated', 'public.result_revisions', 'INSERT') then
    raise exception 'FAIL: authenticated clients can insert result revisions directly.';
  end if;

  if has_table_privilege('authenticated', 'public.audit_logs', 'INSERT') then
    raise exception 'FAIL: authenticated clients can insert audit logs directly.';
  end if;

  if exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'audit_logs' and cmd = 'INSERT'
  ) then
    raise exception 'FAIL: a client-facing audit-log insert policy remains enabled.';
  end if;

  -- Migration 0033 withdraws authenticated access; test 0027 covers that state.
  if has_function_privilege(
    'anon',
    'public.revise_computed_result(uuid, text, numeric, numeric, text, jsonb, jsonb, text, text)',
    'EXECUTE'
  ) then
    raise exception 'FAIL: anonymous callers can execute the revision RPC.';
  end if;

  select prosecdef
  into v_function_is_definer
  from pg_proc
  where oid = 'public.revise_computed_result(uuid, text, numeric, numeric, text, jsonb, jsonb, text, text)'::regprocedure;

  if v_function_is_definer is distinct from true then
    raise exception 'FAIL: revision RPC must run as SECURITY DEFINER to keep revision and update atomic.';
  end if;

  select with_check
  into v_report_check
  from pg_policies
  where schemaname = 'public'
    and tablename = 'report_snapshots'
    and policyname = 'report_snapshots_insert_authorized';

  if v_report_check is null
     or position('is_official' in v_report_check) = 0
     or position('is_assigned_teacher' in v_report_check) = 0
     or position('generated_by' in v_report_check) = 0 then
    raise exception 'FAIL: report snapshot policy does not distinguish official from draft snapshots.';
  end if;

  if not exists (
    select 1 from pg_trigger
    where tgname = 'trg_report_snapshots_prepare'
      and tgrelid = 'public.report_snapshots'::regclass
      and not tgisinternal
  ) then
    raise exception 'FAIL: report snapshot provenance/tenant validation trigger is missing.';
  end if;

  raise notice 'PASS: direct revision/audit inserts are revoked; controlled revision RPC and scoped report snapshot protections are present.';
end;
$$;

rollback;
