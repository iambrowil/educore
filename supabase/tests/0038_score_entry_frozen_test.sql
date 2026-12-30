-- EduCore test 0038: score entry and grading rules cannot be written by signed-in users (0044).
-- Privilege checks only; nothing is written.
begin;

do $$
declare
  v_table text;
  v_role text;
begin
  foreach v_table in array array['assessment_items','assessment_scores','computed_results',
    'grading_configurations','grading_configuration_versions','configuration_assignments','grading_config_approvals']
  loop
    foreach v_role in array array['anon','authenticated'] loop
      if has_table_privilege(v_role, 'public.' || v_table, 'INSERT')
         or has_table_privilege(v_role, 'public.' || v_table, 'UPDATE')
         or has_table_privilege(v_role, 'public.' || v_table, 'DELETE') then
        raise exception 'FAIL: % can still write %.', v_role, v_table;
      end if;
    end loop;
    if not has_table_privilege('authenticated', 'public.' || v_table, 'SELECT') then
      raise exception 'FAIL: history in % is no longer readable.', v_table;
    end if;
  end loop;
  if exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = 'submit_grade_batch'
       and (has_function_privilege('anon', oid, 'EXECUTE') or has_function_privilege('authenticated', oid, 'EXECUTE'))) then
    raise exception 'FAIL: submit_grade_batch is still callable.';
  end if;
  raise notice 'PASS: score entry and grading rules are read-only.';
end $$;

rollback;
