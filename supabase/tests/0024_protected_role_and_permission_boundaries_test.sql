-- WP1/WP2 integrated regression tests: protected role assignment and permission delegation.
-- Synthetic identities only. Run after migrations 0001-0031; all writes roll back.

begin;

do $$
declare
  v_school uuid := '77777777-7777-4777-8777-777777777777';
  v_platform_user uuid := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  v_target_user uuid := 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  v_platform_membership uuid := '77777777-7777-4777-8777-777777777778';
  v_target_membership uuid := '77777777-7777-4777-8777-777777777780';
  v_custom_role uuid := '77777777-7777-4777-8777-777777777781';
  v_super_role uuid;
  v_school_admin_role uuid;
  v_blocked boolean;
begin
  insert into auth.users (id, email) values
    (v_platform_user, 'wp1-platform@example.invalid'),
    (v_target_user, 'wp1-target@example.invalid');

  insert into public.schools (id, code, name)
  values (v_school, 'WP1_SYN', 'WP1 Synthetic School');

  insert into public.profiles (id, email, display_name) values
    (v_platform_user, 'wp1-platform@example.invalid', 'WP1 Platform'),
    (v_target_user, 'wp1-target@example.invalid', 'WP1 Target');

  insert into public.school_memberships (id, school_id, profile_id) values
    (v_platform_membership, v_school, v_platform_user),
    (v_target_membership, v_school, v_target_user);

  select id into v_super_role
  from public.role_definitions where school_id is null and role_key = 'super_admin';

  select id into v_school_admin_role
  from public.role_definitions where school_id is null and role_key = 'school_admin';

  insert into public.membership_roles (school_id, membership_id, role_id)
  values (v_school, v_platform_membership, v_super_role);

  insert into public.role_definitions (id, school_id, role_key, label)
  values (v_custom_role, v_school, 'wp1_custom', 'WP1 Custom Role');

  -- Even a platform operator cannot bypass WP2's two-person appointment workflow.
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_platform_user::text, 'role', 'authenticated')::text, true);
  set local role authenticated;

  v_blocked := false;
  begin
    insert into public.membership_roles (school_id, membership_id, role_id)
    values (v_school, v_target_membership, v_school_admin_role);
  exception when insufficient_privilege then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'FAIL: direct school_admin assignment bypassed the appointment workflow.';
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

  raise notice 'PASS: direct school_admin assignment denied, including platform bypass.';
  raise notice 'PASS: protected results.revise delegation denied.';
  raise notice 'PASS: ordinary academics.read delegation remains available.';
end;
$$;

rollback;
