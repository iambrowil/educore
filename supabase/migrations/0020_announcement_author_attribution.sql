-- EduCore Migration 0020: Enforce Announcement Author Attribution
-- Database-side identity checks prevent clients from spoofing the recorded publisher.

begin;

create or replace function private.enforce_school_announcement_author()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_display_name text;
begin
  if auth.uid() is null or new.author_profile_id is distinct from auth.uid() then
    raise exception 'Announcement author must match the authenticated user.'
      using errcode = '42501';
  end if;

  select nullif(btrim(display_name), '')
    into v_display_name
  from public.profiles
  where id = auth.uid()
    and is_active = true;

  if v_display_name is null then
    raise exception 'An active profile with a display name is required to publish an announcement.'
      using errcode = '42501';
  end if;

  new.author_name := v_display_name;
  return new;
end;
$$;

drop trigger if exists trg_school_announcements_author
  on public.school_announcements;
create trigger trg_school_announcements_author
  before insert on public.school_announcements
  for each row execute function private.enforce_school_announcement_author();

drop policy if exists announcements_write_admin
  on public.school_announcements;
create policy announcements_write_admin
  on public.school_announcements for insert
  to authenticated
  with check (
    author_profile_id = auth.uid()
    and (
      private.has_permission(school_id, 'school.manage')
      or private.has_permission(school_id, 'academics.manage')
    )
  );

commit;
