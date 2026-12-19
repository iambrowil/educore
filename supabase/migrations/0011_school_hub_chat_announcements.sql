-- EduCore Migration 0011: School Hub (Announcements, Chat), Branding & Report Format
-- Adds multi-tenant school announcements, internal staff chat, and admin-configured
-- report format metadata (header, signatories, logo path) for PDF/Excel exports.

begin;

create table if not exists public.school_announcements (
  id                uuid primary key default gen_random_uuid(),
  school_id         uuid not null references public.schools(id) on delete restrict,
  author_profile_id uuid references public.profiles(id) on delete set null,
  author_name       text not null check (char_length(btrim(author_name)) between 1 and 120),
  title             text not null check (char_length(btrim(title)) between 2 and 160),
  body              text not null check (char_length(btrim(body)) between 1 and 4000),
  is_pinned         boolean not null default false,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create index if not exists idx_school_announcements_school_time
  on public.school_announcements (school_id, is_pinned desc, created_at desc);

create table if not exists public.school_chat_messages (
  id                uuid primary key default gen_random_uuid(),
  school_id         uuid not null references public.schools(id) on delete restrict,
  channel           text not null default 'general' check (
    channel in ('general', 'academics', 'announcements')
  ),
  sender_profile_id uuid references public.profiles(id) on delete set null,
  sender_name       text not null check (char_length(btrim(sender_name)) between 1 and 120),
  sender_role       text not null default 'Staff',
  body              text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at        timestamptz not null default now()
);

create index if not exists idx_school_chat_messages_channel
  on public.school_chat_messages (school_id, channel, created_at asc);

create table if not exists public.school_report_formats (
  id                uuid primary key default gen_random_uuid(),
  school_id         uuid not null references public.schools(id) on delete restrict,
  header_line_1     text not null default 'Republic of the Philippines',
  header_line_2     text not null default 'Department of Education',
  division_line     text not null default '',
  school_name       text not null default '',
  school_id_code    text not null default '',
  report_title      text not null default 'Initial Grading Report',
  signatory_1_name  text not null default '',
  signatory_1_title text not null default 'Subject Teacher',
  signatory_2_name  text not null default '',
  signatory_2_title text not null default 'School Principal',
  footer_note       text not null default '',
  logo_storage_path text,
  updated_by        uuid references public.profiles(id) on delete set null,
  updated_at        timestamptz not null default now(),
  unique (school_id)
);

alter table public.school_announcements enable row level security;
alter table public.school_chat_messages enable row level security;
alter table public.school_report_formats enable row level security;

create policy announcements_select_member
  on public.school_announcements for select
  to authenticated
  using (private.has_school_membership(school_id));

create policy announcements_write_admin
  on public.school_announcements for insert
  to authenticated
  with check (
    private.has_permission(school_id, 'school.manage')
    or private.has_permission(school_id, 'academics.manage')
  );

create policy chat_select_member
  on public.school_chat_messages for select
  to authenticated
  using (private.has_school_membership(school_id));

create policy chat_insert_member
  on public.school_chat_messages for insert
  to authenticated
  with check (
    sender_profile_id = auth.uid()
    and private.has_school_membership(school_id)
  );

create policy report_formats_select_member
  on public.school_report_formats for select
  to authenticated
  using (private.has_school_membership(school_id));

create policy report_formats_write_admin
  on public.school_report_formats for all
  to authenticated
  using (private.has_permission(school_id, 'school.manage'))
  with check (private.has_permission(school_id, 'school.manage'));

commit;
