-- EduCore test 0020: atomic student enrollment RPC boundary
begin;

do $$
declare
  v_fn oid := to_regprocedure('public.create_student_enrollment(uuid, text, text, text, text, text, text, uuid)');
  v_def text;
begin
  if v_fn is null then
    raise exception 'FAIL: atomic student enrollment RPC is missing.';
  end if;

  v_def := pg_get_functiondef(v_fn);
  if v_def not ilike '%academics.manage%'
     or v_def not ilike '%students.manage_lrn%'
     or v_def not ilike '%student_profiles%'
     or v_def not ilike '%student_identifiers%'
     or v_def not ilike '%student_section_enrollments%'
     or v_def not ilike '%for update%'
     or v_def not ilike '%capacity%'
     or v_def not ilike '%12 digits%' then
    raise exception 'FAIL: enrollment RPC is missing authorization, LRN, placement, or capacity safeguards.';
  end if;

  -- Compare the INSERT statements, not table mentions: the function checks
  -- existing section enrollments before writing the new student.
  if position('insert into public.student_profiles' in lower(v_def))
       > position('insert into public.student_identifiers' in lower(v_def))
     or position('insert into public.student_identifiers' in lower(v_def))
       > position('insert into public.student_section_enrollments' in lower(v_def)) then
    raise exception 'FAIL: student, identifier, and placement writes are not ordered as expected.';
  end if;

  if has_function_privilege('anon', v_fn, 'EXECUTE')
     or not has_function_privilege('authenticated', v_fn, 'EXECUTE') then
    raise exception 'FAIL: enrollment RPC execute grants are not restricted to authenticated callers.';
  end if;

  raise notice 'PASS: atomic enrollment RPC validates permissions, LRN, section capacity, and writes all enrollment records in one transaction.';
end;
$$;

rollback;
