-- Minimal stand-in for the parts of Supabase that the migrations rely on, for
-- running SQL tests on a throwaway plain PostgreSQL server (CI or local).
-- It is NOT Supabase: passing here does not prove behaviour on a hosted project.
-- Never run this against a Supabase database.
do $$ begin
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role nologin bypassrls; end if;
end $$;
create schema extensions; create extension pgcrypto schema extensions;
create schema auth;
create table auth.users (id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as $f$ select nullif(current_setting('request.jwt.claims', true)::json->>'sub','')::uuid $f$;
create function auth.role() returns text language sql stable as $f$ select current_setting('request.jwt.claims', true)::json->>'role' $f$;
create schema storage;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid default gen_random_uuid() primary key, bucket_id text, name text, owner uuid);
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable as $f$ select (string_to_array(name,'/'))[1:array_length(string_to_array(name,'/'),1)-1] $f$;
grant usage on schema public, auth, extensions, storage to anon, authenticated, service_role;
grant execute on all functions in schema auth, extensions to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
-- Present on the Supabase project but not created by any migration.
create function public.rls_auto_enable() returns event_trigger language plpgsql security definer set search_path = pg_catalog as $f$
declare c record; begin
  for c in select * from pg_event_trigger_ddl_commands() where command_tag in ('CREATE TABLE','CREATE TABLE AS','SELECT INTO') and object_type='table' and schema_name='public' loop
    execute format('alter table if exists %s enable row level security', c.object_identity);
  end loop;
end $f$;
create event trigger ensure_rls on ddl_command_end execute function public.rls_auto_enable();
