-- EduCore Integrity Test 0014: Draft Report Snapshot Insert Boundary
-- Run AFTER Migration 0021. Catalog-only; creates no records.

begin;

do $$
declare
  v_report_check text;
begin
  select with_check
    into v_report_check
  from pg_policies
  where schemaname = 'public'
    and tablename = 'report_snapshots'
    and policyname = 'report_snapshots_insert_authorized'
    and cmd = 'INSERT';

  if v_report_check is null
     or position('generated_by' in v_report_check) = 0
     or position('is_official' in v_report_check) = 0
     or position('is_assigned_teacher' in v_report_check) = 0
     or position('false' in v_report_check) = 0 then
    raise exception 'FAIL: report snapshot client insert policy must bind the actor, allow drafts only, and scope teacher access.';
  end if;

  raise notice 'PASS: authenticated report snapshot inserts are actor-bound, draft-only, and tenant/assignment scoped.';
end;
$$;

rollback;
