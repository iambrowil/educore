-- EduCore test 0024: roster import draft/approval boundary (migration 0042).
-- Structural checks only; run inside a transaction and always rolled back.
-- Behavioral tests (role impersonation, approval atomicity) are still to be written.
begin;

do $$
declare
  v_table text;
  v_sig text;
  v_fn oid;
  v_def text;
begin
  foreach v_table in array array[
    'section_roster_editors', 'roster_import_batches', 'roster_import_rows',
    'roster_import_files', 'roster_import_events'
  ] loop
    if not (select relrowsecurity from pg_class where oid = ('public.' || v_table)::regclass) then
      raise exception 'FAIL: RLS is disabled on %.', v_table;
    end if;
    if has_table_privilege('authenticated', 'public.' || v_table, 'INSERT')
       or has_table_privilege('authenticated', 'public.' || v_table, 'UPDATE')
       or has_table_privilege('authenticated', 'public.' || v_table, 'DELETE')
       or has_table_privilege('anon', 'public.' || v_table, 'SELECT') then
      raise exception 'FAIL: % allows direct client writes or anonymous reads.', v_table;
    end if;
  end loop;

  foreach v_sig in array array[
    'public.set_section_roster_editor(uuid, uuid, boolean)',
    'public.my_roster_sections(uuid)',
    'public.create_roster_import(uuid, uuid, uuid, uuid, text, text, text, text, jsonb)',
    'public.attach_roster_import_file(uuid, text, text, integer, text)',
    'public.update_roster_import_row(uuid, integer, text, text, text, text, boolean, text, text, uuid, text)',
    'public.roster_import_matches(uuid)',
    'public.submit_roster_import(uuid)',
    'public.cancel_roster_import(uuid, text)',
    'public.approve_roster_import(uuid)'
  ] loop
    v_fn := to_regprocedure(v_sig);
    if v_fn is null then
      raise exception 'FAIL: % is missing.', v_sig;
    end if;
    if has_function_privilege('anon', v_fn, 'EXECUTE')
       or not has_function_privilege('authenticated', v_fn, 'EXECUTE') then
      raise exception 'FAIL: % has wrong execute grants.', v_sig;
    end if;
  end loop;

  if has_table_privilege('authenticated', 'public.roster_import_rows', 'SELECT') then
    raise exception 'FAIL: authenticated clients can directly select roster identity columns.';
  end if;

  v_fn := to_regprocedure('public.get_roster_import_rows(uuid)');
  if v_fn is null or has_function_privilege('anon', v_fn, 'EXECUTE')
     or not has_function_privilege('authenticated', v_fn, 'EXECUTE') then
    raise exception 'FAIL: role-aware roster row read RPC has incorrect existence or grants.';
  end if;
  v_def := pg_get_functiondef(v_fn);
  if v_def not ilike '%case when v_admin then r.student_number else null%'
     or v_def not ilike '%case when v_admin then r.existing_student_id else null%'
     or v_def not ilike '%case when v_admin then r.match_override_reason else null%' then
    raise exception 'FAIL: roster identity fields are not redacted for advisers.';
  end if;

  v_def := pg_get_functiondef(to_regprocedure('public.submit_roster_import(uuid)'));
  if v_def not ilike '%source_kind%' or v_def not ilike '%roster_import_files%'
     or v_def not ilike '%pdf%' then
    raise exception 'FAIL: PDF roster drafts can be submitted without an attached original source.';
  end if;

  v_def := pg_get_functiondef(to_regprocedure('public.approve_roster_import(uuid)'));
  if v_def not ilike '%academics.manage%' or v_def not ilike '%submitted%'
     or v_def not ilike '%capacity%' or v_def not ilike '%for update%'
     or v_def not ilike '%roster_import_files%' or v_def not ilike '%source_kind%' then
    raise exception 'FAIL: approval is missing authorization, state, capacity, locking or PDF-source guards.';
  end if;

  v_def := pg_get_functiondef(to_regprocedure('private.can_edit_section_roster(uuid, uuid)'));
  if v_def ilike '%assessments.%' or v_def ilike '%results.%' or v_def ilike '%grading.%' then
    raise exception 'FAIL: roster editing must not depend on any grading permission.';
  end if;

  if (select public from storage.buckets where id = 'educore-rosters') is distinct from false then
    raise exception 'FAIL: roster bucket must exist and be private.';
  end if;

  raise notice 'PASS: roster import boundary (structure, grants, RLS, private storage).';
end;
$$;

rollback;
