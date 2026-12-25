-- EduCore Integrity Test 0019: student progression decision guardrails.
-- Catalog-level checks for tenant isolation, authorization, atomic RPC safeguards,
-- promotion/retention grade rules, capacity serialization, and immutable decision access.

begin;

do $$
declare
  v_rpc text;
  v_section_query text;
begin
  if to_regclass('public.student_progression_decisions') is null then
    raise exception 'FAIL: student_progression_decisions table is missing.';
  end if;

  if to_regprocedure('public.record_student_progression(uuid, uuid, uuid, uuid, text, uuid, text)') is null then
    raise exception 'FAIL: record_student_progression RPC is missing.';
  end if;

  v_rpc := lower(pg_get_functiondef(
    'public.record_student_progression(uuid, uuid, uuid, uuid, text, uuid, text)'::regprocedure
  ));

  if position('security definer' in v_rpc) = 0
     or position('private.has_permission(p_school_id, ''academics.manage'')' in v_rpc) = 0 then
    raise exception 'FAIL: progression RPC is missing its security-definer or school permission boundary.';
  end if;

  v_section_query := substring(v_rpc from position('from public.sections' in v_rpc));
  if position('for update' in v_rpc) = 0
     or position('for update' in v_section_query) = 0
     or position('v_target_section.capacity' in v_rpc) = 0
     or position('target section has reached its capacity' in v_rpc) = 0 then
    raise exception 'FAIL: source/target row locking and section-capacity guard are missing.';
  end if;

  if position('v_target_grade.sort_order <> v_source_grade.sort_order' in v_rpc) = 0
     or position('v_target_grade.sort_order <= v_source_grade.sort_order' in v_rpc) = 0
     or position('a reason is required for a retention decision' in v_rpc) = 0 then
    raise exception 'FAIL: retention/promotion grade-level or reason validation is missing.';
  end if;

  if position('student already has an active enrollment in the target school year' in v_rpc) = 0
     or position('insert into public.student_section_enrollments' in v_rpc) = 0
     or position('update public.student_section_enrollments' in v_rpc) = 0 then
    raise exception 'FAIL: duplicate target enrollment prevention or enrollment transition is missing.';
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'student_progression_decisions'
      and policyname = 'progression_decisions_select_academic_staff'
      and cmd = 'SELECT'
  ) then
    raise exception 'FAIL: academic-staff read policy is missing.';
  end if;

  if has_table_privilege('anon', 'public.student_progression_decisions', 'SELECT')
     or has_table_privilege('authenticated', 'public.student_progression_decisions', 'INSERT')
     or has_table_privilege('authenticated', 'public.student_progression_decisions', 'UPDATE')
     or has_table_privilege('authenticated', 'public.student_progression_decisions', 'DELETE') then
    raise exception 'FAIL: direct table privileges exceed the intended read-only boundary.';
  end if;

  if has_function_privilege('anon',
       'public.record_student_progression(uuid, uuid, uuid, uuid, text, uuid, text)', 'EXECUTE')
     or not has_function_privilege('authenticated',
       'public.record_student_progression(uuid, uuid, uuid, uuid, text, uuid, text)', 'EXECUTE') then
    raise exception 'FAIL: progression RPC execution grants are incorrect.';
  end if;

  raise notice 'PASS: progression table, scoped authorization, row locks, capacity checks, grade rules, enrollment transition, and RPC/table grants.';
end;
$$;

rollback;
