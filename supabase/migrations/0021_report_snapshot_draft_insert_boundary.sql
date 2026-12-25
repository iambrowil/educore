-- EduCore Migration 0021: Restore Draft Report Snapshot Insert Boundary
-- Reasserts the intended draft-only client insert policy as a forward migration.
-- This repairs databases where the historical 0012 policy definition drifted.
-- Official snapshots remain the responsibility of the trusted publication RPC.

begin;

drop policy if exists report_snapshots_insert_authorized on public.report_snapshots;

create policy report_snapshots_insert_authorized
  on public.report_snapshots for insert
  to authenticated
  with check (
    generated_by = auth.uid()
    and is_official = false
    and (
      private.has_permission(school_id, 'results.read_school')
      or (
        class_offering_id is not null
        and private.is_assigned_teacher(school_id, class_offering_id)
      )
    )
  );

commit;
