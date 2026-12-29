-- EduCore behavioral test 0025: roster authorization and atomic approval.
-- Requires the existing synthetic WP2RACE fixture in the disposable preview project.
-- Every fixture mutation is rolled back; never run against production.
begin;

do $$
declare
  v_school uuid;
  v_adviser uuid := 'bbbbbbbb-0000-4000-8000-000000000010';
  v_admin uuid := 'bbbbbbbb-0000-4000-8000-000000000012';
  v_adviser_membership uuid := 'bbbbbbbb-0000-4000-8000-000000000020';
  v_year uuid := gen_random_uuid();
  v_grade uuid := gen_random_uuid();
  v_teacher uuid := gen_random_uuid();
  v_section uuid := gen_random_uuid();
  v_batch uuid;
  v_batch_atomic uuid;
  v_duplicate_batch uuid;
  v_duplicate_row uuid;
  v_row uuid;
  v_row_a uuid;
  v_row_b uuid;
  v_student uuid;
  v_visible_row record;
  v_before_students integer;
  v_before_enrollments integer;
  v_added integer;
  v_code text := replace(gen_random_uuid()::text, '-', '');
begin
  select id into v_school from public.schools where code = 'WP2RACE';
  if v_school is null then
    raise exception 'Required synthetic WP2RACE school fixture is missing.';
  end if;
  if not exists (select 1 from public.school_memberships where id = v_adviser_membership and school_id = v_school)
     or not exists (select 1 from public.school_memberships where profile_id = v_admin and school_id = v_school and status = 'active') then
    raise exception 'Required synthetic adviser/admin memberships are missing.';
  end if;

  -- Temporarily turn the synthetic platform profile into an ordinary adviser.
  -- The outer transaction restores its original role automatically.
  update public.membership_roles
     set is_active = false
   where school_id = v_school and membership_id = v_adviser_membership and is_active;
  insert into public.membership_roles (school_id, membership_id, role_id, effective_from, is_active)
  select v_school, v_adviser_membership, id, current_date, true
  from public.role_definitions where role_key = 'class_adviser';

  insert into public.teacher_profiles (school_id, membership_id, position_title, department, employment_status)
  values (v_school, v_adviser_membership, 'Synthetic Adviser', 'Testing', 'active')
  returning id into v_teacher;

  insert into public.school_years (id, school_id, code, label, start_date, end_date, status)
  values (v_year, v_school, 'TEST-' || v_code, 'Roster Test Year', current_date, current_date + 300, 'active');

  insert into public.grade_levels (id, school_id, code, label, stage, sort_order, is_active)
  values (v_grade, v_school, 'TEST-' || v_code, 'Roster Test Grade', 'elementary', 98, true);

  insert into public.sections (id, school_id, school_year_id, grade_level_id, name, adviser_teacher_id, capacity, status)
  values (v_section, v_school, v_year, v_grade, 'Roster Test ' || left(v_code, 8), v_teacher, 3, 'active');

  -- The school administrator grants the section-scoped roster permission.
  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  perform public.set_section_roster_editor(v_school, v_section, true);

  -- A school member with no section grant cannot draft this section.
  perform set_config('request.jwt.claim.sub', 'bbbbbbbb-0000-4000-8000-000000000011', true);
  begin
    perform public.create_roster_import(
      v_school, v_year, v_grade, v_section, 'paste', 'surname-first', 'test-1',
      'Unauthorized Learner',
      '[{"line_number":1,"source_line":"Unauthorized Learner","first_name":"Unauthorized","last_name":"Learner"}]'::jsonb
    );
    raise exception 'FAIL: unrelated school member created a roster draft.';
  exception when insufficient_privilege then
    null;
  end;

  -- Adviser may create and correct a draft, but cannot resolve identity.
  perform set_config('request.jwt.claim.sub', v_adviser::text, true);
  v_batch := public.create_roster_import(
    v_school, v_year, v_grade, v_section, 'paste', 'surname-first', 'test-1',
    'Dela Cruz, Ana',
    '[{"line_number":1,"source_line":"Dela Cruz, Ana","first_name":"Ana","last_name":"Dela Cruz"}]'::jsonb
  );
  select id into v_row from public.roster_import_rows where batch_id = v_batch;

  perform public.update_roster_import_row(
    v_row, 1, 'Ana', '', 'Dela Cruz', '', true, 'pending', null, null, null
  );

  begin
    perform public.update_roster_import_row(
      v_row, 2, 'Ana', '', 'Dela Cruz', '', true, 'create_new', 'TEST-' || v_code, null, null
    );
    raise exception 'FAIL: adviser resolved a learner identity.';
  exception when insufficient_privilege then
    null;
  end;

  perform public.submit_roster_import(v_batch);

  -- Only the administrator can resolve identity and approve enrollment.
  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  perform public.update_roster_import_row(
    v_row, 2, 'Ana', '', 'Dela Cruz', '', true, 'create_new', 'TEST-' || v_code, null, null
  );

  -- The adviser may see workflow state but must not receive administrator
  -- identity-resolution fields in the actual database response.
  perform set_config('request.jwt.claim.sub', v_adviser::text, true);
  select * into v_visible_row
  from public.get_roster_import_rows(v_batch) as rr
  where rr.id = v_row;
  if v_visible_row.student_number is not null
     or v_visible_row.existing_student_id is not null
     or v_visible_row.match_override_reason is not null then
    raise exception 'FAIL: adviser received a protected identity-resolution field.';
  end if;

  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  select * into v_visible_row
  from public.get_roster_import_rows(v_batch) as rr
  where rr.id = v_row;
  if v_visible_row.student_number is null then
    raise exception 'FAIL: administrator did not receive the resolved student number.';
  end if;

  perform set_config('request.jwt.claim.sub', v_adviser::text, true);
  begin
    perform public.approve_roster_import(v_batch);
    raise exception 'FAIL: adviser approved enrollment.';
  exception when insufficient_privilege then
    null;
  end;

  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  v_added := public.approve_roster_import(v_batch);
  if v_added <> 1 then
    raise exception 'FAIL: expected one new enrollment; got %.', v_added;
  end if;
  if not exists (
    select 1 from public.roster_import_batches
    where id = v_batch and status = 'approved' and approved_by = v_admin
  ) then
    raise exception 'FAIL: successful approval did not finalize batch state.';
  end if;
  select enrolled_student_id into v_student from public.roster_import_rows where id = v_row;
  if v_student is null or not exists (
    select 1 from public.student_section_enrollments
    where school_id = v_school and student_id = v_student
      and school_year_id = v_year and section_id = v_section and enrollment_status = 'active'
  ) then
    raise exception 'FAIL: approved row has no corresponding active enrollment.';
  end if;

  -- Duplicate-name protection: same-name new identity is rejected without a reason.
  insert into public.student_profiles (school_id, student_number, first_name, last_name)
  values (v_school, 'EXIST-' || v_code, 'Repeat', 'Person');

  v_duplicate_batch := public.create_roster_import(
    v_school, v_year, v_grade, v_section, 'paste', 'surname-first', 'test-1',
    'Person, Repeat',
    '[{"line_number":1,"source_line":"Person, Repeat","first_name":"Repeat","last_name":"Person"}]'::jsonb
  );
  select id into v_duplicate_row from public.roster_import_rows where batch_id = v_duplicate_batch;
  perform public.update_roster_import_row(
    v_duplicate_row, 1, 'Repeat', '', 'Person', '', true, 'create_new', 'DUP-' || v_code, null, null
  );
  perform public.submit_roster_import(v_duplicate_batch);

  select count(*) into v_before_students from public.student_profiles where school_id = v_school;
  select count(*) into v_before_enrollments from public.student_section_enrollments
    where school_id = v_school and school_year_id = v_year and section_id = v_section and enrollment_status = 'active';
  begin
    perform public.approve_roster_import(v_duplicate_batch);
    raise exception 'FAIL: possible duplicate identity was approved without an override reason.';
  exception when unique_violation then
    null;
  end;
  if (select count(*) from public.student_profiles where school_id = v_school) <> v_before_students
     or (select count(*) from public.student_section_enrollments
         where school_id = v_school and school_year_id = v_year and section_id = v_section and enrollment_status = 'active') <> v_before_enrollments
     or (select status from public.roster_import_batches where id = v_duplicate_batch) <> 'submitted' then
    raise exception 'FAIL: duplicate rejection left partial writes or changed batch state.';
  end if;

  perform public.update_roster_import_row(
    v_duplicate_row, 2, 'Repeat', '', 'Person', '', true, 'create_new', 'DUP-' || v_code,
    null, 'Registrar verified this is a different learner.'
  );
  v_added := public.approve_roster_import(v_duplicate_batch);
  if v_added <> 1 then
    raise exception 'FAIL: explicit duplicate override did not allow the reviewed new identity.';
  end if;

  -- Atomicity: two new learners are approved with only one remaining seat.
  -- The first row would fit; the second exceeds capacity. Neither may persist.
  v_batch_atomic := public.create_roster_import(
    v_school, v_year, v_grade, v_section, 'paste', 'surname-first', 'test-1',
    'Test One' || E'\n' || 'Test Two',
    '[{"line_number":1,"source_line":"Test One","first_name":"One","last_name":"Test"},{"line_number":2,"source_line":"Test Two","first_name":"Two","last_name":"Test"}]'::jsonb
  );
  select id into v_row_a from public.roster_import_rows where batch_id = v_batch_atomic and line_number = 1;
  select id into v_row_b from public.roster_import_rows where batch_id = v_batch_atomic and line_number = 2;

  perform public.update_roster_import_row(v_row_a, 1, 'One', '', 'Test', '', true, 'create_new', 'TEST-A-' || v_code, null, null);
  perform public.update_roster_import_row(v_row_b, 1, 'Two', '', 'Test', '', true, 'create_new', 'TEST-B-' || v_code, null, null);
  perform public.submit_roster_import(v_batch_atomic);

  select count(*) into v_before_students from public.student_profiles where school_id = v_school;
  select count(*) into v_before_enrollments from public.student_section_enrollments
    where school_id = v_school and school_year_id = v_year and section_id = v_section and enrollment_status = 'active';

  begin
    perform public.approve_roster_import(v_batch_atomic);
    raise exception 'FAIL: approval unexpectedly exceeded section capacity.';
  exception when check_violation then
    null;
  end;

  if (select count(*) from public.student_profiles where school_id = v_school) <> v_before_students
     or (select count(*) from public.student_section_enrollments
         where school_id = v_school and school_year_id = v_year and section_id = v_section and enrollment_status = 'active') <> v_before_enrollments
     or (select status from public.roster_import_batches where id = v_batch_atomic) <> 'submitted' then
    raise exception 'FAIL: failed approval left partial learner/enrollment writes or changed batch state.';
  end if;

  raise notice 'PASS: adviser/admin boundaries, successful approval, and duplicate-identity override and capacity-failure atomicity.';
end;
$$;

rollback;
