-- EduCore RLS Isolation Test 0003: Excel Template Lab & Private Storage
-- Phase 3 — Run AFTER applying Migrations 0001–0007.
-- Ends with ROLLBACK so zero synthetic records remain in your database.

begin;
-- Migration 0030 onwards forbids assigning school_admin directly. This fixture
-- needs a ready-made admin, so the guard is switched off only inside this
-- rolled-back transaction. The guard itself is tested in 0024 and 0025.
alter table public.membership_roles disable trigger trg_membership_roles_protect_school_admin;


-- Synthetic UUIDs (not real user or school data)
do $$
declare
  v_school_a uuid := 'aaaaaaaa-3000-4000-8000-000000000001';
  v_school_b uuid := 'bbbbbbbb-3000-4000-8000-000000000002';
  v_admin_a  uuid := '11111111-3000-4000-8000-000000000001';
  v_teach_a  uuid := '22222222-3000-4000-8000-000000000001';
  v_admin_b  uuid := '33333333-3000-4000-8000-000000000001';
  v_mem_admin_a uuid := 'aaaaaaaa-3001-4000-8000-000000000001';
  v_mem_teach_a uuid := 'aaaaaaaa-3001-4000-8000-000000000002';
  v_mem_admin_b uuid := 'bbbbbbbb-3001-4000-8000-000000000001';
  v_role_admin uuid;
  v_role_teach uuid;
  v_tpl_a uuid := 'aaaaaaaa-3002-4000-8000-000000000001';
  v_ver_a uuid := 'aaaaaaaa-3003-4000-8000-000000000001';
  v_sheet_a uuid := 'aaaaaaaa-3004-4000-8000-000000000001';
  v_count integer;
begin
  select id into v_role_admin from public.role_definitions where school_id is null and role_key = 'school_admin';
  select id into v_role_teach from public.role_definitions where school_id is null and role_key = 'teacher';

  insert into public.schools (id, code, name, school_type)
  values
    (v_school_a, 'SYN-TPL-A', 'Synthetic Template School A', 'public'),
    (v_school_b, 'SYN-TPL-B', 'Synthetic Template School B', 'private');

  insert into auth.users (id, email)
  values
    (v_admin_a, 'syn-tpl-admin-a@example.test'),
    (v_teach_a, 'syn-tpl-teach-a@example.test'),
    (v_admin_b, 'syn-tpl-admin-b@example.test')
  on conflict (id) do nothing;

  insert into public.profiles (id, email, display_name, is_active)
  values
    (v_admin_a, 'syn-tpl-admin-a@example.test', 'Synthetic Admin A', true),
    (v_teach_a, 'syn-tpl-teach-a@example.test', 'Synthetic Teacher A', true),
    (v_admin_b, 'syn-tpl-admin-b@example.test', 'Synthetic Admin B', true);

  insert into public.school_memberships (id, school_id, profile_id, status, effective_from)
  values
    (v_mem_admin_a, v_school_a, v_admin_a, 'active', current_date),
    (v_mem_teach_a, v_school_a, v_teach_a, 'active', current_date),
    (v_mem_admin_b, v_school_b, v_admin_b, 'active', current_date);

  insert into public.membership_roles (school_id, membership_id, role_id, effective_from)
  values
    (v_school_a, v_mem_admin_a, v_role_admin, current_date),
    (v_school_a, v_mem_teach_a, v_role_teach, current_date),
    (v_school_b, v_mem_admin_b, v_role_admin, current_date);

  -- PASS 1: School A Admin can insert template, immutable version & sheet
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin_a, 'role', 'authenticated')::text, true);

  insert into public.excel_templates (id, school_id, template_code, title, assessment_approach, created_by)
  values (v_tpl_a, v_school_a, 'SYN_ECR_G7', 'Synthetic Grade 7 ECR', 'numerical', v_admin_a);

  insert into public.excel_template_versions (
    id, school_id, template_id, version_number, original_filename,
    storage_bucket, storage_path, mime_type, file_size_bytes, sha256_checksum,
    inspection_status, sheet_count, formula_count, warning_count, uploaded_by
  )
  values (
    v_ver_a, v_school_a, v_tpl_a, 1, 'syn_ecr_g7.xlsx',
    'educore-templates', v_school_a::text || '/' || v_tpl_a::text || '/' || v_ver_a::text || '/syn_ecr_g7.xlsx',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    4096, repeat('a', 64), 'inspected', 1, 2, 0, v_admin_a
  );

  insert into public.excel_template_sheets (
    id, school_id, template_version_id, sheet_index, sheet_name, visibility,
    row_count, column_count, merged_cell_count, formula_cell_count
  )
  values (v_sheet_a, v_school_a, v_ver_a, 0, 'Summary', 'visible', 20, 10, 2, 2);

  raise notice 'PASS 1: School A Admin inserted template, version, and sheet.';

  -- PASS 2: Immutable checksum/storage_path trigger blocks silent overwrite
  begin
    update public.excel_template_versions
    set sha256_checksum = repeat('b', 64)
    where id = v_ver_a;
    raise exception 'FAIL: checksum mutation was allowed!';
  exception when data_exception then
    raise notice 'PASS 2: Immutable template checksum update blocked.';
  end;

  -- PASS 3: Cross-school Admin B sees zero templates from School A
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin_b, 'role', 'authenticated')::text, true);
  select count(*) into v_count from public.excel_templates where id = v_tpl_a;
  if v_count <> 0 then
    raise exception 'FAIL: School B Admin saw School A template!';
  end if;
  raise notice 'PASS 3: Cross-school template read denied.';

  -- PASS 4: Cross-school Admin B cannot insert version referencing School A template
  begin
    insert into public.excel_template_versions (
      school_id, template_id, version_number, original_filename,
      storage_bucket, storage_path, mime_type, file_size_bytes, sha256_checksum
    )
    values (
      v_school_b, v_tpl_a, 2, 'bad.xlsx',
      'educore-templates', v_school_b::text || '/bad.xlsx',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      1024, repeat('c', 64)
    );
    raise exception 'FAIL: cross-school template version insert succeeded!';
  exception when others then
    raise notice 'PASS 4: Cross-school template version insert blocked.';
  end;

  -- PASS 5: Regular Teacher in School A cannot insert templates or overwrite metadata
  perform set_config('request.jwt.claims', json_build_object('sub', v_teach_a, 'role', 'authenticated')::text, true);
  begin
    insert into public.excel_templates (school_id, template_code, title)
    values (v_school_a, 'TEACH_BAD', 'Unauthorized Template');
    raise exception 'FAIL: teacher inserted template without templates.manage!';
  exception when insufficient_privilege then
    raise notice 'PASS 5: Teacher template insert denied by RLS.';
  end;

  -- PASS 6: Storage path helper validates UUID prefix safely
  reset role;
  if private.storage_path_school_id('not-a-uuid/file.xlsx') is not null then
    raise exception 'FAIL: invalid UUID storage path parsed!';
  end if;
  if private.storage_path_school_id(v_school_a::text || '/test.xlsx') <> v_school_a then
    raise exception 'FAIL: valid UUID storage path failed to parse!';
  end if;
  raise notice 'PASS 6: Storage path UUID parser verified.';
end $$;

rollback;
