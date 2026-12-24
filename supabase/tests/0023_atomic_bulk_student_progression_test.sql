-- EduCore test 0023: atomic bulk student progression RPC integrity
begin;

do $$
declare
  v_def text;
begin
  if to_regprocedure('public.record_student_progression_batch(uuid, uuid, jsonb)') is null then
    raise exception 'FAIL: bulk progression RPC is missing.';
  end if;

  v_def := lower(pg_get_functiondef(
    'public.record_student_progression_batch(uuid, uuid, jsonb)'::regprocedure
  ));

  if position('security invoker' in v_def) = 0
     or position('private.has_permission(p_school_id, ''academics.manage'')' in v_def) = 0
     or position('p_decisions is null' in v_def) = 0
     or position('jsonb_array_length(p_decisions)' in v_def) = 0
     or position('v_count > 500' in v_def) = 0
     or v_def !~ 'v_enrollment_id\s*=\s*any\s*\(\s*v_seen_enrollments\s*\)'
     or position('public.record_student_progression(' in v_def) = 0 then
    raise exception 'FAIL: bulk RPC is missing authorization, size, duplicate, or validated per-row safeguards.';
  end if;

  if has_function_privilege('anon',
       'public.record_student_progression_batch(uuid, uuid, jsonb)', 'EXECUTE')
     or not has_function_privilege('authenticated',
       'public.record_student_progression_batch(uuid, uuid, jsonb)', 'EXECUTE') then
    raise exception 'FAIL: bulk RPC execution grants are incorrect.';
  end if;

  raise notice 'PASS: bulk progression RPC uses one transaction, school authorization, bounded input, duplicate protection, and the existing per-student validation RPC.';
end;
$$;

rollback;
