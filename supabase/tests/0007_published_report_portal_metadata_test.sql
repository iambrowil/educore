-- EduCore Integrity Test 0007: Published Report Portal Metadata & Student Access
-- Run AFTER Migration 0014 on a dedicated non-production Supabase project.
-- Catalog assertions only; RLS persona tests remain a separate required validation.

begin;

do $$
declare
  v_snapshot_policy text;
  v_student_policy text;
  v_trigger_function text;
begin
  if not exists (
    select 1
    from pg_trigger
    where tgname = 'trg_report_snapshots_prepare'
      and tgrelid = 'public.report_snapshots'::regclass
      and not tgisinternal
  ) then
    raise exception 'FAIL: report snapshot metadata/checksum trigger is missing.';
  end if;

  select pg_get_functiondef('private.prepare_report_snapshot()'::regprocedure)
    into v_trigger_function;

  if position('offering_label' in v_trigger_function) = 0
     or position('academic_period_label' in v_trigger_function) = 0
     or position('payload_checksum' in v_trigger_function) = 0 then
    raise exception 'FAIL: published snapshots do not receive subject/section/period labels and a database checksum.';
  end if;

  select qual into v_snapshot_policy
  from pg_policies
  where schemaname = 'public'
    and tablename = 'report_snapshots'
    and policyname = 'report_snapshots_select_scoped';

  if v_snapshot_policy is null
     or position('is_student_self' in v_snapshot_policy) = 0 then
    raise exception 'FAIL: student self-access is missing from report snapshot RLS.';
  end if;

  select qual into v_student_policy
  from pg_policies
  where schemaname = 'public'
    and tablename = 'student_profiles'
    and policyname = 'student_profiles_select_scoped';

  if v_student_policy is null
     or position('is_student_self' in v_student_policy) = 0 then
    raise exception 'FAIL: linked students cannot resolve their own school-scoped student profile.';
  end if;

  raise notice 'PASS: immutable report snapshots include database-generated labels/checksums and self-scoped student access.';
end;
$$;

rollback;
