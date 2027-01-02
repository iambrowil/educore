-- Stage 6 verification: all legacy grading RPCs remain as historical definitions but
-- cannot be executed by anonymous, authenticated, or service-role application identities.
begin;

do $test$
declare
  v_function record;
  v_role text;
  v_count integer := 0;
begin
  for v_function in
    select p.oid, p.proname, p.prosecdef, owner.rolname as owner
    from pg_proc p
    join pg_namespace n on n.oid=p.pronamespace
    join pg_roles owner on owner.oid=p.proowner
    where n.nspname='public'
      and p.proname in (
        'assert_teacher_offering_submission',
        'submit_grade_batch',
        'revise_computed_result',
        'review_grade_submission',
        'publish_grade_submission'
      )
  loop
    v_count := v_count + 1;
    if not v_function.prosecdef or v_function.owner <> 'postgres' then
      raise exception 'FAIL: legacy function % was unexpectedly altered or dropped from its protected owner boundary.', v_function.proname;
    end if;

    foreach v_role in array array['anon','authenticated','service_role'] loop
      if has_function_privilege(v_role, v_function.oid, 'EXECUTE') then
        raise exception 'FAIL: % can still execute legacy RPC %.', v_role, v_function.proname;
      end if;
    end loop;

    if exists (
      select 1
      from pg_proc p
      cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
      where p.oid=v_function.oid
        and a.grantee=0
        and a.privilege_type='EXECUTE'
    ) then
      raise exception 'FAIL: PUBLIC still has EXECUTE on legacy RPC %.', v_function.proname;
    end if;
  end loop;

  if v_count <> 5 then
    raise exception 'FAIL: expected to retain all 5 legacy RPC definitions for history; found %.', v_count;
  end if;

  -- The separate platform-operator disposition operation remains server-only and available.
  if not has_function_privilege('service_role',
       'public.dispose_legacy_grade_batches(uuid,uuid,uuid[],text,text)','EXECUTE')
     or has_function_privilege('authenticated',
       'public.dispose_legacy_grade_batches(uuid,uuid,uuid[],text,text)','EXECUTE')
     or has_function_privilege('anon',
       'public.dispose_legacy_grade_batches(uuid,uuid,uuid[],text,text)','EXECUTE') then
    raise exception 'FAIL: the approved server-only disposition operation has an incorrect execution boundary.';
  end if;

  if not has_function_privilege('service_role',
       'public.record_legacy_batch_disposition_correction(uuid,uuid,text,text,jsonb)','EXECUTE')
     or has_function_privilege('authenticated',
       'public.record_legacy_batch_disposition_correction(uuid,uuid,text,text,jsonb)','EXECUTE')
     or has_function_privilege('anon',
       'public.record_legacy_batch_disposition_correction(uuid,uuid,text,text,jsonb)','EXECUTE') then
    raise exception 'FAIL: the server-only correction operation has an incorrect execution boundary.';
  end if;

  raise notice 'PASS: all five legacy grading RPCs are non-executable by application roles; history definitions and operator-only disposition APIs remain.';
end;
$test$;

rollback;
