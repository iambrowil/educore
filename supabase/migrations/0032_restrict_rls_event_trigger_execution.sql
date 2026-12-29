-- WP2 follow-up: the RLS auto-enable event trigger is invoked by PostgreSQL DDL,
-- not through PostgREST RPC. Remove direct EXECUTE grants from API roles while
-- retaining the event trigger binding itself.

revoke all on function public.rls_auto_enable() from public, anon, authenticated;

comment on function public.rls_auto_enable() is
  'DDL event-trigger function; direct API execution is revoked. PostgreSQL invokes it through the ensure_rls event trigger.';
