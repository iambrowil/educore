-- EduCore Stage 3A: contain legacy grade-workflow writes before disposition work.
-- This migration intentionally does NOT revoke any RPC execution privileges.
-- Legacy batches and snapshots remain readable; Stage 4 handles disposition and locks.
-- report_snapshots continues to accept ordinary (is_official=false) authenticated inserts.
-- Official snapshots and ordinary-to-official transitions are blocked until a separately
-- approved release path exists.
begin;

create or replace function private.reject_legacy_grade_write()
returns trigger
language plpgsql
set search_path = pg_catalog
as $function$
begin
  raise exception 'Legacy grade calculation and submission records are frozen for the EduCore pilot.'
    using errcode = '55000';
end;
$function$;

create or replace function private.reject_legacy_grade_truncate()
returns trigger
language plpgsql
set search_path = pg_catalog
as $function$
begin
  raise exception 'Legacy grade calculation and submission history cannot be truncated.'
    using errcode = '55000';
end;
$function$;

revoke all on function private.reject_legacy_grade_write() from public, anon, authenticated, service_role;
revoke all on function private.reject_legacy_grade_truncate() from public, anon, authenticated, service_role;

do $migration$
declare
  v_table text;
  v_tables text[] := array[
    'assessment_items',
    'assessment_scores',
    'computed_results',
    'result_revisions',
    'grading_configurations',
    'grading_configuration_versions',
    'configuration_assignments',
    'grading_config_approvals',
    'grade_submission_batches',
    'grade_submission_events'
  ];
begin
  foreach v_table in array v_tables loop
    execute format(
      'revoke insert, update, delete, truncate on table public.%I from public, anon, authenticated, service_role',
      v_table
    );

    execute format(
      'create trigger trg_legacy_grade_write_freeze_20270102 before insert or update or delete on public.%I for each statement execute function private.reject_legacy_grade_write()',
      v_table
    );
    execute format(
      'alter table public.%I enable always trigger trg_legacy_grade_write_freeze_20270102',
      v_table
    );

    execute format(
      'create trigger trg_legacy_grade_truncate_freeze_20270102 before truncate on public.%I for each statement execute function private.reject_legacy_grade_truncate()',
      v_table
    );
    execute format(
      'alter table public.%I enable always trigger trg_legacy_grade_truncate_freeze_20270102',
      v_table
    );
  end loop;
end;
$migration$;

-- report_snapshots has two distinct classes. Preserve authenticated creation of ordinary
-- snapshots, but remove mutation/deletion/truncation and block all official-row creation
-- or promotion. This uses the actual schema predicate: is_official = true.
revoke insert on table public.report_snapshots from public, anon, service_role;
grant insert on table public.report_snapshots to authenticated;
revoke update, delete, truncate on table public.report_snapshots
  from public, anon, authenticated, service_role;

create or replace function private.guard_report_snapshot_official_state()
returns trigger
language plpgsql
set search_path = pg_catalog
as $function$
begin
  if tg_op = 'INSERT' then
    if new.is_official is true then
      raise exception 'Official report snapshots cannot be created through the pilot write path.'
        using errcode = '55000';
    end if;
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if old.is_official is true or new.is_official is true then
      raise exception 'Official report snapshots and transitions to official are blocked.'
        using errcode = '55000';
    end if;
    return new;
  end if;

  if tg_op = 'DELETE' then
    raise exception 'Report snapshots are retained as immutable history.'
      using errcode = '55000';
  end if;

  return null;
end;
$function$;

create or replace function private.reject_report_snapshot_truncate()
returns trigger
language plpgsql
set search_path = pg_catalog
as $function$
begin
  raise exception 'Report snapshot history cannot be truncated.'
    using errcode = '55000';
end;
$function$;

revoke all on function private.guard_report_snapshot_official_state() from public, anon, authenticated, service_role;
revoke all on function private.reject_report_snapshot_truncate() from public, anon, authenticated, service_role;

create trigger trg_00_report_snapshots_official_guard
  before insert or update or delete on public.report_snapshots
  for each row execute function private.guard_report_snapshot_official_state();
alter table public.report_snapshots
  enable always trigger trg_00_report_snapshots_official_guard;

create trigger trg_report_snapshots_truncate_freeze_20270102
  before truncate on public.report_snapshots
  for each statement execute function private.reject_report_snapshot_truncate();
alter table public.report_snapshots
  enable always trigger trg_report_snapshots_truncate_freeze_20270102;

-- Prevent new tables created by the normal migration owner from inheriting blanket
-- application write/trigger privileges. Future writable tables must receive explicit grants.
alter default privileges for role postgres in schema public
  revoke all on tables from public, anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  grant select on tables to anon, authenticated, service_role;

commit;
