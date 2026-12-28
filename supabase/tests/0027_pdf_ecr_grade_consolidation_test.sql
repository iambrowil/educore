-- Migration 0032 structural/security regression tests.
-- Run only in the disposable non-production SQL test workflow after migrations 0001-0032.

begin;

do $$
declare
  v_table text;
begin
  foreach v_table in array array[
    'ecr_submissions',
    'ecr_extracted_rows',
    'ecr_subject_grade_records',
    'ecr_grade_correction_requests',
    'ecr_grade_record_revisions'
  ] loop
    if to_regclass(format('public.%I', v_table)) is null then
      raise exception 'Expected ECR table public.% to exist.', v_table;
    end if;
    if not coalesce((
      select c.relrowsecurity
      from pg_class c
      where c.oid = to_regclass(format('public.%I', v_table))
    ), false) then
      raise exception 'RLS must be enabled on public.%.', v_table;
    end if;
  end loop;

  if has_table_privilege('authenticated', 'public.ecr_subject_grade_records', 'INSERT')
     or has_table_privilege('authenticated', 'public.ecr_subject_grade_records', 'UPDATE')
     or has_table_privilege('authenticated', 'public.ecr_subject_grade_records', 'DELETE') then
    raise exception 'Authenticated clients must not directly mutate canonical ECR grade records.';
  end if;

  if has_table_privilege('anon', 'public.ecr_subject_grade_records', 'SELECT') then
    raise exception 'Anonymous clients must not read ECR grade records.';
  end if;

  if not exists (
    select 1
    from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = 'ecr_grade_record_revisions'
      and t.tgname = 'trg_ecr_grade_revisions_immutable'
      and not t.tgisinternal
  ) then
    raise exception 'ECR grade revision history must have an immutable trigger.';
  end if;

  if not exists (
    select 1
    from pg_constraint c
    join pg_class r on r.oid = c.conrelid
    join pg_namespace n on n.oid = r.relnamespace
    where n.nspname = 'public'
      and r.relname = 'ecr_submissions'
      and c.contype = 'c'
      and pg_get_constraintdef(c.oid) ilike '%file_sha256%'
  ) then
    raise exception 'ECR uploads must validate their SHA-256 digest.';
  end if;
end;
$$;

rollback;
