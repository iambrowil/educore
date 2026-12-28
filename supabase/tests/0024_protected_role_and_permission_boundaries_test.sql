-- WP1 regression tests: protected role assignment and permission delegation.
-- Synthetic identities only. Run after migrations 0001-0030; all writes roll back.

begin;

do $$
declare
  v_school uuid := '77777777-7777-4777-8777-777777777777';
  v_platform_user uuid := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  v_admin_user uuid := 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  v_target_user uuid := 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  v_platform_membership uuid := '77777777-7777-4777-8777-777777777778';
  v_admin_membership uuid := '77777777-7777-4777-8777-777777777779';
  v_target_membership uuid := '77777777-7777-4777-8777-777777777780';
  v_custom_role uuid := '77777777-7777-4777-8777-777777777781';
  v_super_role uuid;
  v_school_admin_role uuid;
  v_blocked boolean;
begin
  insert into auth.users (id, email) values
    (v_platform_user, 'wp1-platform@example.invalid'),
    (v_admin_user, 'wp1-school-admin@example.invalid'),
    (v_target_user, 'wp1-target@example.invalid');

  insert into public.schools (id, code, name)
  values (v_school, 'WP1_SYN', 'WP1 Synthetic School');

  insert into public.profiles (id, email, display_name) values
    (v_platform_user, 'wp1-platform@example.invalid', 'WP1 Platform'),
    (v_admin_user, 'wp1-school-admin@example.invalid', 'WP1 School Admin'),
    (v_target_user, 'wp1-target@example.invalid', 'WP1 Target');

  insert into public.school_memberships (id, school_id, profile_id) values
    (v_platform_membership, v_school, v_platform_user),
    (v_admin_membership, v_school, v_admin_user),
    (v_target_membership, v_school, v_target_user);

  select id into v_super_role
  from public.role_definitions where school_id is null and role_key = 'super_admin';

  select id into v_school_admin_role
  from public.role_definitions where school_id is null and role_key = 'school_admin';

  insert into public.membership_roles (school_id, membership_id, role_id)
  values (v_school, v_platform_membership, v_super_role);

  insert into public.role_definitions (id, school_id, role_key, label)
  values (v_custom_role, v_school, 'wp1_custom', 'WP1 Custom Role');

  -- Platform administrator provisions the initial school-admin assignment.
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_platform_user::text, 'role', 'authenticated')::text, true);
  set local role authenticated;

  insert into public.membership_roles (school_id, membership_id, role_id)
  values (v_school, v_admin_membership, v_school_admin_role);

  reset role;

  -- A school administrator must not be able to appoint another school administrator
  -- through the generic membership-role endpoint.
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_admin_user::text, 'role', 'authenticated')::text, true);
  set local role authenticated;

  v_blocked := false;
  begin
    insert into public.membership_roles (school_id, membership_id, role_id)
    values (v_school, v_target_membership, v_school_admin_role);
  exception when insufficient_privilege then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'FAIL: school admin appointed another school_admin through generic membership management.';
  end if;

  -- Sensitive permissions cannot be attached to school-scoped custom roles.
  v_blocked := false;
  begin
    insert into public.role_permissions (role_id, permission_code)
    values (v_custom_role, 'results.revise');
  exception when insufficient_privilege then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'FAIL: custom role received protected results.revise permission.';
  end if;

  -- Ordinary operational permissions remain delegable.
  insert into public.role_permissions (role_id, permission_code)
  values (v_custom_role, 'academics.read');

  if not (select is_protected from public.permissions where code = 'results.revise') then
    raise exception 'FAIL: results.revise is not marked protected.';
  end if;

  raise notice 'PASS: generic school_admin appointment denied.';
  raise notice 'PASS: protected results.revise delegation denied.';
  raise notice 'PASS: ordinary academics.read delegation remains available.';
end;
$$;

rollback;
