-- EduCore Migration 0042: reviewable roster import drafts and explicit approval
-- Numbered 0042 so it cannot collide with migrations 0030-0041 on the PDF ECR
-- branch. It depends only on 0001-0029.
--
-- Design rules:
--   * Nothing here enrolls a learner except approve_roster_import().
--   * Clients get SELECT only. Every write goes through a SECURITY DEFINER RPC
--     so authorization, validation and the audit event cannot be skipped.
--   * Source text, source lines, uploaded files and events are immutable.
--   * The adviser roster grant is separate from every grading permission.

begin;

-- ---------------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------------
create table public.section_roster_editors (
  school_id   uuid not null references public.schools(id) on delete restrict,
  section_id  uuid not null,
  teacher_id  uuid not null,
  granted_by  uuid not null references public.profiles(id),
  granted_at  timestamptz not null default now(),
  primary key (school_id, section_id, teacher_id),
  foreign key (school_id, section_id) references public.sections(school_id, id) on delete cascade,
  foreign key (school_id, teacher_id) references public.teacher_profiles(school_id, id) on delete cascade
);

create table public.roster_import_batches (
  id              uuid primary key default gen_random_uuid(),
  school_id       uuid not null references public.schools(id) on delete restrict,
  school_year_id  uuid not null,
  grade_level_id  uuid not null,
  section_id      uuid not null,
  source_kind     text not null check (source_kind in ('paste', 'pdf')),
  name_format     text not null check (name_format in ('surname-first', 'given-first', 'columns')),
  parser_version  text not null check (char_length(parser_version) between 1 and 40),
  source_text     text not null check (char_length(source_text) between 1 and 100000),
  status          text not null default 'draft'
                  check (status in ('draft', 'submitted', 'approved', 'cancelled')),
  created_by      uuid not null references public.profiles(id),
  created_at      timestamptz not null default now(),
  submitted_by    uuid references public.profiles(id),
  submitted_at    timestamptz,
  approved_by     uuid references public.profiles(id),
  approved_at     timestamptz,
  unique (school_id, id),
  foreign key (school_id, section_id) references public.sections(school_id, id) on delete restrict
);

create index idx_roster_batches_section
  on public.roster_import_batches (school_id, section_id, created_at desc);

create table public.roster_import_rows (
  id                   uuid primary key default gen_random_uuid(),
  school_id            uuid not null,
  batch_id             uuid not null,
  line_number          integer not null check (line_number >= 1),
  source_line          text not null,
  parsed_original      jsonb not null,
  first_name           text not null default '',
  middle_name          text not null default '',
  last_name            text not null default '',
  suffix               text not null default '',
  student_number       text,
  warnings             text[] not null default '{}',
  name_confirmed       boolean not null default false,
  resolution           text not null default 'pending'
                       check (resolution in ('pending', 'create_new', 'use_existing', 'skip')),
  existing_student_id  uuid,
  match_override_reason text,
  enrolled_student_id  uuid,
  enrollment_id        uuid,
  version              integer not null default 1,
  unique (school_id, id),
  unique (batch_id, line_number),
  foreign key (school_id, batch_id) references public.roster_import_batches(school_id, id) on delete restrict,
  foreign key (school_id, existing_student_id) references public.student_profiles(school_id, id) on delete restrict
);

create table public.roster_import_files (
  id                uuid primary key default gen_random_uuid(),
  school_id         uuid not null,
  batch_id          uuid not null,
  storage_path      text not null unique,
  original_filename text not null check (char_length(btrim(original_filename)) between 1 and 180),
  file_size_bytes   integer not null check (file_size_bytes between 1 and 10485760),
  -- Computed by the uploading browser; the database cannot verify file bytes.
  client_sha256     text not null check (client_sha256 ~ '^[0-9a-f]{64}$'),
  uploaded_by       uuid not null references public.profiles(id),
  created_at        timestamptz not null default now(),
  foreign key (school_id, batch_id) references public.roster_import_batches(school_id, id) on delete restrict
);

create table public.roster_import_events (
  id          bigint generated always as identity primary key,
  school_id   uuid not null,
  batch_id    uuid not null,
  row_id      uuid,
  actor_id    uuid not null references public.profiles(id),
  action      text not null,
  old_values  jsonb,
  new_values  jsonb,
  reason      text,
  created_at  timestamptz not null default now(),
  foreign key (school_id, batch_id) references public.roster_import_batches(school_id, id) on delete restrict
);

create index idx_roster_events_batch on public.roster_import_events (batch_id, id);

create trigger trg_roster_events_immutable
  before update or delete on public.roster_import_events
  for each row execute function private.prevent_mutation();
create trigger trg_roster_files_immutable
  before update or delete on public.roster_import_files
  for each row execute function private.prevent_mutation();

-- ---------------------------------------------------------------------------
-- 2. Authorization helpers
-- ---------------------------------------------------------------------------
create or replace function private.can_edit_section_roster(p_school_id uuid, p_section_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, private, pg_temp
as $$
  select
    private.has_permission(p_school_id, 'academics.manage')
    or exists (
      select 1
      from public.section_roster_editors g
      join public.sections s
        on s.school_id = g.school_id and s.id = g.section_id
       -- A grant stops working as soon as the teacher is no longer the adviser.
       and s.adviser_teacher_id = g.teacher_id
      join public.teacher_profiles tp
        on tp.school_id = g.school_id and tp.id = g.teacher_id
       and tp.employment_status = 'active'
      join public.school_memberships sm
        on sm.school_id = tp.school_id and sm.id = tp.membership_id
       and sm.status = 'active'
       and sm.effective_from <= current_date
       and (sm.effective_to is null or sm.effective_to >= current_date)
      join public.profiles p
        on p.id = sm.profile_id and p.is_active
      where g.school_id = p_school_id
        and g.section_id = p_section_id
        and p.id = auth.uid()
    );
$$;

revoke all on function private.can_edit_section_roster(uuid, uuid) from public;
grant execute on function private.can_edit_section_roster(uuid, uuid) to authenticated, service_role;

create or replace function private.can_edit_roster_batch(p_school_id uuid, p_batch_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, private, pg_temp
as $$
  select exists (
    select 1 from public.roster_import_batches b
    where b.school_id = p_school_id and b.id = p_batch_id
      and private.can_edit_section_roster(b.school_id, b.section_id)
  );
$$;

revoke all on function private.can_edit_roster_batch(uuid, uuid) from public;
grant execute on function private.can_edit_roster_batch(uuid, uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. Row Level Security: read only for authorized editors, no direct writes
-- ---------------------------------------------------------------------------
alter table public.section_roster_editors enable row level security;
alter table public.roster_import_batches  enable row level security;
alter table public.roster_import_rows     enable row level security;
alter table public.roster_import_files    enable row level security;
alter table public.roster_import_events   enable row level security;

revoke all on public.section_roster_editors, public.roster_import_batches,
  public.roster_import_rows, public.roster_import_files, public.roster_import_events
  from anon, authenticated;
grant select on public.section_roster_editors, public.roster_import_batches,
  public.roster_import_rows, public.roster_import_files, public.roster_import_events
  to authenticated;

create policy section_roster_editors_select
  on public.section_roster_editors for select to authenticated
  using (private.can_edit_section_roster(school_id, section_id));
create policy roster_batches_select
  on public.roster_import_batches for select to authenticated
  using (private.can_edit_section_roster(school_id, section_id));
create policy roster_rows_select
  on public.roster_import_rows for select to authenticated
  using (private.can_edit_roster_batch(school_id, batch_id));
create policy roster_files_select
  on public.roster_import_files for select to authenticated
  using (private.can_edit_roster_batch(school_id, batch_id));
create policy roster_events_select
  on public.roster_import_events for select to authenticated
  using (
    private.can_edit_roster_batch(school_id, batch_id)
    or private.has_permission(school_id, 'audit.read')
  );

-- ---------------------------------------------------------------------------
-- 4. RPCs
-- ---------------------------------------------------------------------------
create or replace function public.set_section_roster_editor(
  p_school_id uuid, p_section_id uuid, p_allowed boolean
)
returns void
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_teacher_id uuid;
begin
  if auth.uid() is null or not private.has_permission(p_school_id, 'academics.manage') then
    raise exception 'You do not have permission to manage roster editors.' using errcode = '42501';
  end if;

  select adviser_teacher_id into v_teacher_id
  from public.sections where school_id = p_school_id and id = p_section_id
  for update;
  if not found then
    raise exception 'Section not found.' using errcode = '23514';
  end if;

  -- Always clear first so a former adviser never keeps a dormant grant.
  delete from public.section_roster_editors
  where school_id = p_school_id and section_id = p_section_id;

  if p_allowed then
    if v_teacher_id is null then
      raise exception 'Assign a section adviser before granting roster editing.' using errcode = '23514';
    end if;
    insert into public.section_roster_editors (school_id, section_id, teacher_id, granted_by)
    values (p_school_id, p_section_id, v_teacher_id, auth.uid());
  end if;

  insert into public.audit_logs (school_id, actor_profile_id, action_code, entity_table, entity_id, details_json)
  values (p_school_id, auth.uid(),
    case when p_allowed then 'roster_editor.granted' else 'roster_editor.revoked' end,
    'sections', p_section_id, jsonb_build_object('teacher_id', v_teacher_id));
end;
$$;

create or replace function public.my_roster_sections(p_school_id uuid)
returns setof uuid
language sql
stable
security definer
set search_path = public, private, pg_temp
as $$
  select s.id from public.sections s
  where s.school_id = p_school_id
    and s.status = 'active'
    and private.can_edit_section_roster(s.school_id, s.id);
$$;

create or replace function public.create_roster_import(
  p_school_id uuid,
  p_school_year_id uuid,
  p_grade_level_id uuid,
  p_section_id uuid,
  p_source_kind text,
  p_name_format text,
  p_parser_version text,
  p_source_text text,
  p_rows jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_batch_id uuid;
  v_lines text[];
  v_row jsonb;
  v_line integer;
begin
  if auth.uid() is null or not private.can_edit_section_roster(p_school_id, p_section_id) then
    raise exception 'You do not have permission to draft this section roster.' using errcode = '42501';
  end if;

  perform 1 from public.sections
  where school_id = p_school_id and id = p_section_id and status = 'active'
    and school_year_id = p_school_year_id and grade_level_id = p_grade_level_id;
  if not found then
    raise exception 'School year, grade level and section do not match an active section.'
      using errcode = '23514';
  end if;

  if p_rows is null or jsonb_typeof(p_rows) <> 'array'
     or jsonb_array_length(p_rows) not between 1 and 500 then
    raise exception 'A roster draft needs between 1 and 500 rows.' using errcode = '23514';
  end if;

  insert into public.roster_import_batches (
    school_id, school_year_id, grade_level_id, section_id,
    source_kind, name_format, parser_version, source_text, created_by
  ) values (
    p_school_id, p_school_year_id, p_grade_level_id, p_section_id,
    p_source_kind, p_name_format, p_parser_version, p_source_text, auth.uid()
  ) returning id into v_batch_id;

  v_lines := string_to_array(replace(p_source_text, E'\r', ''), E'\n');

  for v_row in select value from jsonb_array_elements(p_rows) loop
    v_line := (v_row ->> 'line_number')::integer;
    -- Evidence cannot be invented: each row must quote its own source line.
    if v_line is null or v_line < 1 or v_line > coalesce(array_length(v_lines, 1), 0)
       or replace(v_row ->> 'source_line', E'\r', '') is distinct from v_lines[v_line] then
      raise exception 'Row does not match source line %.', v_line using errcode = '23514';
    end if;

    insert into public.roster_import_rows (
      school_id, batch_id, line_number, source_line, parsed_original,
      first_name, middle_name, last_name, suffix, warnings
    ) values (
      p_school_id, v_batch_id, v_line, v_row ->> 'source_line', v_row,
      btrim(coalesce(v_row ->> 'first_name', '')),
      btrim(coalesce(v_row ->> 'middle_name', '')),
      btrim(coalesce(v_row ->> 'last_name', '')),
      btrim(coalesce(v_row ->> 'suffix', '')),
      coalesce(array(select jsonb_array_elements_text(v_row -> 'warnings')), '{}')
    );
  end loop;

  insert into public.roster_import_events (school_id, batch_id, actor_id, action, new_values)
  values (p_school_id, v_batch_id, auth.uid(), 'draft.created',
    jsonb_build_object('rows', jsonb_array_length(p_rows), 'source_kind', p_source_kind));

  return v_batch_id;
end;
$$;

create or replace function public.attach_roster_import_file(
  p_batch_id uuid, p_storage_path text, p_original_filename text,
  p_file_size_bytes integer, p_client_sha256 text
)
returns uuid
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_batch public.roster_import_batches%rowtype;
  v_file_id uuid;
begin
  select * into v_batch from public.roster_import_batches where id = p_batch_id for update;
  if not found or auth.uid() is null
     or not private.can_edit_section_roster(v_batch.school_id, v_batch.section_id) then
    raise exception 'Roster draft not available.' using errcode = '42501';
  end if;
  if v_batch.status <> 'draft' or v_batch.source_kind <> 'pdf' then
    raise exception 'Files can only be attached to a PDF draft.' using errcode = '23514';
  end if;
  if p_storage_path not like v_batch.school_id::text || '/' || v_batch.id::text || '/%'
     or not exists (
       select 1 from storage.objects
       where bucket_id = 'educore-rosters' and name = p_storage_path
     ) then
    raise exception 'Uploaded file was not found for this draft.' using errcode = '23514';
  end if;

  insert into public.roster_import_files (
    school_id, batch_id, storage_path, original_filename, file_size_bytes, client_sha256, uploaded_by
  ) values (
    v_batch.school_id, v_batch.id, p_storage_path, p_original_filename,
    p_file_size_bytes, p_client_sha256, auth.uid()
  ) returning id into v_file_id;

  insert into public.roster_import_events (school_id, batch_id, actor_id, action, new_values)
  values (v_batch.school_id, v_batch.id, auth.uid(), 'file.attached',
    jsonb_build_object('file_id', v_file_id, 'sha256', p_client_sha256));

  return v_file_id;
end;
$$;

create or replace function public.update_roster_import_row(
  p_row_id uuid,
  p_expected_version integer,
  p_first_name text,
  p_middle_name text,
  p_last_name text,
  p_suffix text,
  p_name_confirmed boolean,
  p_resolution text,
  p_student_number text default null,
  p_existing_student_id uuid default null,
  p_match_override_reason text default null
)
returns void
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_old public.roster_import_rows%rowtype;
  v_new public.roster_import_rows%rowtype;
  v_batch public.roster_import_batches%rowtype;
  v_batch_id uuid;
  v_admin boolean;
begin
  -- Lock order is always batch then row (approval does the same).
  select batch_id into v_batch_id from public.roster_import_rows where id = p_row_id;
  select * into v_batch from public.roster_import_batches where id = v_batch_id for update;
  if not found or auth.uid() is null
     or not private.can_edit_section_roster(v_batch.school_id, v_batch.section_id) then
    raise exception 'Roster row not available.' using errcode = '42501';
  end if;
  select * into v_old from public.roster_import_rows where id = p_row_id for update;

  v_admin := private.has_permission(v_batch.school_id, 'academics.manage');

  if v_batch.status not in ('draft', 'submitted') then
    raise exception 'This draft is closed.' using errcode = '23514';
  end if;
  if v_batch.status = 'submitted' and not v_admin then
    raise exception 'Submitted drafts can only be changed by an administrator.' using errcode = '42501';
  end if;
  if v_old.version <> p_expected_version then
    raise exception 'This row changed since you loaded it. Reload and try again.' using errcode = '40001';
  end if;

  -- Advisers correct names and skip rows. Matching a learner to a school
  -- identity and assigning student numbers stay with administrators.
  if not v_admin and (
       p_resolution not in ('pending', 'skip')
       or p_existing_student_id is not null
       or nullif(btrim(coalesce(p_student_number, '')), '') is not null
       or v_old.resolution in ('create_new', 'use_existing')
     ) then
    raise exception 'Only an administrator can resolve student identity.' using errcode = '42501';
  end if;

  if p_resolution = 'use_existing' and not exists (
       select 1 from public.student_profiles
       where school_id = v_batch.school_id and id = p_existing_student_id and status = 'active'
     ) then
    raise exception 'Choose an active student in this school.' using errcode = '23514';
  end if;

  update public.roster_import_rows set
    first_name = btrim(coalesce(p_first_name, '')),
    middle_name = btrim(coalesce(p_middle_name, '')),
    last_name = btrim(coalesce(p_last_name, '')),
    suffix = btrim(coalesce(p_suffix, '')),
    name_confirmed = coalesce(p_name_confirmed, false),
    resolution = p_resolution,
    student_number = case when p_resolution = 'create_new'
      then nullif(btrim(coalesce(p_student_number, '')), '') end,
    existing_student_id = case when p_resolution = 'use_existing' then p_existing_student_id end,
    match_override_reason = case when p_resolution = 'create_new'
      then nullif(btrim(coalesce(p_match_override_reason, '')), '') end,
    version = version + 1
  where id = p_row_id
  returning * into v_new;

  insert into public.roster_import_events (
    school_id, batch_id, row_id, actor_id, action, old_values, new_values, reason
  ) values (
    v_batch.school_id, v_batch.id, p_row_id, auth.uid(), 'row.corrected',
    to_jsonb(v_old) - 'parsed_original', to_jsonb(v_new) - 'parsed_original',
    v_new.match_override_reason
  );
end;
$$;

-- Possible duplicates. Advisers learn only that a match exists; identities are
-- returned to administrators alone.
create or replace function public.roster_import_matches(p_batch_id uuid)
returns table (
  row_id uuid, match_kind text, student_id uuid, student_number text, display_name text
)
language plpgsql
stable
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_batch public.roster_import_batches%rowtype;
  v_admin boolean;
begin
  select * into v_batch from public.roster_import_batches where id = p_batch_id;
  if not found or auth.uid() is null
     or not private.can_edit_section_roster(v_batch.school_id, v_batch.section_id) then
    raise exception 'Roster draft not available.' using errcode = '42501';
  end if;
  v_admin := private.has_permission(v_batch.school_id, 'academics.manage');

  return query
  select distinct r.id, 'school_record'::text,
    case when v_admin then s.id end,
    case when v_admin then s.student_number end,
    case when v_admin then concat_ws(' ', s.last_name || ',', s.first_name, s.middle_name, s.suffix) end
  from public.roster_import_rows r
  join public.student_profiles s
    on s.school_id = r.school_id
   and lower(btrim(s.last_name)) = lower(r.last_name)
   and lower(btrim(s.first_name)) = lower(r.first_name)
  where r.batch_id = v_batch.id and r.resolution <> 'skip'
  union all
  select r.id, 'within_draft'::text, null::uuid, null::text, null::text
  from public.roster_import_rows r
  where r.batch_id = v_batch.id and r.resolution <> 'skip'
    and exists (
      select 1 from public.roster_import_rows o
      where o.batch_id = r.batch_id and o.id <> r.id and o.resolution <> 'skip'
        and lower(o.last_name) = lower(r.last_name)
        and lower(o.first_name) = lower(r.first_name)
    );
end;
$$;

create or replace function public.submit_roster_import(p_batch_id uuid)
returns void
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_batch public.roster_import_batches%rowtype;
begin
  select * into v_batch from public.roster_import_batches where id = p_batch_id for update;
  if not found or auth.uid() is null
     or not private.can_edit_section_roster(v_batch.school_id, v_batch.section_id) then
    raise exception 'Roster draft not available.' using errcode = '42501';
  end if;
  if v_batch.status <> 'draft' then
    raise exception 'Only a draft can be submitted.' using errcode = '23514';
  end if;
  -- A PDF-derived roster is not eligible for review until its original source
  -- has been durably attached. Never allow a failed upload to become an
  -- approved enrollment batch with no retrievable source document.
  if v_batch.source_kind = 'pdf' and not exists (
    select 1 from public.roster_import_files f
    where f.school_id = v_batch.school_id and f.batch_id = v_batch.id
  ) then
    raise exception 'Attach the original roster PDF before submitting this draft.'
      using errcode = '23514';
  end if;
  if exists (
    select 1 from public.roster_import_rows
    where batch_id = p_batch_id and resolution <> 'skip'
      and (not name_confirmed or first_name = '' or last_name = '')
  ) then
    raise exception 'Confirm or skip every name before submitting.' using errcode = '23514';
  end if;

  update public.roster_import_batches
  set status = 'submitted', submitted_by = auth.uid(), submitted_at = now()
  where id = p_batch_id;
  insert into public.roster_import_events (school_id, batch_id, actor_id, action)
  values (v_batch.school_id, p_batch_id, auth.uid(), 'draft.submitted');
end;
$$;

create or replace function public.cancel_roster_import(p_batch_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_batch public.roster_import_batches%rowtype;
begin
  select * into v_batch from public.roster_import_batches where id = p_batch_id for update;
  if not found or auth.uid() is null
     or not private.can_edit_section_roster(v_batch.school_id, v_batch.section_id) then
    raise exception 'Roster draft not available.' using errcode = '42501';
  end if;
  if not (v_batch.status = 'draft'
          or (v_batch.status = 'submitted'
              and private.has_permission(v_batch.school_id, 'academics.manage'))) then
    raise exception 'This draft cannot be cancelled.' using errcode = '23514';
  end if;
  if nullif(btrim(coalesce(p_reason, '')), '') is null then
    raise exception 'A cancellation reason is required.' using errcode = '23514';
  end if;

  update public.roster_import_batches set status = 'cancelled' where id = p_batch_id;
  insert into public.roster_import_events (school_id, batch_id, actor_id, action, reason)
  values (v_batch.school_id, p_batch_id, auth.uid(), 'draft.cancelled', btrim(p_reason));
end;
$$;

-- The only path that enrolls. All rows succeed or nothing is written.
create or replace function public.approve_roster_import(p_batch_id uuid)
returns integer
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_batch public.roster_import_batches%rowtype;
  v_section public.sections%rowtype;
  v_row public.roster_import_rows%rowtype;
  v_student_id uuid;
  v_enrollment_id uuid;
  v_current_section uuid;
  v_active_count integer;
  v_added integer := 0;
begin
  select * into v_batch from public.roster_import_batches where id = p_batch_id for update;
  if not found or auth.uid() is null
     or not private.has_permission(v_batch.school_id, 'academics.manage') then
    raise exception 'You do not have permission to approve this roster.' using errcode = '42501';
  end if;
  if v_batch.status <> 'submitted' then
    raise exception 'Only a submitted draft can be approved.' using errcode = '23514';
  end if;
  -- Defense in depth: re-check the immutable source at the final write boundary.
  if v_batch.source_kind = 'pdf' and not exists (
    select 1 from public.roster_import_files f
    where f.school_id = v_batch.school_id and f.batch_id = v_batch.id
  ) then
    raise exception 'The original roster PDF is missing; this batch cannot be approved.'
      using errcode = '23514';
  end if;

  select * into v_section from public.sections
  where school_id = v_batch.school_id and id = v_batch.section_id and status = 'active'
    and school_year_id = v_batch.school_year_id and grade_level_id = v_batch.grade_level_id
  for update;
  if not found then
    raise exception 'The section changed since this draft was made.' using errcode = '23514';
  end if;

  for v_row in
    select * from public.roster_import_rows where batch_id = p_batch_id
    order by line_number for update
  loop
    continue when v_row.resolution = 'skip';

    if v_row.resolution = 'pending' or not v_row.name_confirmed
       or v_row.first_name = '' or v_row.last_name = '' then
      raise exception 'Line %: resolve and confirm the row first.', v_row.line_number
        using errcode = '23514';
    end if;

    if v_row.resolution = 'create_new' then
      if v_row.student_number is null then
        raise exception 'Line %: a student number is required.', v_row.line_number using errcode = '23514';
      end if;
      -- A same-name learner already on file (or added earlier in this loop)
      -- needs a written reason before a second identity is created.
      if v_row.match_override_reason is null and exists (
        select 1 from public.student_profiles s
        where s.school_id = v_batch.school_id
          and lower(btrim(s.last_name)) = lower(v_row.last_name)
          and lower(btrim(s.first_name)) = lower(v_row.first_name)
      ) then
        raise exception 'Line %: possible duplicate. Use the existing student or give a reason.',
          v_row.line_number using errcode = '23505';
      end if;
      -- unique(school_id, student_number) rejects clashes and rolls back all.
      insert into public.student_profiles (
        school_id, student_number, first_name, middle_name, last_name, suffix
      ) values (
        v_batch.school_id, v_row.student_number, v_row.first_name,
        nullif(v_row.middle_name, ''), v_row.last_name, nullif(v_row.suffix, '')
      ) returning id into v_student_id;
    else
      -- Existing identity: names on the learner record are NOT overwritten.
      select id into v_student_id from public.student_profiles
      where school_id = v_batch.school_id and id = v_row.existing_student_id and status = 'active';
      if not found then
        raise exception 'Line %: the selected student is no longer active.', v_row.line_number
          using errcode = '23514';
      end if;
    end if;

    select section_id, id into v_current_section, v_enrollment_id
    from public.student_section_enrollments
    where school_id = v_batch.school_id and student_id = v_student_id
      and school_year_id = v_batch.school_year_id and enrollment_status = 'active';

    if found and v_current_section <> v_batch.section_id then
      raise exception 'Line %: student is in another section. Use the transfer workflow, then skip this row.',
        v_row.line_number using errcode = '23505';
    elsif not found then
      select count(*) into v_active_count from public.student_section_enrollments
      where school_id = v_batch.school_id and section_id = v_batch.section_id
        and school_year_id = v_batch.school_year_id and enrollment_status = 'active';
      if v_section.capacity is not null and v_active_count >= v_section.capacity then
        raise exception 'Section capacity would be exceeded.' using errcode = '23514';
      end if;
      insert into public.student_section_enrollments (
        school_id, student_id, school_year_id, section_id, enrollment_status
      ) values (
        v_batch.school_id, v_student_id, v_batch.school_year_id, v_batch.section_id, 'active'
      ) returning id into v_enrollment_id;
      v_added := v_added + 1;
    end if;

    update public.roster_import_rows
    set enrolled_student_id = v_student_id, enrollment_id = v_enrollment_id
    where id = v_row.id;

    insert into public.roster_import_events (school_id, batch_id, row_id, actor_id, action, new_values)
    values (v_batch.school_id, p_batch_id, v_row.id, auth.uid(), 'row.approved',
      jsonb_build_object('student_id', v_student_id, 'enrollment_id', v_enrollment_id));
  end loop;

  update public.roster_import_batches
  set status = 'approved', approved_by = auth.uid(), approved_at = now()
  where id = p_batch_id;
  insert into public.roster_import_events (school_id, batch_id, actor_id, action, new_values)
  values (v_batch.school_id, p_batch_id, auth.uid(), 'draft.approved',
    jsonb_build_object('new_enrollments', v_added));

  return v_added;
end;
$$;

do $$
declare
  v_sig text;
begin
  foreach v_sig in array array[
    'public.set_section_roster_editor(uuid, uuid, boolean)',
    'public.my_roster_sections(uuid)',
    'public.create_roster_import(uuid, uuid, uuid, uuid, text, text, text, text, jsonb)',
    'public.attach_roster_import_file(uuid, text, text, integer, text)',
    'public.update_roster_import_row(uuid, integer, text, text, text, text, boolean, text, text, uuid, text)',
    'public.roster_import_matches(uuid)',
    'public.submit_roster_import(uuid)',
    'public.cancel_roster_import(uuid, text)',
    'public.approve_roster_import(uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon', v_sig);
    execute format('grant execute on function %s to authenticated', v_sig);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Private, append-only storage for uploaded roster PDFs
-- Path: <school_id>/<batch_id>/<filename>.pdf
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('educore-rosters', 'educore-rosters', false, 10485760, array['application/pdf']::text[])
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create or replace function private.can_access_roster_object(p_name text)
returns boolean
language sql
stable
security definer
set search_path = public, private, pg_temp
as $$
  select exists (
    select 1 from public.roster_import_batches b
    where b.school_id::text = split_part(p_name, '/', 1)
      and b.id::text = split_part(p_name, '/', 2)
      and private.can_edit_section_roster(b.school_id, b.section_id)
  );
$$;

revoke all on function private.can_access_roster_object(text) from public;
grant execute on function private.can_access_roster_object(text) to authenticated, service_role;

create policy educore_rosters_storage_select
  on storage.objects for select to authenticated
  using (bucket_id = 'educore-rosters' and private.can_access_roster_object(name));
create policy educore_rosters_storage_insert
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'educore-rosters'
    and private.can_access_roster_object(name)
    -- Sources can only be added while the PDF draft is still being prepared.
    and exists (
      select 1 from public.roster_import_batches b
      where b.id::text = split_part(name, '/', 2)
        and b.status = 'draft' and b.source_kind = 'pdf'
    )
  );
-- No UPDATE or DELETE policies: uploaded sources are immutable to app users.

commit;
