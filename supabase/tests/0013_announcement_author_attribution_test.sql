-- EduCore Integrity Test 0013: Announcement Author Attribution
-- Run AFTER Migration 0020 on a dedicated non-production Supabase project.

begin;

do $$
declare
  v_function text;
  v_policy_expression text;
  v_trigger boolean;
begin
  select pg_get_functiondef('private.enforce_school_announcement_author()'::regprocedure)
    into v_function;

  if position('new.author_profile_id is distinct from auth.uid()' in v_function) = 0
     or position('new.author_name := v_display_name' in v_function) = 0
     or position('is_active = true' in v_function) = 0 then
    raise exception 'FAIL: announcement author identity and canonical display name are not enforced.';
  end if;

  select with_check
    into v_policy_expression
  from pg_policies
  where schemaname = 'public'
    and tablename = 'school_announcements'
    and policyname = 'announcements_write_admin';

  if v_policy_expression is null
     or position('author_profile_id = auth.uid()' in v_policy_expression) = 0
     or position('school.manage' in v_policy_expression) = 0
     or position('academics.manage' in v_policy_expression) = 0 then
    raise exception 'FAIL: announcement insert policy does not bind author identity and school permissions.';
  end if;

  select exists (
    select 1 from pg_trigger
    where tgname = 'trg_school_announcements_author'
      and tgrelid = 'public.school_announcements'::regclass
      and not tgisinternal
  ) into v_trigger;

  if not v_trigger then
    raise exception 'FAIL: announcement author trigger is missing.';
  end if;

  raise notice 'PASS: announcement inserts require the authenticated publisher and derive the displayed author from the active profile.';
end;
$$;

rollback;
