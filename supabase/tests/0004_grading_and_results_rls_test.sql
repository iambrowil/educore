-- EduCore RLS Isolation Test 0004: Grading Configs, Immutability, Results & Audit Logs
-- Phase 5–8 — Lifecycle: draft -> in_review -> approved -> published.
-- Passes both after migration 0010 (where the workflow runs it) and on a fully migrated database.
-- Ends with ROLLBACK so zero synthetic records remain in your database.

begin;

do $$
declare
  v_school_a uuid := 'aaaaaaaa-4000-4000-8000-000000000001';
  v_school_b uuid := 'bbbbbbbb-4000-4000-8000-000000000002';
  v_admin_a  uuid := '11111111-4000-4000-8000-000000000001';
  v_princ_a  uuid := '11111111-4000-4000-8000-000000000002';
  v_princ_b  uuid := '11111111-4000-4000-8000-000000000003';
  v_admin_b  uuid := '22222222-4000-4000-8000-000000000001';
  v_mem_admin_a uuid := 'aaaaaaaa-4001-4000-8000-000000000001';
  v_mem_princ_a uuid := 'aaaaaaaa-4001-4000-8000-000000000002';
  v_mem_princ_b uuid := 'aaaaaaaa-4001-4000-8000-000000000003';
  v_mem_admin_b uuid := 'bbbbbbbb-4001-4000-8000-000000000001';
  v_role_admin uuid;
  v_role_princ uuid;
  v_cfg_a uuid := 'aaaaaaaa-4002-4000-8000-000000000001';
  v_ver_a uuid := 'aaaaaaaa-4003-4000-8000-000000000001';
  v_audit_id uuid := 'aaaaaaaa-4004-4000-8000-000000000001';
  v_count integer;
begin
  select id into v_role_admin from public.role_definitions where school_id is null and role_key = 'school_admin';
  select id into v_role_princ from public.role_definitions where school_id is null and role_key = 'principal';

  insert into public.schools (id, code, name, school_type, require_dual_approval)
  values
    (v_school_a, 'SYN-CFG-A', 'Synthetic Config School A', 'public', true),
    (v_school_b, 'SYN-CFG-B', 'Synthetic Config School B', 'private', false);

  insert into auth.users (id, email)
  values
    (v_admin_a, 'syn-cfg-admin-a@example.test'),
    (v_princ_a, 'syn-cfg-princ-a@example.test'),
    (v_princ_b, 'syn-cfg-princ-b@example.test'),
    (v_admin_b, 'syn-cfg-admin-b@example.test')
  on conflict (id) do nothing;

  insert into public.profiles (id, email, display_name, is_active)
  values
    (v_admin_a, 'syn-cfg-admin-a@example.test', 'Synthetic Admin A', true),
    (v_princ_a, 'syn-cfg-princ-a@example.test', 'Synthetic Principal A', true),
    (v_princ_b, 'syn-cfg-princ-b@example.test', 'Synthetic Principal B', true),
    (v_admin_b, 'syn-cfg-admin-b@example.test', 'Synthetic Admin B', true);

  insert into public.school_memberships (id, school_id, profile_id, status, effective_from)
  values
    (v_mem_admin_a, v_school_a, v_admin_a, 'active', current_date),
    (v_mem_princ_a, v_school_a, v_princ_a, 'active', current_date),
    (v_mem_princ_b, v_school_a, v_princ_b, 'active', current_date),
    (v_mem_admin_b, v_school_b, v_admin_b, 'active', current_date);

  insert into public.membership_roles (school_id, membership_id, role_id, effective_from)
  values
    (v_school_a, v_mem_admin_a, v_role_admin, current_date),
    (v_school_a, v_mem_princ_a, v_role_princ, current_date),
    (v_school_a, v_mem_princ_b, v_role_princ, current_date),
    (v_school_b, v_mem_admin_b, v_role_admin, current_date);

  -- PASS 1: Admin A creates draft config & version
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin_a, 'role', 'authenticated')::text, true);

  insert into public.grading_configurations (id, school_id, config_code, title, assessment_approach, created_by)
  values (v_cfg_a, v_school_a, 'SYN_CFG_V1', 'Synthetic Numerical Config', 'numerical', v_admin_a);

  insert into public.grading_configuration_versions (id, school_id, configuration_id, version_number, status, is_synthetic_preset, definition_json)
  values (v_ver_a, v_school_a, v_cfg_a, 1, 'draft', true, '{"components":[]}'::jsonb);

  raise notice 'PASS 1: Draft grading configuration created.';

  -- PASS 2: Publishing with 0 approvals blocked (as a draft, then again once submitted)
  begin
    update public.grading_configuration_versions set status = 'published' where id = v_ver_a;
    raise exception 'FAIL: published config without approvals!';
  exception when data_exception then
    raise notice 'PASS 2: Publishing without approval blocked.';
  end;

  update public.grading_configuration_versions
  set status = 'in_review', submitted_by = v_admin_a, submitted_at = now()
  where id = v_ver_a;
  if not exists (
    select 1 from public.grading_configuration_versions
    where id = v_ver_a and status = 'in_review' and submitted_by = v_admin_a and submitted_at is not null
  ) then
    raise exception 'FAIL: draft was not submitted for review.';
  end if;

  begin
    update public.grading_configuration_versions set status = 'published', published_by = v_admin_a where id = v_ver_a;
    raise exception 'FAIL: published submitted config without approvals!';
  exception when data_exception then
    raise notice 'PASS 2b: Publishing a submitted config without approval blocked.';
  end;

  -- PASS 3: First approval is recorded by a principal; school admins draft but do not approve.
  perform set_config('request.jwt.claims', json_build_object('sub', v_princ_a, 'role', 'authenticated')::text, true);
  if auth.uid() is distinct from v_princ_a then
    raise exception 'FAIL: synthetic Principal A JWT claim was not applied.';
  end if;
  if not private.has_permission(v_school_a, 'grading.approve') then
    raise exception 'FAIL: Principal A is missing grading.approve in the seeded role permissions.';
  end if;
  insert into public.grading_config_approvals (school_id, config_version_id, approver_profile_id, decision)
  values (v_school_a, v_ver_a, v_princ_a, 'approved');

  begin
    update public.grading_configuration_versions set status = 'published' where id = v_ver_a;
    raise exception 'FAIL: dual-approval school allowed publish with only 1 approver!';
  exception when data_exception then
    raise notice 'PASS 3: Dual-approval requirement enforced.';
  end;

  -- With migration 0019, one approval is also too few to mark the version approved.
  if to_regprocedure('private.enforce_grading_config_submission_integrity()') is not null then
    begin
      update public.grading_configuration_versions set status = 'approved' where id = v_ver_a;
      raise exception 'FAIL: marked approved with only 1 approver!';
    exception when data_exception then
      raise notice 'PASS 3b: Approved status requires both approvals.';
    end;
  end if;

  -- PASS 4: Second distinct approver satisfies dual approval & locks published version
  perform set_config('request.jwt.claims', json_build_object('sub', v_princ_b, 'role', 'authenticated')::text, true);
  insert into public.grading_config_approvals (school_id, config_version_id, approver_profile_id, decision)
  values (v_school_a, v_ver_a, v_princ_b, 'approved');

  update public.grading_configuration_versions set status = 'approved' where id = v_ver_a;
  update public.grading_configuration_versions set status = 'published', published_by = v_princ_b where id = v_ver_a;
  if (select status from public.grading_configuration_versions where id = v_ver_a) <> 'published'
     or (select count(distinct approver_profile_id) from public.grading_config_approvals
         where config_version_id = v_ver_a and decision = 'approved') <> 2 then
    raise exception 'FAIL: config was not published with 2 recorded approvals.';
  end if;
  raise notice 'PASS 4: Config published after 2 distinct approvals.';

  -- PASS 5: Published config definition cannot be mutated silently
  begin
    update public.grading_configuration_versions
    set definition_json = '{"components":[{"key":"tampered"}]}'::jsonb
    where id = v_ver_a;
    raise exception 'FAIL: published config definition was mutated!';
  exception when data_exception then
    raise notice 'PASS 5: Published config immutability enforced.';
  end;

  -- PASS 6: Cross-school Admin B cannot read School A grading config
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin_b, 'role', 'authenticated')::text, true);
  select count(*) into v_count from public.grading_configurations where id = v_cfg_a;
  if v_count <> 0 then
    raise exception 'FAIL: cross-school config leaked!';
  end if;
  raise notice 'PASS 6: Cross-school grading config read denied.';

  -- PASS 7: Audit log rows are append-only (UPDATE/DELETE blocked).
  -- Migration 0012 revokes direct client inserts, so create this fixture as the
  -- database test owner after leaving the authenticated role.
  reset role;
  insert into public.audit_logs (id, school_id, actor_profile_id, action_code, entity_table, entity_id)
  values (v_audit_id, v_school_a, v_admin_a, 'CONFIG_DRAFT_CREATED', 'grading_configuration_versions', v_ver_a);

  begin
    update public.audit_logs set action_code = 'TAMPERED' where id = v_audit_id;
    raise exception 'FAIL: audit log update succeeded!';
  exception when others then
    if sqlerrm like 'FAIL:%' then
      raise;
    end if;
    raise notice 'PASS 7: Audit log immutability enforced.';
  end;
end $$;

rollback;
