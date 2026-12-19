-- EduCore Migration 0003: Private RLS Helpers & Identity Policies
-- Phase 1B — Enforces multi-tenant isolation on all Migration 0002 tables.
--
-- Note: Future helpers private.is_assigned_teacher() and private.is_section_adviser()
-- will be added in Migration 0006 alongside class_offerings and sections.
--
-- Security design note:
--   1. Helper functions live in the "private" schema and pin search_path = public, pg_temp.
--   2. We use ENABLE ROW LEVEL SECURITY (without FORCE) on helper-queried tables so
--      the SECURITY DEFINER owner can evaluate membership checks without infinite recursion,
--      while all API roles (anon, authenticated) strictly pass through RLS policies.

-- ---------------------------------------------------------------------------
-- 1. Private Authorization Helper Functions
-- ---------------------------------------------------------------------------
create or replace function private.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.profiles p
    join public.school_memberships sm
      on sm.profile_id = p.id
    join public.membership_roles mr
      on mr.school_id = sm.school_id
     and mr.membership_id = sm.id
    join public.role_definitions rd
      on rd.id = mr.role_id
    where p.id = auth.uid()
      and p.is_active = true
      and sm.status = 'active'
      and sm.effective_from <= current_date
      and (sm.effective_to is null or sm.effective_to >= current_date)
      and mr.is_active = true
      and mr.effective_from <= current_date
      and (mr.effective_to is null or mr.effective_to >= current_date)
      and rd.is_active = true
      and rd.school_id is null
      and rd.is_platform_role = true
  );
$$;

create or replace function private.has_school_membership(p_school_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    private.is_super_admin()
    or exists (
      select 1
      from public.profiles p
      join public.school_memberships sm
        on sm.profile_id = p.id
      where p.id = auth.uid()
        and p.is_active = true
        and sm.school_id = p_school_id
        and sm.status = 'active'
        and sm.effective_from <= current_date
        and (sm.effective_to is null or sm.effective_to >= current_date)
    );
$$;

create or replace function private.has_permission(p_school_id uuid, p_perm_code text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    private.is_super_admin()
    or exists (
      select 1
      from public.profiles p
      join public.school_memberships sm
        on sm.profile_id = p.id
      join public.membership_roles mr
        on mr.school_id = sm.school_id
       and mr.membership_id = sm.id
      join public.role_definitions rd
        on rd.id = mr.role_id
      join public.role_permissions rp
        on rp.role_id = rd.id
      where p.id = auth.uid()
        and p.is_active = true
        and sm.school_id = p_school_id
        and sm.status = 'active'
        and sm.effective_from <= current_date
        and (sm.effective_to is null or sm.effective_to >= current_date)
        and mr.is_active = true
        and mr.effective_from <= current_date
        and (mr.effective_to is null or mr.effective_to >= current_date)
        and rd.is_active = true
        and (rd.school_id is null or rd.school_id = p_school_id)
        and rp.permission_code = p_perm_code
    );
$$;

revoke all on function private.is_super_admin() from public;
revoke all on function private.has_school_membership(uuid) from public;
revoke all on function private.has_permission(uuid, text) from public;

grant execute on function private.is_super_admin() to authenticated, service_role;
grant execute on function private.has_school_membership(uuid) to authenticated, service_role;
grant execute on function private.has_permission(uuid, text) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. Enable Row Level Security (default posture: deny all)
-- ---------------------------------------------------------------------------
alter table public.schools enable row level security;
alter table public.profiles enable row level security;
alter table public.school_memberships enable row level security;
alter table public.permissions enable row level security;
alter table public.role_definitions enable row level security;
alter table public.role_permissions enable row level security;
alter table public.membership_roles enable row level security;

-- ---------------------------------------------------------------------------
-- 3. Policies: public.schools
-- ---------------------------------------------------------------------------
create policy schools_select_member
  on public.schools for select
  to authenticated
  using (private.has_school_membership(id));

create policy schools_insert_super_admin
  on public.schools for insert
  to authenticated
  with check (private.is_super_admin());

create policy schools_update_authorized
  on public.schools for update
  to authenticated
  using (private.has_permission(id, 'school.manage'))
  with check (private.has_permission(id, 'school.manage'));

-- ---------------------------------------------------------------------------
-- 4. Policies: public.profiles
-- ---------------------------------------------------------------------------
-- Users can read their own profile; school admins/principals can read profiles
-- belonging to active members of their own school.
create policy profiles_select_self_or_school_admin
  on public.profiles for select
  to authenticated
  using (
    id = auth.uid()
    or private.is_super_admin()
    or exists (
      select 1
      from public.school_memberships sm
      where sm.profile_id = profiles.id
        and (
          private.has_permission(sm.school_id, 'memberships.manage')
          or private.has_permission(sm.school_id, 'audit.read')
        )
    )
  );

create policy profiles_insert_self_or_super
  on public.profiles for insert
  to authenticated
  with check (id = auth.uid() or private.is_super_admin());

-- Regular users can update their own display name, while account activation
-- flags (is_active, deactivated_at) cannot be changed by authenticated non-super-admins.
create or replace function private.protect_profile_admin_fields()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if current_user = 'authenticated' and not private.is_super_admin() then
    if new.is_active is distinct from old.is_active
       or new.deactivated_at is distinct from old.deactivated_at
       or new.email is distinct from old.email then
      raise exception 'Only a platform administrator or trusted server routine may change account status or email.'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_profiles_protect_admin_fields on public.profiles;
create trigger trg_profiles_protect_admin_fields
  before update on public.profiles
  for each row execute function private.protect_profile_admin_fields();

create policy profiles_update_self_or_super
  on public.profiles for update
  to authenticated
  using (id = auth.uid() or private.is_super_admin())
  with check (id = auth.uid() or private.is_super_admin());

-- ---------------------------------------------------------------------------
-- 5. Policies: public.school_memberships
-- ---------------------------------------------------------------------------
create policy school_memberships_select_scoped
  on public.school_memberships for select
  to authenticated
  using (
    profile_id = auth.uid()
    or private.has_permission(school_id, 'memberships.manage')
    or private.has_permission(school_id, 'audit.read')
  );

create policy school_memberships_insert_admin
  on public.school_memberships for insert
  to authenticated
  with check (private.has_permission(school_id, 'memberships.manage'));

create policy school_memberships_update_admin
  on public.school_memberships for update
  to authenticated
  using (private.has_permission(school_id, 'memberships.manage'))
  with check (private.has_permission(school_id, 'memberships.manage'));

-- ---------------------------------------------------------------------------
-- 6. Policies: public.permissions
-- ---------------------------------------------------------------------------
-- Read-only catalog for authenticated users; writes restricted to super admin / migrations.
create policy permissions_select_authenticated
  on public.permissions for select
  to authenticated
  using (true);

create policy permissions_manage_super_admin
  on public.permissions for all
  to authenticated
  using (private.is_super_admin())
  with check (private.is_super_admin());

-- ---------------------------------------------------------------------------
-- 7. Policies: public.role_definitions (Hybrid global + school-scoped)
-- ---------------------------------------------------------------------------
create policy role_definitions_select_global_or_school
  on public.role_definitions for select
  to authenticated
  using (
    school_id is null
    or private.has_school_membership(school_id)
  );

-- School admins may ONLY create/edit custom roles belonging to their own school.
-- Global baseline roles (school_id IS NULL) are writable strictly by Super Administrators.
create policy role_definitions_insert_scoped
  on public.role_definitions for insert
  to authenticated
  with check (
    private.is_super_admin()
    or (
      school_id is not null
      and is_platform_role = false
      and is_system_role = false
      and private.has_permission(school_id, 'roles.manage')
    )
  );

create policy role_definitions_update_scoped
  on public.role_definitions for update
  to authenticated
  using (
    private.is_super_admin()
    or (
      school_id is not null
      and is_platform_role = false
      and is_system_role = false
      and private.has_permission(school_id, 'roles.manage')
    )
  )
  with check (
    private.is_super_admin()
    or (
      school_id is not null
      and is_platform_role = false
      and is_system_role = false
      and private.has_permission(school_id, 'roles.manage')
    )
  );

-- ---------------------------------------------------------------------------
-- 8. Policies: public.role_permissions
-- ---------------------------------------------------------------------------
create policy role_permissions_select_visible
  on public.role_permissions for select
  to authenticated
  using (
    exists (
      select 1
      from public.role_definitions rd
      where rd.id = role_permissions.role_id
        and (rd.school_id is null or private.has_school_membership(rd.school_id))
    )
  );

create policy role_permissions_insert_scoped
  on public.role_permissions for insert
  to authenticated
  with check (
    private.is_super_admin()
    or exists (
      select 1
      from public.role_definitions rd
      where rd.id = role_permissions.role_id
        and rd.school_id is not null
        and rd.is_system_role = false
        and rd.is_platform_role = false
        and private.has_permission(rd.school_id, 'roles.manage')
    )
  );

create policy role_permissions_delete_scoped
  on public.role_permissions for delete
  to authenticated
  using (
    private.is_super_admin()
    or exists (
      select 1
      from public.role_definitions rd
      where rd.id = role_permissions.role_id
        and rd.school_id is not null
        and rd.is_system_role = false
        and rd.is_platform_role = false
        and private.has_permission(rd.school_id, 'roles.manage')
    )
  );

-- ---------------------------------------------------------------------------
-- 9. Policies: public.membership_roles
-- ---------------------------------------------------------------------------
create policy membership_roles_select_scoped
  on public.membership_roles for select
  to authenticated
  using (
    exists (
      select 1
      from public.school_memberships sm
      where sm.school_id = membership_roles.school_id
        and sm.id = membership_roles.membership_id
        and (
          sm.profile_id = auth.uid()
          or private.has_permission(sm.school_id, 'memberships.manage')
          or private.has_permission(sm.school_id, 'audit.read')
        )
    )
  );

-- Non-super-admins can assign ONLY non-platform roles inside their own school.
create policy membership_roles_insert_admin
  on public.membership_roles for insert
  to authenticated
  with check (
    private.is_super_admin()
    or (
      private.has_permission(school_id, 'memberships.manage')
      and exists (
        select 1
        from public.role_definitions rd
        where rd.id = membership_roles.role_id
          and rd.is_platform_role = false
          and (rd.school_id is null or rd.school_id = membership_roles.school_id)
      )
    )
  );

create policy membership_roles_update_admin
  on public.membership_roles for update
  to authenticated
  using (
    private.is_super_admin()
    or (
      private.has_permission(school_id, 'memberships.manage')
      and exists (
        select 1
        from public.role_definitions rd
        where rd.id = membership_roles.role_id
          and rd.is_platform_role = false
          and (rd.school_id is null or rd.school_id = membership_roles.school_id)
      )
    )
  )
  with check (
    private.is_super_admin()
    or (
      private.has_permission(school_id, 'memberships.manage')
      and exists (
        select 1
        from public.role_definitions rd
        where rd.id = membership_roles.role_id
          and rd.is_platform_role = false
          and (rd.school_id is null or rd.school_id = membership_roles.school_id)
      )
    )
  );
