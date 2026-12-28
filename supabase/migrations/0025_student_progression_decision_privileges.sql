-- EduCore Migration 0025: progression decision table privilege boundary
-- The decisions table is read-only to authenticated clients; writes go through
-- the permission-checked SECURITY DEFINER RPC. Remove any default/public grants.

begin;

revoke all privileges on table public.student_progression_decisions
  from public, anon, authenticated;

grant select on table public.student_progression_decisions to authenticated;

commit;
