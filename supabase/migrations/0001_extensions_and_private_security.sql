-- EduCore Migration 0001: Extensions & Private Security Schema
-- Phase 1B — Foundation helpers for multi-tenant isolation, timestamps, and immutability.
-- Apply first before any entity table migrations.

-- 1. Cryptographic utilities (provides gen_random_uuid() and hashing helpers).
create extension if not exists pgcrypto;

-- 2. Private schema for internal RLS helper functions.
-- Keeping helpers outside "public" ensures PostgREST does not expose them as public RPC endpoints.
create schema if not exists private;

revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

-- 3. Automatically keep updated_at synchronized on mutable tables.
create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at := timezone('utc', now());
  return new;
end;
$$;

-- 4. Reusable immutability guard for append-only logs, snapshots, and locked records.
create or replace function private.prevent_mutation()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  raise exception 'Records in %.% are immutable and cannot be modified or deleted.',
    tg_table_schema,
    tg_table_name
    using errcode = '23514';
end;
$$;

-- 5. Keep school_id immutable after row creation on tenant-owned tables.
-- Prevents moving an existing record from one school tenant to another.
create or replace function private.prevent_school_id_change()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.school_id is distinct from old.school_id then
    raise exception 'school_id is immutable once a record is created.'
      using errcode = '23514';
  end if;
  return new;
end;
$$;
