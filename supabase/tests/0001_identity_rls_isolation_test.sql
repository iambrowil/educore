-- EduCore Phase 1B Verification Test: Identity & Multi-Tenant RLS Isolation
-- Uses SYNTHETIC UUIDs only and ends with ROLLBACK so no test records remain.
-- Run in Supabase SQL Editor or psql as a privileged role after Migrations 0001–0003.

begin;
-- Migration 0030 onwards forbids assigning school_admin directly. This fixture
-- needs a ready-made admin, so the guard is switched off only inside this
-- rolled-back transaction. The guard itself is tested in 0024 and 0025.
alter table public.membership_roles disable trigger trg_membership_roles_protect_school_admin;


do $$
declare
  v_school_a uuid := '11111111-1111-4111-8111-111111111111';
  v_school_b uuid := '22222222-2222-4222-8222-222222222222';
  v_user_a   uuid := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  v_user_b   uuid := 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  v_mem_a    uuid := '33333333-3333-4333-8333-333333333333';
  v_mem_b    uuid := '44444444-4444-4444-8444-444444444444';
  v_role_b_custom uuid := '55555555-5555-4555-8555-555555555555';
  v_global_admin_role uuid;
  v_visible_schools integer;
  v_blocked boolean;
begin
  -- Seed minimal synthetic auth users (compatible with Supabase auth.users defaults)
  insert into auth.users (id, email) values
    (v_user_a, 'synthetic-admin-a@example.invalid'),
    (v_user_b, 'synthetic-admin-b@example.invalid');

  insert into public.schools (id, code, name, school_type) values
    (v_school_a, 'SYNTH_A', 'Synthetic School Alpha', 'public'),
    (v_school_b, 'SYNTH_B', 'Synthetic School Beta', 'private');

  insert into public.profiles (id, email, display_name) values
    (v_user_a, 'synthetic-admin-a@example.invalid', 'Synthetic Admin A'),
    (v_user_b, 'synthetic-admin-b@example.invalid', 'Synthetic Admin B');

  insert into public.school_memberships (id, school_id, profile_id, status) values
    (v_mem_a, v_school_a, v_user_a, 'active'),
    (v_mem_b, v_school_b, v_user_b, 'active');

  select id into v_global_admin_role
  from public.role_definitions
  where school_id is null and role_key = 'school_admin';

  -- TEST 1: School A can use global school_admin role.
  insert into public.membership_roles (school_id, membership_id, role_id)
  values (v_school_a, v_mem_a, v_global_admin_role);
  raise notice 'PASS 1: Global baseline role linked to School A membership.';

  -- Create a private role owned by School B.
  insert into public.role_definitions (id, school_id, role_key, label)
  values (v_role_b_custom, v_school_b, 'beta_coordinator', 'Beta Coordinator');

  -- TEST 2: Trigger blocks assigning School B private role to School A membership.
  v_blocked := false;
  begin
    insert into public.membership_roles (school_id, membership_id, role_id)
    values (v_school_a, v_mem_a, v_role_b_custom);
  exception when check_violation then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'FAIL 2: Cross-school custom role assignment was not blocked!';
  end if;
  raise notice 'PASS 2: Cross-school private role assignment blocked by trigger.';

  -- Simulate authenticated JWT session for Synthetic Admin A.
  perform set_config('request.jwt.claims', json_build_object('sub', v_user_a::text, 'role', 'authenticated')::text, true);
  set local role authenticated;

  -- TEST 3: Admin A sees School A and ZERO School B rows.
  select count(*) into v_visible_schools from public.schools where id in (v_school_a, v_school_b);
  if v_visible_schools <> 1 then
    raise exception 'FAIL 3: Expected Admin A to see 1 school, saw %', v_visible_schools;
  end if;
  raise notice 'PASS 3: Admin A sees only School A (School B hidden by RLS).';

  -- TEST 4: Admin A cannot create a membership inside School B.
  v_blocked := false;
  begin
    insert into public.school_memberships (school_id, profile_id, status)
    values (v_school_b, v_user_a, 'active');
  exception when insufficient_privilege then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'FAIL 4: Admin A inserted a membership into School B!';
  end if;
  raise notice 'PASS 4: Cross-school membership insert blocked by RLS.';

  -- TEST 5: Admin A cannot modify global role definitions.
  v_blocked := false;
  begin
    update public.role_definitions
    set label = 'Tampered Role'
    where school_id is null and role_key = 'teacher';
    if found then
      raise exception 'FAIL 5: Admin A updated a global role definition!';
    end if;
  exception when insufficient_privilege then
    v_blocked := true;
  end;
  raise notice 'PASS 5: Global role definitions protected from non-super-admin edits.';

  -- TEST 6: Admin A cannot attach platform super_admin role to themselves.
  v_blocked := false;
  begin
    insert into public.membership_roles (school_id, membership_id, role_id)
    select v_school_a, v_mem_a, id
    from public.role_definitions
    where school_id is null and role_key = 'super_admin';
  exception when insufficient_privilege then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'FAIL 6: Admin A assigned super_admin role!';
  end if;
  raise notice 'PASS 6: Privilege escalation to super_admin blocked by RLS.';
end;
$$;

rollback;
