-- EduCore WP2: two-person school administrator appointment and last-admin guard.
-- Additive migration for the product-aligned branch. Bootstrap/recovery are intentionally
-- not exposed here; those require the separate named platform-support onboarding design.

alter table public.permissions
  add column if not exists is_protected boolean not null default false;

insert into public.permissions (code, module, description, is_platform_only, is_protected)
values (
  'memberships.admin_appoint',
  'identity',
  'Request and approve protected school administrator appointments through a two-person workflow',
  false,
  true
)
on conflict (code) do update
set is_protected = true;

-- Keep this permission out of all school-scoped custom roles and grant it only
-- to centrally seeded global school_admin and super_admin roles.
insert into public.role_permissions (role_id, permission_code)
select rd.id, 'memberships.admin_appoint'
from public.role_definitions rd
where rd.school_id is null
  and rd.role_key in ('school_admin', 'super_admin')
on conflict (role_id, permission_code) do nothing;

alter table public.membership_roles
  add column if not exists admin_appointment_id uuid null;

-- A school membership is bound to one profile identity; changing that
-- identity in place would silently transfer every role and historical record.
create or replace function private.prevent_school_membership_identity_change()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.profile_id is distinct from old.profile_id then
    raise exception 'A school membership cannot be reassigned to another profile. End it and create a new membership instead.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_school_membership_identity_immutable on public.school_memberships;
create trigger trg_school_membership_identity_immutable
  before update of profile_id on public.school_memberships
  for each row execute function private.prevent_school_membership_identity_change();

create table if not exists public.school_admin_appointments (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete restrict,
  target_membership_id uuid not null,
  requested_by uuid not null references public.profiles(id) on delete restrict,
  requested_at timestamptz not null default now(),
  request_reason text not null check (char_length(trim(request_reason)) between 8 and 1000),
  expires_at timestamptz not null default now() + interval '48 hours',
  status text not null default 'requested'
    check (status in ('requested', 'approved', 'appointed', 'rejected', 'cancelled', 'expired')),
  approved_by uuid null references public.profiles(id) on delete restrict,
  approved_at timestamptz null,
  approval_reason text null,
  completed_at timestamptz null,
  constraint school_admin_appointments_target_fk
    foreign key (school_id, target_membership_id)
    references public.school_memberships(school_id, id) on delete restrict,
  constraint school_admin_appointments_approval_consistency check (
    (status in ('approved', 'appointed') and approved_by is not null and approved_at is not null
      and approval_reason is not null)
    or (status not in ('approved', 'appointed') and approved_by is null and approved_at is null
      and approval_reason is null)
  ),
  constraint school_admin_appointments_two_person check (
    approved_by is null or approved_by <> requested_by
  )
);

create unique index if not exists school_admin_appointments_one_pending_target
  on public.school_admin_appointments (school_id, target_membership_id)
  where status in ('requested', 'approved');

create index if not exists school_admin_appointments_school_status
  on public.school_admin_appointments (school_id, status, expires_at);

alter table public.membership_roles
  add constraint membership_roles_admin_appointment_fk
  foreign key (admin_appointment_id)
  references public.school_admin_appointments(id) on delete restrict;

create unique index if not exists membership_roles_admin_appointment_unique
  on public.membership_roles (admin_appointment_id)
  where admin_appointment_id is not null;

create table if not exists public.school_admin_appointment_events (
  id bigint generated always as identity primary key,
  appointment_id uuid not null references public.school_admin_appointments(id) on delete restrict,
  school_id uuid not null references public.schools(id) on delete restrict,
  actor_profile_id uuid null references public.profiles(id) on delete restrict,
  event_type text not null check (event_type in (
    'requested', 'approved', 'appointed', 'rejected', 'cancelled', 'expired'
  )),
  reason text not null check (char_length(trim(reason)) between 1 and 1000),
  occurred_at timestamptz not null default now()
);

create index if not exists school_admin_appointment_events_lookup
  on public.school_admin_appointment_events (school_id, appointment_id, occurred_at);

alter table public.school_admin_appointments enable row level security;
alter table public.school_admin_appointment_events enable row level security;

drop policy if exists school_admin_appointments_select_scoped
  on public.school_admin_appointments;
create policy school_admin_appointments_select_scoped
  on public.school_admin_appointments for select
  to authenticated
  using (
    requested_by = auth.uid()
    or exists (
      select 1 from public.school_memberships sm
      where sm.school_id = school_admin_appointments.school_id
        and sm.id = school_admin_appointments.target_membership_id
        and sm.profile_id = auth.uid()
    )
    or private.has_permission(school_id, 'memberships.admin_appoint')
  );

drop policy if exists school_admin_appointment_events_select_scoped
  on public.school_admin_appointment_events;
create policy school_admin_appointment_events_select_scoped
  on public.school_admin_appointment_events for select
  to authenticated
  using (private.has_permission(school_id, 'audit.read'));

revoke all on public.school_admin_appointments from anon, authenticated;
revoke all on public.school_admin_appointment_events from anon, authenticated;
grant select on public.school_admin_appointments to authenticated;
grant select on public.school_admin_appointment_events to authenticated;

create or replace function private.prevent_school_admin_appointment_event_mutation()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  raise exception 'School administrator appointment events are append-only.'
    using errcode = '42501';
end;
$$;

drop trigger if exists trg_school_admin_appointment_events_immutable
  on public.school_admin_appointment_events;
create trigger trg_school_admin_appointment_events_immutable
  before update or delete on public.school_admin_appointment_events
  for each row execute function private.prevent_school_admin_appointment_event_mutation();

create or replace function private.prevent_generic_school_admin_assignment()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_role_key text;
  v_appointment public.school_admin_appointments%rowtype;
begin
  select role_key into v_role_key
  from public.role_definitions
  where id = new.role_id;

  if not found then
    raise exception 'Referenced role does not exist.'
      using errcode = '23503';
  end if;

  if v_role_key <> 'school_admin' then
    return new;
  end if;

  -- Permit only a pure deactivation of an existing assignment. Reactivation,
  -- reassignment, role changes, or date changes require a fresh approved request.
  if tg_op = 'UPDATE'
     and new.role_id = old.role_id
     and new.school_id = old.school_id
     and new.membership_id = old.membership_id
     and new.admin_appointment_id is not distinct from old.admin_appointment_id
     and new.is_active = false then
    return new;
  end if;

  if new.admin_appointment_id is null then
    raise exception 'School Administrator appointment requires the protected two-person workflow.'
      using errcode = '42501';
  end if;

  select * into v_appointment
  from public.school_admin_appointments
  where id = new.admin_appointment_id
  for update;

  if not found
     or v_appointment.status <> 'approved'
     or v_appointment.school_id <> new.school_id
     or v_appointment.target_membership_id <> new.membership_id
     or v_appointment.approved_by is distinct from auth.uid()
     or v_appointment.requested_by = v_appointment.approved_by
     or v_appointment.expires_at <= now() then
    raise exception 'Invalid, expired, or mismatched school administrator appointment.'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_membership_roles_protect_school_admin
  on public.membership_roles;
create trigger trg_membership_roles_protect_school_admin
  before insert or update of role_id, school_id, membership_id, admin_appointment_id,
    is_active, effective_from, effective_to
  on public.membership_roles
  for each row execute function private.prevent_generic_school_admin_assignment();

create or replace function public.request_school_admin_appointment(
  p_school_id uuid,
  p_target_membership_id uuid,
  p_reason text
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_appointment_id uuid;
begin
  if v_actor is null then
    raise exception 'Authentication required.' using errcode = '28000';
  end if;
  if char_length(trim(coalesce(p_reason, ''))) not between 8 and 1000 then
    raise exception 'A reason of 8 to 1000 characters is required.' using errcode = '22023';
  end if;
  if not private.has_permission(p_school_id, 'memberships.admin_appoint') then
    raise exception 'Not authorized to request a school administrator appointment.'
      using errcode = '42501';
  end if;

  perform 1 from public.schools where id = p_school_id and status = 'active' for update;
  if not found then
    raise exception 'Active school not found.' using errcode = 'P0002';
  end if;

  perform 1
  from public.school_memberships
  where id = p_target_membership_id
    and school_id = p_school_id
    and status = 'active'
    and effective_from <= current_date
    and (effective_to is null or effective_to >= current_date);
  if not found then
    raise exception 'Target must have an active membership in this school.'
      using errcode = '23514';
  end if;

  if exists (
    select 1
    from public.membership_roles mr
    join public.role_definitions rd on rd.id = mr.role_id
    where mr.school_id = p_school_id
      and mr.membership_id = p_target_membership_id
      and rd.role_key = 'school_admin'
      and mr.is_active = true
      and mr.effective_from <= current_date
      and (mr.effective_to is null or mr.effective_to >= current_date)
  ) then
    raise exception 'Target is already an active school administrator.'
      using errcode = '23505';
  end if;

  -- Expired pending requests must not block a fresh appointment request.
  with expired as (
    update public.school_admin_appointments
    set status = 'expired'
    where school_id = p_school_id
      and target_membership_id = p_target_membership_id
      and status = 'requested'
      and expires_at <= now()
    returning id
  )
  insert into public.school_admin_appointment_events (
    appointment_id, school_id, actor_profile_id, event_type, reason
  )
  select id, p_school_id, v_actor, 'expired',
    'Expired automatically when a new appointment request was submitted.'
  from expired;

  insert into public.school_admin_appointments (
    school_id, target_membership_id, requested_by, request_reason
  ) values (
    p_school_id, p_target_membership_id, v_actor, trim(p_reason)
  ) returning id into v_appointment_id;

  insert into public.school_admin_appointment_events (
    appointment_id, school_id, actor_profile_id, event_type, reason
  ) values (
    v_appointment_id, p_school_id, v_actor, 'requested', trim(p_reason)
  );

  return v_appointment_id;
end;
$$;

create or replace function public.approve_school_admin_appointment(
  p_appointment_id uuid,
  p_reason text
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_appointment public.school_admin_appointments%rowtype;
  v_school_admin_role_id uuid;
  v_assignment_id uuid;
begin
  if v_actor is null then
    raise exception 'Authentication required.' using errcode = '28000';
  end if;
  if char_length(trim(coalesce(p_reason, ''))) not between 8 and 1000 then
    raise exception 'An approval reason of 8 to 1000 characters is required.'
      using errcode = '22023';
  end if;

  select * into v_appointment
  from public.school_admin_appointments
  where id = p_appointment_id
  for update;

  if not found then
    raise exception 'Appointment request not found.' using errcode = 'P0002';
  end if;
  if v_actor = v_appointment.requested_by then
    raise exception 'The requester cannot approve their own appointment.'
      using errcode = '42501';
  end if;
  if not private.has_permission(v_appointment.school_id, 'memberships.admin_appoint') then
    raise exception 'Not authorized to approve a school administrator appointment.'
      using errcode = '42501';
  end if;
  if v_appointment.status <> 'requested' or v_appointment.expires_at <= now() then
    raise exception 'Appointment is not pending or has expired.'
      using errcode = '23514';
  end if;

  perform 1
  from public.schools
  where id = v_appointment.school_id and status = 'active'
  for update;
  if not found then
    raise exception 'Active school not found.' using errcode = 'P0002';
  end if;

  perform 1
  from public.school_memberships
  where id = v_appointment.target_membership_id
    and school_id = v_appointment.school_id
    and status = 'active'
    and effective_from <= current_date
    and (effective_to is null or effective_to >= current_date)
  for update;
  if not found then
    raise exception 'Target membership is no longer active.' using errcode = '23514';
  end if;

  select id into v_school_admin_role_id
  from public.role_definitions
  where school_id is null and role_key = 'school_admin' and is_active = true;
  if v_school_admin_role_id is null then
    raise exception 'Global school_admin role is unavailable.' using errcode = 'P0002';
  end if;

  update public.school_admin_appointments
  set status = 'approved',
      approved_by = v_actor,
      approved_at = now(),
      approval_reason = trim(p_reason)
  where id = p_appointment_id;

  insert into public.membership_roles (
    school_id, membership_id, role_id, admin_appointment_id
  ) values (
    v_appointment.school_id,
    v_appointment.target_membership_id,
    v_school_admin_role_id,
    p_appointment_id
  ) returning id into v_assignment_id;

  update public.school_admin_appointments
  set status = 'appointed', completed_at = now()
  where id = p_appointment_id;

  insert into public.school_admin_appointment_events (
    appointment_id, school_id, actor_profile_id, event_type, reason
  ) values (
    p_appointment_id, v_appointment.school_id, v_actor, 'approved', trim(p_reason)
  ), (
    p_appointment_id, v_appointment.school_id, v_actor, 'appointed',
    'Protected school administrator role assigned through approved two-person workflow.'
  );

  return v_assignment_id;
end;
$$;

revoke all on function public.request_school_admin_appointment(uuid, uuid, text) from public, anon;
revoke all on function public.approve_school_admin_appointment(uuid, text) from public, anon;
grant execute on function public.request_school_admin_appointment(uuid, uuid, text) to authenticated;
grant execute on function public.approve_school_admin_appointment(uuid, text) to authenticated;

-- Serialize administrator-removal decisions on the school row. All code paths
-- that can deactivate a school administrator acquire the same row lock.
create or replace function private.guard_last_school_admin()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_school_id uuid;
  v_membership_id uuid;
  v_profile_id uuid;
  v_removes_admin boolean := false;
  v_remaining integer;
  v_role_key text;
  v_school record;
begin
  if tg_table_name = 'membership_roles' then
    select role_key into v_role_key from public.role_definitions where id = old.role_id;
    if v_role_key <> 'school_admin'
       or old.is_active = false
       or old.effective_from > current_date
       or (old.effective_to is not null and old.effective_to < current_date) then
      if tg_op = 'DELETE' then return old; else return new; end if;
    end if;

    if tg_op = 'DELETE' then
      v_removes_admin := true;
    else
      select role_key into v_role_key from public.role_definitions where id = new.role_id;
      v_removes_admin := (
        v_role_key <> 'school_admin'
        or new.is_active = false
        or new.effective_from > current_date
        or (new.effective_to is not null and new.effective_to < current_date)
      );
    end if;

    if v_removes_admin then
      v_school_id := old.school_id;
      perform 1 from public.schools where id = v_school_id for update;
      select count(*) into v_remaining
      from public.membership_roles mr
      join public.role_definitions rd on rd.id = mr.role_id
      join public.school_memberships sm on sm.id = mr.membership_id and sm.school_id = mr.school_id
      join public.profiles p on p.id = sm.profile_id
      where mr.school_id = v_school_id
        and mr.id <> old.id
        and rd.role_key = 'school_admin'
        and rd.is_active = true
        and mr.is_active = true
        and mr.effective_from <= current_date
        and (mr.effective_to is null or mr.effective_to >= current_date)
        and sm.status = 'active'
        and sm.effective_from <= current_date
        and (sm.effective_to is null or sm.effective_to >= current_date)
        and p.is_active = true;
      if v_remaining = 0 then
        raise exception 'Cannot remove the last active school administrator.'
          using errcode = '23514';
      end if;
    end if;

    if tg_op = 'DELETE' then return old; else return new; end if;
  elsif tg_table_name = 'school_memberships' then
    if old.status <> 'active' then
      if tg_op = 'DELETE' then return old; else return new; end if;
    end if;
    if tg_op = 'DELETE' then
      v_removes_admin := true;
    else
      v_removes_admin := (
        new.status <> 'active'
        or new.effective_from > current_date
        or (new.effective_to is not null and new.effective_to < current_date)
      );
    end if;
    if v_removes_admin then
      v_school_id := old.school_id;
      v_membership_id := old.id;
      perform 1 from public.schools where id = v_school_id for update;
      select count(*) into v_remaining
      from public.membership_roles mr
      join public.role_definitions rd on rd.id = mr.role_id
      join public.profiles p on p.id = old.profile_id
      where mr.school_id = v_school_id
        and mr.membership_id = v_membership_id
        and rd.role_key = 'school_admin'
        and rd.is_active = true
        and mr.is_active = true
        and mr.effective_from <= current_date
        and (mr.effective_to is null or mr.effective_to >= current_date)
        and p.is_active = true;
      if v_remaining > 0 then
        select count(*) into v_remaining
        from public.membership_roles mr
        join public.role_definitions rd on rd.id = mr.role_id
        join public.school_memberships sm on sm.id = mr.membership_id and sm.school_id = mr.school_id
        join public.profiles p on p.id = sm.profile_id
        where mr.school_id = v_school_id
          and mr.membership_id <> v_membership_id
          and rd.role_key = 'school_admin'
          and rd.is_active = true
          and mr.is_active = true
          and mr.effective_from <= current_date
          and (mr.effective_to is null or mr.effective_to >= current_date)
          and sm.status = 'active'
          and sm.effective_from <= current_date
          and (sm.effective_to is null or sm.effective_to >= current_date)
          and p.is_active = true;
        if v_remaining = 0 then
          raise exception 'Cannot deactivate the last active school administrator.'
            using errcode = '23514';
        end if;
      end if;
    end if;
    if tg_op = 'DELETE' then return old; else return new; end if;
  elsif tg_table_name = 'profiles' then
    if old.is_active = true and new.is_active = false then
      for v_school in
        select distinct sm.school_id
        from public.school_memberships sm
        join public.membership_roles mr on mr.school_id = sm.school_id and mr.membership_id = sm.id
        join public.role_definitions rd on rd.id = mr.role_id
        where sm.profile_id = old.id
          and rd.role_key = 'school_admin'
          and sm.status = 'active'
          and mr.is_active = true
      loop
        perform 1 from public.schools where id = v_school.school_id for update;
        select count(*) into v_remaining
        from public.membership_roles mr
        join public.role_definitions rd on rd.id = mr.role_id
        join public.school_memberships sm on sm.id = mr.membership_id and sm.school_id = mr.school_id
        join public.profiles p on p.id = sm.profile_id
        where mr.school_id = v_school.school_id
          and sm.profile_id <> old.id
          and rd.role_key = 'school_admin'
          and rd.is_active = true
          and mr.is_active = true
          and mr.effective_from <= current_date
          and (mr.effective_to is null or mr.effective_to >= current_date)
          and sm.status = 'active'
          and sm.effective_from <= current_date
          and (sm.effective_to is null or sm.effective_to >= current_date)
          and p.is_active = true;
        if v_remaining = 0 then
          raise exception 'Cannot deactivate a profile that is the last active school administrator.'
            using errcode = '23514';
        end if;
      end loop;
    end if;
    return new;
  end if;

  if tg_op = 'DELETE' then return old; else return new; end if;
end;
$$;

drop trigger if exists trg_membership_roles_guard_last_admin on public.membership_roles;
create trigger trg_membership_roles_guard_last_admin
  before update or delete on public.membership_roles
  for each row execute function private.guard_last_school_admin();

drop trigger if exists trg_school_memberships_guard_last_admin on public.school_memberships;
create trigger trg_school_memberships_guard_last_admin
  before update or delete on public.school_memberships
  for each row execute function private.guard_last_school_admin();

drop trigger if exists trg_profiles_guard_last_admin on public.profiles;
create trigger trg_profiles_guard_last_admin
  before update of is_active on public.profiles
  for each row execute function private.guard_last_school_admin();

-- The global baseline administrator role is a protected system role. It cannot
-- be renamed, deactivated, or deleted through ordinary role-management paths.
create or replace function private.protect_global_school_admin_role()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if old.school_id is null and old.role_key = 'school_admin' then
    if tg_op = 'DELETE' then
      raise exception 'The global school_admin system role cannot be deleted.'
        using errcode = '42501';
    end if;
    if new.role_key <> old.role_key
       or new.school_id is not null
       or new.is_system_role = false
       or new.is_platform_role = true
       or new.is_active = false then
      raise exception 'The global school_admin system role cannot be renamed, scoped, reclassified, or deactivated.'
        using errcode = '42501';
    end if;
  end if;
  if tg_op = 'DELETE' then return old; else return new; end if;
end;
$$;

drop trigger if exists trg_protect_global_school_admin_role on public.role_definitions;
create trigger trg_protect_global_school_admin_role
  before update or delete on public.role_definitions
  for each row execute function private.protect_global_school_admin_role();

comment on table public.school_admin_appointments is
  'Two-person, time-limited workflow for appointing school administrators. First-admin bootstrap and platform recovery are separate controlled processes.';
comment on table public.school_admin_appointment_events is
  'Append-only events for school administrator appointment requests and approvals.';
