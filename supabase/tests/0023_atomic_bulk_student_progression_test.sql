-- EduCore test 0023: atomic bulk student progression RPC integrity
begin;

do $$
declare
  v_def text;
  v_is_security_definer boolean;
begin
  if to_regprocedure('public.record_student_progression_batch(uuid, uuid, jsonb)') is null then
    raise exception 'FAIL: bulk progression RPC is missing.';
  end if;

  v_def := lower(pg_get_functiondef(
    'public.record_student_progression_batch(uuid, uuid, jsonb)'::regprocedure
  ));

  select p.prosecdef
    into v_is_security_definer
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname = 'record_student_progression_batch'
    and pg_get_function_identity_arguments(p.oid) = 'p_school_id uuid, p_target_school_year_id uuid, p_decisions jsonb';

  -- SECURITY INVOKER is PostgreSQL's default, so pg_get_functiondef omits the phrase.
  -- Inspect prosecdef directly: false means the function runs with caller privileges.
  if v_is_security_definer is distinct from false then
    raise exception 'FAIL 0023-A: RPC must run as SECURITY INVOKER (prosecdef=false).';
  end if;
  if position('private.has_permission' in v_def) = 0
     or position('academics.manage' in v_def) = 0 then
    raise exception 'FAIL 0023-B: school-scoped academics.manage authorization is missing.';
  end if;
  if position('p_decisions is null' in v_def) = 0 then
    raise exception 'FAIL 0023-C: null payload validation is missing.';
  end if;
  if position('jsonb_array_length(p_decisions)' in v_def) = 0
     or position('v_count > 500' in v_def) = 0 then
    raise exception 'FAIL 0023-D: batch size validation is missing.';
  end if;
  if v_def !~ 'v_enrollment_id\s*=\s*any\s*\(\s*v_seen_enrollments\s*\)' then
    raise exception 'FAIL 0023-E: duplicate source enrollment protection is missing.';
  end if;
  if position('public.record_student_progression(' in v_def) = 0 then
    raise exception 'FAIL 0023-F: existing per-student validation RPC is not called.';
  end if;

  if has_function_privilege('anon',
       'public.record_student_progression_batch(uuid, uuid, jsonb)', 'EXECUTE')
     or not has_function_privilege('authenticated',
       'public.record_student_progression_batch(uuid, uuid, jsonb)', 'EXECUTE') then
    raise exception 'FAIL 0023-G: bulk RPC execution grants are incorrect.';
  end if;

  raise notice 'PASS: bulk progression RPC uses one transaction, school authorization, bounded input, duplicate protection, and the existing per-student validation RPC.';
end;
$$;

rollback;
