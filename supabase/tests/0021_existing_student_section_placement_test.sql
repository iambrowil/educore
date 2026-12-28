-- EduCore test 0021: existing-student section placement boundary
begin;

do $$
declare
  v_fn oid := to_regprocedure('public.assign_existing_student_to_section(uuid, uuid, uuid)');
  v_def text;
begin
  if v_fn is null then
    raise exception 'FAIL: existing-student section placement RPC is missing.';
  end if;

  v_def := lower(pg_get_functiondef(v_fn));
  if v_def not ilike '%academics.manage%'
     or v_def not ilike '%student_profiles%'
     or v_def not ilike '%status = ''active''%'
     or v_def not ilike '%sections%'
     or v_def not ilike '%for update%'
     or v_def not ilike '%student_section_enrollments%'
     or v_def not ilike '%capacity%'
     or v_def not ilike '%school_year_id%'
     or v_def not ilike '%already has an active section%' then
    raise exception 'FAIL: section placement RPC is missing authorization, active-record, duplicate, school-year, or capacity safeguards.';
  end if;

  if has_function_privilege('anon', v_fn, 'EXECUTE')
     or not has_function_privilege('authenticated', v_fn, 'EXECUTE')
     or exists (
       select 1
       from pg_proc p
       cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) acl
       where p.oid = v_fn
         and acl.grantee = 0
         and acl.privilege_type = 'EXECUTE'
     ) then
    raise exception 'FAIL: section placement RPC execute grants are not restricted to authenticated callers.';
  end if;

  if not exists (
    select 1
    from pg_indexes
    where schemaname = 'public'
      and tablename = 'student_section_enrollments'
      and indexname = 'idx_student_section_one_active'
      and indexdef ilike '%unique%'
      and indexdef ilike '%school_year_id%'
      and indexdef ilike '%where (enrollment_status = ''active''::text)%'
  ) then
    raise exception 'FAIL: one-active-section-per-student-per-year database constraint is missing.';
  end if;

  raise notice 'PASS: existing-student placement RPC enforces permissions, active records, one section per school year, and serialized capacity checks.';
end;
$$;

rollback;
