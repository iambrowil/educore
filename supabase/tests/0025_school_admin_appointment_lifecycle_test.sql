-- WP2 school administrator appointment and last-admin tests.
-- Synthetic-only fixtures; transaction is rolled back at the end.
-- Requires migrations 0001-0003 and 0030-0031.

begin;

do $$
declare
  v_school uuid := 'aaaaaaaa-0000-4000-8000-000000000001';
  v_user_a uuid := 'aaaaaaaa-0000-4000-8000-000000000011';
  v_user_b uuid := 'aaaaaaaa-0000-4000-8000-000000000012';
  v_user_c uuid := 'aaaaaaaa-0000-4000-8000-000000000013';
  v_mem_a uuid := 'aaaaaaaa-0000-4000-8000-000000000021';
  v_mem_b uuid := 'aaaaaaaa-0000-4000-8000-000000000022';
  v_mem_c uuid := 'aaaaaaaa-0000-4000-8000-000000000023';
  v_school_admin_role uuid;
  v_appointment uuid;
  v_assignment uuid;
  v_blocked boolean;
begin
  insert into auth.users (id, email) values
    (v_user_a, 'wp2-admin-a@example.invalid'),
    (v_user_b, 'wp2-admin-b@example.invalid'),
    (v_user_c, 'wp2-target-c@example.invalid');

  insert into public.profiles (id, email, display_name) values
    (v_user_a, 'wp2-admin-a@example.invalid', 'WP2 Admin A'),
    (v_user_b, 'wp2-admin-b@example.invalid', 'WP2 Admin B'),
    (v_user_c, 'wp2-target-c@example.invalid', 'WP2 Target C');

  insert into public.schools (id, code, name, school_type) values
    (v_school, 'WP2TEST', 'WP2 Synthetic Test School', 'public');

  insert into public.school_memberships (id, school_id, profile_id, status) values
    (v_mem_a, v_school, v_user_a, 'active'),
    (v_mem_b, v_school, v_user_b, 'active'),
    (v_mem_c, v_school, v_user_c, 'active');

  select id into v_school_admin_role
  from public.role_definitions where school_id is null and role_key = 'school_admin';

  -- Seed two initial admins as trusted test setup, not through the public workflow.
  insert into public.membership_roles (school_id, membership_id, role_id)
  values (v_school, v_mem_a, v_school_admin_role),
         (v_school, v_mem_b, v_school_admin_role);

  perform set_config('request.jwt.claims',
    json_build_object('sub', v_user_a::text, 'role', 'authenticated')::text, true);
  set local role authenticated;

  -- Generic direct assignment of school_admin is blocked.
  v_blocked := false;
  begin
    insert into public.membership_roles (school_id, membership_id, role_id)
    values (v_school, v_mem_c, v_school_admin_role);
  exception when insufficient_privilege then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'FAIL: generic school_admin assignment was not blocked.';
  end if;

  -- Requester cannot approve their own appointment.
  v_appointment := public.request_school_admin_appointment(
    v_school, v_mem_c, 'Synthetic test appointment request.'
  );
  v_blocked := false;
  begin
    perform public.approve_school_admin_appointment(
      v_appointment, 'Self approval should be rejected.'
    );
  exception when insufficient_privilege then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'FAIL: requester approved their own appointment.';
  end if;

  -- A different authorized admin can approve and assign the target.
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_user_b::text, 'role', 'authenticated')::text, true);
  v_assignment := public.approve_school_admin_appointment(
    v_appointment, 'Second designated admin approved the appointment.'
  );
  if not exists (
    select 1 from public.membership_roles
    where id = v_assignment
      and school_id = v_school
      and membership_id = v_mem_c
      and role_id = v_school_admin_role
      and admin_appointment_id = v_appointment
      and is_active = true
  ) then
    raise exception 'FAIL: approved appointment did not create the expected role assignment.';
  end if;

  -- Last active administrator cannot be removed.
  v_blocked := false;
  begin
    update public.membership_roles
    set is_active = false
    where school_id = v_school and membership_id = v_mem_a and role_id = v_school_admin_role;
    -- There are still two other admins; this removal is expected to succeed.
  exception when check_violation then
    v_blocked := true;
  end;
  if v_blocked then
    raise exception 'FAIL: removal was blocked although two other administrators remain.';
  end if;

  -- Remove second admin; only target C remains. Then removal of C must fail.
  update public.membership_roles
  set is_active = false
  where school_id = v_school and membership_id = v_mem_b and role_id = v_school_admin_role;

  v_blocked := false;
  begin
    update public.membership_roles
    set is_active = false
    where id = v_assignment;
  exception when check_violation then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'FAIL: last active administrator removal was not blocked.';
  end if;
end;
$$;

rollback;
