-- EduCore WP1: protected permissions and school-admin assignment boundary.
-- Additive hardening migration. Does not introduce the WP2 appointment workflow.
-- Generic school membership management must never appoint or mutate school_admin.
-- Only the existing platform-admin path may seed/assign that protected role until
-- the separately reviewed WP2 appointment/recovery RPCs are implemented.

alter table public.permissions
  add column if not exists is_protected boolean not null default false;

-- Protected capabilities cannot be delegated through ordinary school custom roles.
update public.permissions
set is_protected = true
where code in (
  'platform.manage',
  'memberships.manage',
  'roles.manage',
  'results.revise',
  'results.finalize'
);

comment on column public.permissions.is_protected is
  'When true, this capability is centrally controlled and cannot be attached to school-scoped custom roles.';

-- Revoke any previously delegated protected capabilities from school-scoped custom
-- roles. These rows are authorization grants, not academic records; retaining them
-- would leave the privilege-escalation path active after this migration.
delete from public.role_permissions rp
using public.role_definitions rd, public.permissions p
where rd.id = rp.role_id
  and p.code = rp.permission_code
  and rd.school_id is not null
  and p.is_protected = true;

create or replace function private.enforce_role_permission_scope()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_role_school_id uuid;
  v_is_protected boolean;
begin
  select school_id into v_role_school_id
  from public.role_definitions
  where id = new.role_id;

  if not found then
    raise exception 'Referenced role does not exist.'
      using errcode = '23503';
  end if;

  select is_protected into v_is_protected
  from public.permissions
  where code = new.permission_code;

  if not found then
    raise exception 'Referenced permission does not exist.'
      using errcode = '23503';
  end if;

  if v_is_protected and v_role_school_id is not null then
    raise exception 'Protected permission % cannot be granted to a school-scoped role.',
      new.permission_code
      using errcode = '42501';
  end if;

  return new;
end;
$$;

create or replace function private.prevent_generic_school_admin_assignment()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_role_key text;
begin
  select role_key into v_role_key
  from public.role_definitions
  where id = new.role_id;

  if not found then
    raise exception 'Referenced role does not exist.'
      using errcode = '23503';
  end if;

  if v_role_key = 'school_admin' and not private.is_super_admin() then
    raise exception 'School Administrator appointment requires the protected appointment workflow.'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_membership_roles_protect_school_admin on public.membership_roles;
create trigger trg_membership_roles_protect_school_admin
  before insert or update of role_id, school_id on public.membership_roles
  for each row execute function private.prevent_generic_school_admin_assignment();

-- Defense in depth: RLS prevents ordinary school admins from using the generic
-- membership endpoint to assign or mutate the protected school_admin role.
drop policy if exists membership_roles_insert_admin on public.membership_roles;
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
          and rd.role_key <> 'school_admin'
          and rd.is_platform_role = false
          and (rd.school_id is null or rd.school_id = membership_roles.school_id)
      )
    )
  );

drop policy if exists membership_roles_update_admin on public.membership_roles;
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
          and rd.role_key <> 'school_admin'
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
          and rd.role_key <> 'school_admin'
          and rd.is_platform_role = false
          and (rd.school_id is null or rd.school_id = membership_roles.school_id)
      )
    )
  );

-- A custom role may only receive non-protected permissions. The trigger above
-- enforces the same invariant even for privileged SQL paths that are not super-admin.
drop policy if exists role_permissions_insert_scoped on public.role_permissions;
create policy role_permissions_insert_scoped
  on public.role_permissions for insert
  to authenticated
  with check (
    private.is_super_admin()
    or exists (
      select 1
      from public.role_definitions rd
      join public.permissions p on p.code = role_permissions.permission_code
      where rd.id = role_permissions.role_id
        and rd.school_id is not null
        and rd.is_system_role = false
        and rd.is_platform_role = false
        and p.is_protected = false
        and private.has_permission(rd.school_id, 'roles.manage')
    )
  );

drop policy if exists role_permissions_delete_scoped on public.role_permissions;
create policy role_permissions_delete_scoped
  on public.role_permissions for delete
  to authenticated
  using (
    private.is_super_admin()
    or exists (
      select 1
      from public.role_definitions rd
      join public.permissions p on p.code = role_permissions.permission_code
      where rd.id = role_permissions.role_id
        and rd.school_id is not null
        and rd.is_system_role = false
        and rd.is_platform_role = false
        and p.is_protected = false
        and private.has_permission(rd.school_id, 'roles.manage')
    )
  );
