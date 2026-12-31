-- EduCore G0 governance/roster catalog snapshot
-- READ ONLY. Intended for the educore-preview SQL Editor.
-- Does not read learner names, student numbers, emails, profile IDs, or grade values.
-- Review every result before drafting or applying any migration.
-- This is an audit query pack, NOT a Supabase migration.

-- 1. Applied migration history.
select version, name
from supabase_migrations.schema_migrations
order by version;

-- 2. Public tables: RLS and ownership.
select n.nspname as schema_name,
       c.relname as table_name,
       pg_get_userbyid(c.relowner) as owner,
       c.relrowsecurity as rls_enabled,
       c.relforcerowsecurity as rls_forced
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relkind in ('r', 'p')
order by c.relname;

-- 3. Effective table grants for client roles.
select table_schema,
       table_name,
       grantee,
       string_agg(privilege_type, ', ' order by privilege_type) as privileges
from information_schema.role_table_grants
where table_schema in ('public', 'storage')
  and grantee in ('PUBLIC', 'anon', 'authenticated', 'service_role')
group by table_schema, table_name, grantee
order by table_schema, table_name, grantee;

-- 4. Raw ACLs on public tables, sequences, and views.
select n.nspname as schema_name,
       c.relname as object_name,
       c.relkind as object_kind,
       pg_get_userbyid(c.relowner) as owner,
       coalesce(array_to_string(c.relacl, ', '), '(null ACL; defaults apply)') as acl,
       c.relrowsecurity as rls_enabled,
       c.relforcerowsecurity as rls_forced
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relkind in ('r', 'p', 'S', 'v', 'm')
order by c.relkind, c.relname;

-- 5. Default privileges. Review application-owned public defaults separately
-- from Supabase-managed schemas and owners.
select n.nspname as schema_name,
       pg_get_userbyid(d.defaclrole) as owner,
       d.defaclobjtype as object_type,
       coalesce(array_to_string(d.defaclacl, ', '), '(null ACL)') as default_acl
from pg_default_acl d
left join pg_namespace n on n.oid = d.defaclnamespace
order by schema_name, owner, object_type;

-- 6. Public policies that still reference the platform super-admin bypass.
select schemaname,
       tablename,
       policyname,
       permissive,
       roles,
       cmd,
       qual,
       with_check
from pg_policies
where schemaname in ('public', 'storage')
  and (coalesce(qual, '') ilike '%is_super_admin%'
       or coalesce(with_check, '') ilike '%is_super_admin%')
order by schemaname, tablename, policyname;

-- 7. SECURITY DEFINER inventory and effective client EXECUTE.
select n.nspname as schema_name,
       p.oid::regprocedure::text as signature,
       pg_get_userbyid(p.proowner) as owner,
       p.prosecdef as security_definer,
       p.proconfig as settings,
       has_function_privilege('anon', p.oid, 'EXECUTE') as anon_execute,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_execute,
       coalesce(array_to_string(p.proacl, ', '), '(default ACL)') as acl
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname in ('public', 'private')
order by n.nspname, p.proname, p.oid;

-- 8. Public triggers and their trigger functions.
select t.event_object_schema,
       t.event_object_table,
       t.trigger_name,
       t.event_manipulation,
       t.action_timing,
       t.action_orientation,
       t.action_statement
from information_schema.triggers t
where t.event_object_schema in ('public', 'storage')
order by t.event_object_schema, t.event_object_table, t.trigger_name,
         t.event_manipulation;

-- 9. Storage bucket metadata only; no object names or file contents.
select id, name, public, file_size_limit, allowed_mime_types
from storage.buckets
order by id;

-- 10. Storage object policies.
select schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
from pg_policies
where schemaname = 'storage'
order by tablename, policyname;

-- 11. Aggregate-only active role assignments. No user identifiers.
select rd.role_key,
       sm.status as membership_status,
       count(*) as role_assignments,
       count(distinct mr.membership_id) as memberships
from public.membership_roles mr
join public.role_definitions rd on rd.id = mr.role_id
join public.school_memberships sm on sm.id = mr.membership_id
group by rd.role_key, sm.status
order by rd.role_key, sm.status;

-- 12. Aggregate-only legacy workflow counts.
select 'school_admin_appointments' as object_name, count(*)::bigint as row_count
from public.school_admin_appointments
union all
select 'school_admin_appointment_events', count(*)::bigint
from public.school_admin_appointment_events
union all
select 'section_roster_editors', count(*)::bigint
from public.section_roster_editors
union all
select 'roster_import_batches', count(*)::bigint
from public.roster_import_batches
union all
select 'roster_import_rows', count(*)::bigint
from public.roster_import_rows
union all
select 'roster_import_files', count(*)::bigint
from public.roster_import_files
union all
select 'roster_import_events', count(*)::bigint
from public.roster_import_events;
