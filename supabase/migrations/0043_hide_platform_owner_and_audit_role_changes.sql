-- EduCore Migration 0043: tenant/role audit follow-up.
-- See docs/database-security-and-tenant-isolation-audit.md. Additive; no data is changed.
--   1. School users cannot see or change the platform owner's membership, roles or profile.
--   2. A user cannot give their own membership a role that carries a protected permission.
--   3. Only a platform super admin can change schools.status.
--   4. Membership, role-assignment and school-control changes are written to audit_logs.
-- Numbered 0043 because 0034-0041 (ECR port) and 0042 (roster intake) are taken on other branches.
-- Rollback: drop the three restrictive policies and the trg_*_0043 triggers.

begin;

create or replace function private.is_platform_membership(p_membership_id uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.membership_roles mr
    join public.role_definitions rd on rd.id = mr.role_id
    where mr.membership_id = p_membership_id and rd.is_platform_role
  );
$$;

create or replace function private.is_platform_profile(p_profile_id uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.school_memberships sm
    where sm.profile_id = p_profile_id and private.is_platform_membership(sm.id)
  );
$$;

revoke all on function private.is_platform_membership(uuid), private.is_platform_profile(uuid) from public, anon;
grant execute on function private.is_platform_membership(uuid), private.is_platform_profile(uuid) to authenticated;

drop policy if exists hide_platform_memberships on public.school_memberships;
create policy hide_platform_memberships on public.school_memberships as restrictive
  for select to authenticated
  using (profile_id = auth.uid() or private.is_super_admin() or not private.is_platform_membership(id));

drop policy if exists hide_platform_role_assignments on public.membership_roles;
create policy hide_platform_role_assignments on public.membership_roles as restrictive
  for select to authenticated
  using (private.is_super_admin() or not private.is_platform_membership(membership_id)
    or exists (select 1 from public.school_memberships sm
               where sm.id = membership_id and sm.profile_id = auth.uid()));

drop policy if exists hide_platform_profiles on public.profiles;
create policy hide_platform_profiles on public.profiles as restrictive
  for select to authenticated
  using (id = auth.uid() or private.is_super_admin() or not private.is_platform_profile(id));

-- Belt and braces for writes; auth.uid() is null for owner/service maintenance.
create or replace function private.guard_platform_membership()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is not null and not private.is_super_admin()
     and private.is_platform_membership(old.id) then
    raise exception 'This membership cannot be changed by a school account.' using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

create or replace function private.guard_self_protected_role()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.is_active and auth.uid() is not null and not private.is_super_admin()
     and exists (select 1 from public.school_memberships sm
                 where sm.id = new.membership_id and sm.profile_id = auth.uid())
     and exists (select 1 from public.role_permissions rp
                 join public.permissions p on p.code = rp.permission_code
                 where rp.role_id = new.role_id and p.is_protected) then
    raise exception 'You cannot give yourself a role with protected permissions. Another authorized administrator must do it.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

create or replace function private.guard_school_status()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.status is distinct from old.status
     and auth.uid() is not null and not private.is_super_admin() then
    raise exception 'Only the platform owner can change a school status.' using errcode = '42501';
  end if;
  return new;
end;
$$;

create or replace function private.audit_access_change()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_old jsonb := case when tg_op = 'INSERT' then null else to_jsonb(old) end;
  v_new jsonb := case when tg_op = 'DELETE' then null else to_jsonb(new) end;
  v_row jsonb := coalesce(v_new, v_old);
  v_keys text[] := array['profile_id','membership_id','role_id','status','is_active',
                         'effective_from','effective_to','require_dual_approval'];
  v_before jsonb;
  v_after jsonb;
begin
  select jsonb_object_agg(k, v_old -> k) into v_before from unnest(v_keys) k where v_old ? k;
  select jsonb_object_agg(k, v_new -> k) into v_after from unnest(v_keys) k where v_new ? k;
  if tg_op = 'UPDATE' and v_before is not distinct from v_after then
    return new;
  end if;

  insert into public.audit_logs (school_id, actor_profile_id, action_code, entity_table, entity_id, details_json)
  values (
    coalesce(v_row ->> 'school_id', v_row ->> 'id')::uuid,
    (select p.id from public.profiles p where p.id = auth.uid()),
    tg_table_name || '.' || lower(tg_op),
    tg_table_name,
    (v_row ->> 'id')::uuid,
    jsonb_build_object('before', v_before, 'after', v_after)
  );
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

revoke all on function private.guard_platform_membership(), private.guard_self_protected_role(),
  private.guard_school_status(), private.audit_access_change() from public, anon, authenticated;

create trigger trg_guard_platform_membership_0043 before update or delete on public.school_memberships
  for each row execute function private.guard_platform_membership();
create trigger trg_guard_self_protected_role_0043 before insert or update on public.membership_roles
  for each row execute function private.guard_self_protected_role();
create trigger trg_guard_school_status_0043 before update on public.schools
  for each row execute function private.guard_school_status();
create trigger trg_audit_memberships_0043 after insert or update or delete on public.school_memberships
  for each row execute function private.audit_access_change();
create trigger trg_audit_membership_roles_0043 after insert or update or delete on public.membership_roles
  for each row execute function private.audit_access_change();
create trigger trg_audit_schools_0043 after update on public.schools
  for each row execute function private.audit_access_change();

commit;
