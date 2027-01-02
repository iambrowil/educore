-- Stage 3A containment test: table writes are frozen; no legacy RPC is revoked here.
begin;

do $test$
declare
  v_tables text[] := array[
    'assessment_items','assessment_scores','computed_results','result_revisions',
    'grading_configurations','grading_configuration_versions','configuration_assignments',
    'grading_config_approvals','grade_submission_batches','grade_submission_events'
  ];
  v_table text;
  v_role text;
  v_column text;
  v_state text;
  v_enabled text;
  v_referenced boolean;
  v_truncate_runtime_count integer := 0;
  v_definition text;
begin
  foreach v_table in array v_tables loop
    foreach v_role in array array['anon','authenticated','service_role'] loop
      if has_table_privilege(v_role, 'public.' || v_table, 'INSERT')
         or has_table_privilege(v_role, 'public.' || v_table, 'UPDATE')
         or has_table_privilege(v_role, 'public.' || v_table, 'DELETE')
         or has_table_privilege(v_role, 'public.' || v_table, 'TRUNCATE') then
        raise exception 'FAIL: % retains a write privilege on %.', v_role, v_table;
      end if;
    end loop;

    if not has_table_privilege('authenticated', 'public.' || v_table, 'SELECT') then
      raise exception 'FAIL: authenticated history read was removed from %.', v_table;
    end if;

    select t.tgenabled, pg_get_triggerdef(t.oid, true)
      into v_enabled, v_definition
    from pg_trigger t
    where t.tgrelid = ('public.' || v_table)::regclass
      and t.tgname = 'trg_legacy_grade_write_freeze_20270102';
    if v_enabled is distinct from 'A' or position('FOR EACH STATEMENT' in upper(v_definition)) = 0 then
      raise exception 'FAIL: % does not have an ALWAYS statement-level write freeze.', v_table;
    end if;

    select t.tgenabled into v_enabled
    from pg_trigger t
    where t.tgrelid = ('public.' || v_table)::regclass
      and t.tgname = 'trg_legacy_grade_truncate_freeze_20270102';
    if v_enabled is distinct from 'A' then
      raise exception 'FAIL: % does not have an ALWAYS truncate freeze.', v_table;
    end if;

    -- Exercise each statement trigger even when a table has no rows.
    begin
      execute format('insert into public.%I default values', v_table);
      raise exception 'FAIL: INSERT was not blocked on %.', v_table;
    exception when sqlstate '55000' then null;
    end;

    select a.attname into v_column
    from pg_attribute a
    where a.attrelid = ('public.' || v_table)::regclass
      and a.attnum > 0 and not a.attisdropped and a.attgenerated = ''
    order by a.attnum limit 1;
    if v_column is null then
      raise exception 'FAIL: no updateable test column found for %.', v_table;
    end if;

    begin
      execute format('update public.%I set %I = %I where false', v_table, v_column, v_column);
      raise exception 'FAIL: UPDATE was not blocked on %.', v_table;
    exception when sqlstate '55000' then null;
    end;

    begin
      execute format('delete from public.%I where false', v_table);
      raise exception 'FAIL: DELETE was not blocked on %.', v_table;
    exception when sqlstate '55000' then null;
    end;

    -- PostgreSQL checks inbound foreign-key dependencies before firing BEFORE TRUNCATE
    -- triggers. Runtime-test TRUNCATE where that check will not mask our trigger.
    select exists (
      select 1 from pg_constraint
      where contype = 'f' and confrelid = ('public.' || v_table)::regclass
    ) into v_referenced;
    if not v_referenced then
      begin
        execute format('truncate table public.%I', v_table);
        raise exception 'FAIL: TRUNCATE was not blocked on %.', v_table;
      exception when sqlstate '55000' then null;
      end;
      v_truncate_runtime_count := v_truncate_runtime_count + 1;
    end if;
  end loop;

  if v_truncate_runtime_count = 0 then
    raise exception 'FAIL: no table allowed a runtime test of the truncate trigger.';
  end if;

  -- report_snapshots: ordinary authenticated inserts remain available; official creation
  -- and all mutation/deletion/truncation paths are blocked.
  if not has_table_privilege('authenticated', 'public.report_snapshots', 'INSERT')
     or not has_table_privilege('authenticated', 'public.report_snapshots', 'SELECT') then
    raise exception 'FAIL: ordinary report snapshot insert/read path was removed.';
  end if;
  foreach v_role in array array['anon','service_role'] loop
    if has_table_privilege(v_role, 'public.report_snapshots', 'INSERT') then
      raise exception 'FAIL: % retains report snapshot INSERT.', v_role;
    end if;
  end loop;
  foreach v_role in array array['anon','authenticated','service_role'] loop
    if has_table_privilege(v_role, 'public.report_snapshots', 'UPDATE')
       or has_table_privilege(v_role, 'public.report_snapshots', 'DELETE')
       or has_table_privilege(v_role, 'public.report_snapshots', 'TRUNCATE') then
      raise exception 'FAIL: % retains report snapshot mutation privileges.', v_role;
    end if;
  end loop;

  select t.tgenabled, pg_get_functiondef(t.tgfoid)
    into v_enabled, v_definition
  from pg_trigger t
  where t.tgrelid = 'public.report_snapshots'::regclass
    and t.tgname = 'trg_00_report_snapshots_official_guard';
  if v_enabled is distinct from 'A'
     or position('OLD.IS_OFFICIAL' in upper(v_definition)) = 0
     or position('NEW.IS_OFFICIAL' in upper(v_definition)) = 0 then
    raise exception 'FAIL: official snapshot guard does not enforce the actual predicate and transition boundary.';
  end if;

  -- Stage 3A must not revoke review/publication RPCs; Stage 6 owns that change.
  if not has_function_privilege('authenticated', 'public.review_grade_submission(uuid, text, text)', 'EXECUTE')
     or not has_function_privilege('service_role', 'public.review_grade_submission(uuid, text, text)', 'EXECUTE')
     or not has_function_privilege('authenticated', 'public.publish_grade_submission(uuid)', 'EXECUTE')
     or not has_function_privilege('service_role', 'public.publish_grade_submission(uuid)', 'EXECUTE') then
    raise exception 'FAIL: Stage 3A changed review/publication RPC execution grants prematurely.';
  end if;

  -- The normal migration owner must not auto-grant blanket writes on future public tables.
  if exists (
    select 1
    from pg_default_acl d
    cross join lateral aclexplode(d.defaclacl) a
    where d.defaclrole = 'postgres'::regrole
      and d.defaclnamespace = 'public'::regnamespace
      and d.defaclobjtype = 'r'
      and a.grantee in (0, 'anon'::regrole, 'authenticated'::regrole, 'service_role'::regrole)
      and a.privilege_type in ('INSERT','UPDATE','DELETE','TRUNCATE','TRIGGER','MAINTAIN')
  ) then
    raise exception 'FAIL: postgres default table privileges still include application write/trigger/maintain grants.';
  end if;

  raise notice 'PASS: Stage 3A write containment; history reads and ordinary snapshot insertion preserved; review/publication RPCs untouched.';
end;
$test$;

rollback;
