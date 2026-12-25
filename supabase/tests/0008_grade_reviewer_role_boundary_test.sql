-- EduCore Integrity Test 0008: Grade Reviewer Role Boundaries
-- Run AFTER Migration 0015 on a dedicated non-production Supabase project.

begin;

do $$
begin
  if not exists (
    select 1
    from public.role_definitions rd
    join public.role_permissions rp on rp.role_id = rd.id
    where rd.school_id is null
      and rd.role_key = 'principal'
      and rp.permission_code = 'results.finalize'
  ) then
    raise exception 'FAIL: principal baseline role must have results.finalize.';
  end if;

  if exists (
    select 1
    from public.role_definitions rd
    join public.role_permissions rp on rp.role_id = rd.id
    where rd.school_id is null
      and rd.role_key = 'teacher'
      and rp.permission_code = 'results.finalize'
  ) then
    raise exception 'FAIL: teacher baseline role must not have results.finalize.';
  end if;

  if exists (
    select 1
    from public.role_definitions rd
    join public.role_permissions rp on rp.role_id = rd.id
    where rd.school_id is null
      and rd.role_key = 'school_admin'
      and rp.permission_code = 'results.finalize'
  ) then
    raise exception 'FAIL: school_admin baseline role must not be granted independent grade-review authority.';
  end if;

  raise notice 'PASS: principal is the baseline grade reviewer; teachers and school administrators are not.';
end;
$$;

rollback;
