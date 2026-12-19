-- EduCore Migration 0007: Excel Template Lab & Private Storage Policies
-- Phase 3 — Metadata tables, immutable upload versions, read-only inspection results,
-- and private Supabase Storage bucket isolation for .xlsx grading templates.
--
-- Pre-flight check: Confirm Migrations 0001–0006 are applied before running this file.
-- Important:
--   - Uploaded workbooks are structural inputs ONLY; macros/formulas are never executed.
--   - Storage bucket "educore-templates" is strictly PRIVATE (public = false).
--   - All paths follow "<school_id>/<template_id>/<version_id>/<sanitized_filename>.xlsx".
--   - Every table enforces school_id tenant isolation and deny-by-default RLS.

begin;

-- ---------------------------------------------------------------------------
-- 1. Template Registry (School-Scoped Master Record)
-- ---------------------------------------------------------------------------
create table if not exists public.excel_templates (
  id                  uuid primary key default gen_random_uuid(),
  school_id           uuid not null references public.schools(id) on delete restrict,
  template_code       text not null check (char_length(btrim(template_code)) between 2 and 48),
  title               text not null check (char_length(btrim(title)) between 2 and 120),
  description         text not null default '',
  assessment_approach text not null default 'hybrid' check (
    assessment_approach in ('numerical', 'descriptive', 'rubric', 'competency', 'hybrid')
  ),
  status              text not null default 'active' check (status in ('active', 'archived')),
  created_by          uuid references public.profiles(id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (school_id, id),
  unique (school_id, template_code)
);

drop trigger if exists trg_excel_templates_updated_at on public.excel_templates;
create trigger trg_excel_templates_updated_at
  before update on public.excel_templates
  for each row execute function private.set_updated_at();

drop trigger if exists trg_excel_templates_lock_school on public.excel_templates;
create trigger trg_excel_templates_lock_school
  before update on public.excel_templates
  for each row execute function private.prevent_school_id_change();

create index if not exists idx_excel_templates_school_status
  on public.excel_templates (school_id, status);

-- ---------------------------------------------------------------------------
-- 2. Immutable Template Versions (Uploaded .xlsx File Record + Checksum)
-- ---------------------------------------------------------------------------
create table if not exists public.excel_template_versions (
  id                uuid primary key default gen_random_uuid(),
  school_id         uuid not null references public.schools(id) on delete restrict,
  template_id       uuid not null,
  version_number    integer not null check (version_number >= 1),
  original_filename text not null check (char_length(btrim(original_filename)) between 1 and 180),
  storage_bucket    text not null default 'educore-templates' check (storage_bucket = 'educore-templates'),
  storage_path      text not null check (char_length(btrim(storage_path)) between 5 and 300),
  mime_type         text not null check (
    mime_type = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  ),
  file_size_bytes   integer not null check (file_size_bytes > 0 and file_size_bytes <= 10485760),
  sha256_checksum   text not null check (sha256_checksum ~ '^[0-9a-f]{64}$'),
  inspection_status text not null default 'pending' check (
    inspection_status in ('pending', 'inspected', 'rejected', 'failed')
  ),
  macro_detected    boolean not null default false,
  external_links_detected boolean not null default false,
  sheet_count       integer not null default 0 check (sheet_count >= 0),
  formula_count     integer not null default 0 check (formula_count >= 0),
  warning_count     integer not null default 0 check (warning_count >= 0),
  uploaded_by       uuid references public.profiles(id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (school_id, id),
  unique (school_id, template_id, version_number),
  unique (storage_bucket, storage_path),
  foreign key (school_id, template_id)
    references public.excel_templates(school_id, id) on delete restrict
);

drop trigger if exists trg_excel_template_versions_updated_at on public.excel_template_versions;
create trigger trg_excel_template_versions_updated_at
  before update on public.excel_template_versions
  for each row execute function private.set_updated_at();

drop trigger if exists trg_excel_template_versions_lock_school on public.excel_template_versions;
create trigger trg_excel_template_versions_lock_school
  before update on public.excel_template_versions
  for each row execute function private.prevent_school_id_change();

-- Uploaded file identity and checksum must remain immutable after insert.
create or replace function private.protect_template_version_identity()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.template_id is distinct from old.template_id
     or new.version_number is distinct from old.version_number
     or new.original_filename is distinct from old.original_filename
     or new.storage_bucket is distinct from old.storage_bucket
     or new.storage_path is distinct from old.storage_path
     or new.mime_type is distinct from old.mime_type
     or new.file_size_bytes is distinct from old.file_size_bytes
     or new.sha256_checksum is distinct from old.sha256_checksum
     or new.uploaded_by is distinct from old.uploaded_by then
    raise exception 'Uploaded template version file metadata and checksum are immutable. Upload a new version instead.'
      using errcode = '22000';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_excel_template_versions_immutable_file on public.excel_template_versions;
create trigger trg_excel_template_versions_immutable_file
  before update on public.excel_template_versions
  for each row execute function private.protect_template_version_identity();

create index if not exists idx_excel_template_versions_lookup
  on public.excel_template_versions (school_id, template_id, version_number desc);

create index if not exists idx_excel_template_versions_checksum
  on public.excel_template_versions (school_id, sha256_checksum);

-- ---------------------------------------------------------------------------
-- 3. Inspected Worksheets (Read-Only Structural Snapshot)
-- ---------------------------------------------------------------------------
create table if not exists public.excel_template_sheets (
  id                  uuid primary key default gen_random_uuid(),
  school_id           uuid not null references public.schools(id) on delete restrict,
  template_version_id uuid not null,
  sheet_index         integer not null check (sheet_index >= 0),
  sheet_name          text not null check (char_length(btrim(sheet_name)) between 1 and 120),
  visibility          text not null default 'visible' check (
    visibility in ('visible', 'hidden', 'veryHidden')
  ),
  row_count           integer not null default 0 check (row_count >= 0),
  column_count        integer not null default 0 check (column_count >= 0),
  merged_cell_count   integer not null default 0 check (merged_cell_count >= 0),
  formula_cell_count  integer not null default 0 check (formula_cell_count >= 0),
  header_candidates   jsonb not null default '[]'::jsonb,
  formula_samples     jsonb not null default '[]'::jsonb,
  created_at          timestamptz not null default now(),
  unique (school_id, id),
  unique (school_id, template_version_id, sheet_index),
  foreign key (school_id, template_version_id)
    references public.excel_template_versions(school_id, id) on delete cascade
);

drop trigger if exists trg_excel_template_sheets_lock_school on public.excel_template_sheets;
create trigger trg_excel_template_sheets_lock_school
  before update on public.excel_template_sheets
  for each row execute function private.prevent_school_id_change();

create index if not exists idx_excel_template_sheets_version
  on public.excel_template_sheets (school_id, template_version_id, sheet_index);

-- ---------------------------------------------------------------------------
-- 4. Inspection Findings & Structural Warnings
-- ---------------------------------------------------------------------------
create table if not exists public.excel_template_findings (
  id                  uuid primary key default gen_random_uuid(),
  school_id           uuid not null references public.schools(id) on delete restrict,
  template_version_id uuid not null,
  sheet_id            uuid,
  severity            text not null check (severity in ('info', 'warning', 'blocker')),
  code                text not null check (char_length(btrim(code)) between 2 and 64),
  message             text not null check (char_length(btrim(message)) between 2 and 500),
  cell_ref            text,
  created_at          timestamptz not null default now(),
  foreign key (school_id, template_version_id)
    references public.excel_template_versions(school_id, id) on delete cascade,
  foreign key (school_id, sheet_id)
    references public.excel_template_sheets(school_id, id) on delete cascade
);

-- Guard against nullable sheet_id cross-version mismatch (PostgreSQL MATCH SIMPLE note).
create or replace function private.validate_template_finding_sheet()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_sheet_version uuid;
begin
  if new.sheet_id is not null then
    select template_version_id into v_sheet_version
    from public.excel_template_sheets
    where school_id = new.school_id
      and id = new.sheet_id;

    if v_sheet_version is null or v_sheet_version <> new.template_version_id then
      raise exception 'Finding sheet_id must belong to the same school and template version.'
        using errcode = '23503';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_excel_template_findings_validate_sheet on public.excel_template_findings;
create trigger trg_excel_template_findings_validate_sheet
  before insert or update on public.excel_template_findings
  for each row execute function private.validate_template_finding_sheet();

create index if not exists idx_excel_template_findings_version
  on public.excel_template_findings (school_id, template_version_id, severity);

-- ---------------------------------------------------------------------------
-- 5. Enable Row Level Security (Deny-by-default for non-template roles)
-- ---------------------------------------------------------------------------
alter table public.excel_templates enable row level security;
alter table public.excel_template_versions enable row level security;
alter table public.excel_template_sheets enable row level security;
alter table public.excel_template_findings enable row level security;

-- Read allowed only to authorized template/policy reviewers inside the school.
create policy excel_templates_select_authorized
  on public.excel_templates for select
  to authenticated
  using (
    private.has_permission(school_id, 'templates.manage')
    or private.has_permission(school_id, 'grading.approve')
    or private.has_permission(school_id, 'policies.read')
  );

create policy excel_templates_insert_manage
  on public.excel_templates for insert
  to authenticated
  with check (private.has_permission(school_id, 'templates.manage'));

create policy excel_templates_update_manage
  on public.excel_templates for update
  to authenticated
  using (private.has_permission(school_id, 'templates.manage'))
  with check (private.has_permission(school_id, 'templates.manage'));

create policy excel_template_versions_select_authorized
  on public.excel_template_versions for select
  to authenticated
  using (
    private.has_permission(school_id, 'templates.manage')
    or private.has_permission(school_id, 'grading.approve')
    or private.has_permission(school_id, 'policies.read')
  );

create policy excel_template_versions_insert_manage
  on public.excel_template_versions for insert
  to authenticated
  with check (private.has_permission(school_id, 'templates.manage'));

create policy excel_template_versions_update_manage
  on public.excel_template_versions for update
  to authenticated
  using (private.has_permission(school_id, 'templates.manage'))
  with check (private.has_permission(school_id, 'templates.manage'));

create policy excel_template_sheets_select_authorized
  on public.excel_template_sheets for select
  to authenticated
  using (
    private.has_permission(school_id, 'templates.manage')
    or private.has_permission(school_id, 'grading.approve')
    or private.has_permission(school_id, 'policies.read')
  );

create policy excel_template_sheets_insert_manage
  on public.excel_template_sheets for insert
  to authenticated
  with check (private.has_permission(school_id, 'templates.manage'));

create policy excel_template_findings_select_authorized
  on public.excel_template_findings for select
  to authenticated
  using (
    private.has_permission(school_id, 'templates.manage')
    or private.has_permission(school_id, 'grading.approve')
    or private.has_permission(school_id, 'policies.read')
  );

create policy excel_template_findings_insert_manage
  on public.excel_template_findings for insert
  to authenticated
  with check (private.has_permission(school_id, 'templates.manage'));

-- ---------------------------------------------------------------------------
-- 6. Private Storage Bucket & School-Scoped Policies (educore-templates)
-- ---------------------------------------------------------------------------
-- Safe UUID parser for storage object path prefix "<school_id>/...".
create or replace function private.storage_path_school_id(p_object_name text)
returns uuid
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  v_segment text;
begin
  v_segment := split_part(coalesce(p_object_name, ''), '/', 1);
  if v_segment ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return v_segment::uuid;
  end if;
  return null;
end;
$$;

revoke all on function private.storage_path_school_id(text) from public;
grant execute on function private.storage_path_school_id(text) to authenticated, service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'educore-templates',
  'educore-templates',
  false,
  10485760,
  array['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']::text[]
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists educore_templates_storage_select on storage.objects;
create policy educore_templates_storage_select
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'educore-templates'
    and private.storage_path_school_id(name) is not null
    and (
      private.has_permission(private.storage_path_school_id(name), 'templates.manage')
      or private.has_permission(private.storage_path_school_id(name), 'grading.approve')
      or private.has_permission(private.storage_path_school_id(name), 'policies.read')
    )
  );

drop policy if exists educore_templates_storage_insert on storage.objects;
create policy educore_templates_storage_insert
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'educore-templates'
    and private.storage_path_school_id(name) is not null
    and private.has_permission(private.storage_path_school_id(name), 'templates.manage')
  );

-- No UPDATE/DELETE policies granted on educore-templates objects so uploaded
-- versions remain append-only / immutable for regular authenticated users.

commit;
