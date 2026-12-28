-- WP2 school administrator appointment and last-admin tests.
-- Synthetic-only fixtures; transaction is rolled back at the end.
-- Requires migrations 0001-0003, WP1 0030, and WP2 0031.

begin;

do $$
declare
  v_school uuid := 'aaaaaaaa-0000-4000-8000-000000000001';
  v_platform_a uuid := 'aaaaaaaa-0000-4000-8000-000000000010';
  v_platform_b uuid := 'aaaaaaaa-0000-4000-8000-000000000014';
  v_user_a uuid := 'aaaaaaaa-0000-4000-8000-000000000011';
  v_user_b uuid := 'aaaaaaaa-0000-4000-8000-000000000012';
  v_user_c uuid := 'aaaaaaaa-0000-4000-8000-000000000013';
  v_mem_platform_a uuid := 'aaaaaaaa-0000-4000-8000-000000000020';
  v_mem_a uuid := 'aaaaaaaa-0000-4000-8000-000000000021';
  v_mem_b uuid := 'aaaaaaaa-0000-4000-8000-000000000022';
  v_mem_c uuid := 'aaaaaaaa-0000-4000-8000-000000000023';
  v_mem_platform_b uuid := 'aaaaaaaa-0000-4000-8000-000000000024';
  v_super_role uuid;
begin
  if has_function_privilege('anon',
       'public.request_school_admin_appointment(uuid,uuid,text)', 'EXECUTE')
     or has_function_privilege('anon',
       'public.approve_school_admin_appointment(uuid,text)', 'EXECUTE') then
    raise exception 'FAIL: anonymous users can execute an administrator appointment RPC.';
  end if;
  if not has_function_privilege('authenticated',
       'public.request_school_admin_appointment(uuid,uuid,text)', 'EXECUTE')
     or not has_function_privilege('authenticated',
       'public.approve_school_admin_appointment(uuid,text)', 'EXECUTE') then
    raise exception 'FAIL: authenticated users cannot reach the guarded appointment RPCs.';
  end if;
  if has_schema_privilege('authenticated', 'public', 'CREATE') then
    raise exception 'FAIL: authenticated users can create objects in public schema.';
  end if;

  insert into auth.users (id, email) values
    (v_platform_a, 'wp2-platform-a@example.invalid'),
    (v_platform_b, 'wp2-platform-b@example.invalid'),
    (v_user_a, 'wp2-admin-a@example.invalid'),
    (v_user_b, 'wp2-admin-b@example.invalid'),
    (v_user_c, 'wp2-target-c@example.invalid');

  insert into public.profiles (id, email, display_name) values
    (v_platform_a, 'wp2-platform-a@example.invalid', 'WP2 Platform A'),
    (v_platform_b, 'wp2-platform-b@example.invalid', 'WP2 Platform B'),
    (v_user_a, 'wp2-admin-a@example.invalid', 'WP2 Admin A'),
    (v_user_b, 'wp2-admin-b@example.invalid', 'WP2 Admin B'),
    (v_user_c, 'wp2-target-c@example.invalid', 'WP2 Target C');

  insert into public.schools (id, code, name, school_type) values
    (v_school, 'WP2TEST', 'WP2 Synthetic Test School', 'public');

  insert into public.school_memberships (id, school_id, profile_id, status) values
    (v_mem_platform_a, v_school, v_platform_a, 'active'),
    (v_mem_platform_b, v_school, v_platform_b, 'active'),
    (v_mem_a, v_school, v_user_a, 'active'),
    (v_mem_b, v_school, v_user_b, 'active'),
    (v_mem_c, v_school, v_user_c, 'active');

  select id into v_super_role
  from public.role_definitions where school_id is null and role_key = 'super_admin';

  insert into public.membership_roles (school_id, membership_id, role_id)
  values (v_school, v_mem_platform_a, v_super_role),
         (v_school, v_mem_platform_b, v_super_role);
end;
$$;

set local role authenticated;

do $$
declare
  v_school uuid := 'aaaaaaaa-0000-4000-8000-000000000001';
  v_platform_a uuid := 'aaaaaaaa-0000-4000-8000-000000000010';
  v_platform_b uuid := 'aaaaaaaa-0000-4000-8000-000000000014';
  v_user_a uuid := 'aaaaaaaa-0000-4000-8000-000000000011';
  v_user_b uuid := 'aaaaaaaa-0000-4000-8000-000000000012';
  v_mem_a uuid := 'aaaaaaaa-0000-4000-8000-000000000021';
  v_mem_b uuid := 'aaaaaaaa-0000-4000-8000-000000000022';
  v_mem_c uuid := 'aaaaaaaa-0000-4000-8000-000000000023';
  v_school_admin_role uuid;
  v_appointment uuid;
  v_assignment uuid;
  v_blocked boolean;
begin
  select id into v_school_admin_role
  from public.role_definitions where school_id is null and role_key = 'school_admin';

  -- A platform operator cannot bypass the two-person appointment workflow.
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_platform_a::text, 'role', 'authenticated')::text, true);
  v_blocked := false;
  begin
    insert into public.membership_roles (school_id, membership_id, role_id)
    values (v_school, v_mem_c, v_school_admin_role);
  exception when insufficient_privilege then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'FAIL: direct school_admin assignment by platform operator was not blocked.';
  end if;

  -- First two administrators are appointed with distinct platform requesters/approvers.
  v_appointment := public.request_school_admin_appointment(
    v_school, v_mem_a, 'Create the first synthetic school administrator.'
  );
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_platform_b::text, 'role', 'authenticated')::text, true);
  perform public.approve_school_admin_appointment(
    v_appointment, 'Second platform operator approves first admin.'
  );

  v_appointment := public.request_school_admin_appointment(
    v_school, v_mem_b, 'Create the second synthetic school administrator.'
  );
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_platform_a::text, 'role', 'authenticated')::text, true);
  perform public.approve_school_admin_appointment(
    v_appointment, 'Different platform operator approves second admin.'
  );

  -- School admin A requests an appointment for C; A cannot approve their own request.
  perform set_config('request.jwt.claims',
    json_build_object('sub', 'aaaaaaaa-0000-4000-8000-000000000011', 'role', 'authenticated')::text, true);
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

  -- A different authorized school administrator approves and assigns C.
  perform set_config('request.jwt.claims',
    json_build_object('sub', 'aaaaaaaa-0000-4000-8000-000000000012', 'role', 'authenticated')::text, true);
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

  -- Platform operator removes two of three admins; removal of the final one must fail.
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_platform_a::text, 'role', 'authenticated')::text, true);

  update public.membership_roles
  set is_active = false
  where school_id = v_school and membership_id = v_mem_a and role_id = v_school_admin_role;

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

  -- The same invariant applies to profile deactivation and membership termination.
  v_blocked := false;
  begin
    update public.profiles set is_active = false where id = 'aaaaaaaa-0000-4000-8000-000000000013';
  exception when check_violation then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'FAIL: last administrator profile deactivation was not blocked.';
  end if;

  v_blocked := false;
  begin
    update public.school_memberships set status = 'ended' where id = v_mem_c;
  exception when check_violation then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'FAIL: last administrator membership termination was not blocked.';
  end if;

  -- A school administrator role assignment cannot be transferred in place.
  v_blocked := false;
  begin
    update public.membership_roles
    set membership_id = v_mem_a
    where id = v_assignment;
  exception when insufficient_privilege then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'FAIL: administrator role assignment was transferable in place.';
  end if;

  -- The global system role itself cannot be disabled.
  v_blocked := false;
  begin
    update public.role_definitions set is_active = false
    where id = v_school_admin_role;
  exception when insufficient_privilege then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'FAIL: global school_admin role could be deactivated.';
  end if;
end;
$$;

rollback;
