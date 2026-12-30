-- EduCore Phase 1C Verification Test: Academic Structure, Flexible Enrollment,
-- LRN Isolation & Multi-Role RLS (Admin, Principal, Teacher, Adviser, Student, Parent)
--
-- IMPORTANT:
--   - Uses SYNTHETIC UUIDs, names, and placeholder LRNs only (RA 10173 compliant).
--   - Wrapped in BEGIN; ... ROLLBACK; so ZERO test records persist after running.
--   - Do NOT run in a shared production schema without verifying Migrations 0001–0006 first.

begin;
-- Migration 0030 onwards forbids assigning school_admin directly. This fixture
-- needs a ready-made admin, so the guard is switched off only inside this
-- rolled-back transaction. The guard itself is tested in 0024 and 0025.
alter table public.membership_roles disable trigger trg_membership_roles_protect_school_admin;


do $$
declare
  -- Schools
  v_school_a uuid := '11111111-1111-4111-8111-111111111101';
  v_school_b uuid := '22222222-2222-4222-8222-222222222202';

  -- Users (synthetic auth identities)
  v_admin_a    uuid := 'aaaa0001-0000-4000-8000-000000000001';
  v_princ_a    uuid := 'aaaa0002-0000-4000-8000-000000000002';
  v_teacher_a1 uuid := 'aaaa0003-0000-4000-8000-000000000003';
  v_teacher_a2 uuid := 'aaaa0004-0000-4000-8000-000000000004';
  v_adviser_a  uuid := 'aaaa0005-0000-4000-8000-000000000005';
  v_student_u1 uuid := 'aaaa0006-0000-4000-8000-000000000006';
  v_parent_u1  uuid := 'aaaa0007-0000-4000-8000-000000000007';
  v_admin_b    uuid := 'bbbb0001-0000-4000-8000-000000000001';

  -- Memberships
  v_mem_admin_a    uuid := 'c0000001-0000-4000-8000-000000000001';
  v_mem_princ_a    uuid := 'c0000002-0000-4000-8000-000000000002';
  v_mem_teacher_a1 uuid := 'c0000003-0000-4000-8000-000000000003';
  v_mem_teacher_a2 uuid := 'c0000004-0000-4000-8000-000000000004';
  v_mem_adviser_a  uuid := 'c0000005-0000-4000-8000-000000000005';
  v_mem_admin_b    uuid := 'd0000001-0000-4000-8000-000000000001';

  -- Teacher profiles
  v_tp_a1      uuid := 'e0000001-0000-4000-8000-000000000001';
  v_tp_a2      uuid := 'e0000002-0000-4000-8000-000000000002';
  v_tp_adviser uuid := 'e0000003-0000-4000-8000-000000000003';

  -- Roles
  v_r_admin   uuid;
  v_r_princ   uuid;
  v_r_teacher uuid;
  v_r_adviser uuid;

  -- Academic entities
  v_sy_a_4q  uuid := 'f0000001-0000-4000-8000-000000000001';
  v_sy_a_3t  uuid := 'f0000002-0000-4000-8000-000000000002';
  v_per_q1   uuid := 'f1000001-0000-4000-8000-000000000001';
  v_per_q2   uuid := 'f1000002-0000-4000-8000-000000000002';
  v_per_q3   uuid := 'f1000003-0000-4000-8000-000000000003';
  v_per_q4   uuid := 'f1000004-0000-4000-8000-000000000004';
  v_per_t1   uuid := 'f1000011-0000-4000-8000-000000000011';
  v_per_t2   uuid := 'f1000012-0000-4000-8000-000000000012';
  v_per_t3   uuid := 'f1000013-0000-4000-8000-000000000013';

  v_gl_g11   uuid := 'f2000001-0000-4000-8000-000000000001';
  v_curr_glb uuid := 'f3000001-0000-4000-8000-000000000001';
  v_curr_b   uuid := 'f3000002-0000-4000-8000-000000000002';
  v_cv_glb   uuid := 'f3100001-0000-4000-8000-000000000001';
  v_cv_b     uuid := 'f3100002-0000-4000-8000-000000000002';
  v_la_math  uuid := 'f4000001-0000-4000-8000-000000000001';
  v_la_sci   uuid := 'f4000002-0000-4000-8000-000000000002';
  v_sec_a1   uuid := 'f5000001-0000-4000-8000-000000000001';
  v_sec_a2   uuid := 'f5000002-0000-4000-8000-000000000002';
  v_off_a1   uuid := 'f6000001-0000-4000-8000-000000000001';
  v_off_a2   uuid := 'f6000002-0000-4000-8000-000000000002';

  -- Students & Guardians
  v_stu_1    uuid := 'f7000001-0000-4000-8000-000000000001';
  v_stu_2    uuid := 'f7000002-0000-4000-8000-000000000002';
  v_grd_1    uuid := 'f8000001-0000-4000-8000-000000000001';

  -- Helpers
  v_count   integer;
  v_lrn     text;
  v_blocked boolean;
begin
  -- Seed minimal synthetic auth users
  insert into auth.users (id, email) values
    (v_admin_a,    'synth-admin-a@example.invalid'),
    (v_princ_a,    'synth-princ-a@example.invalid'),
    (v_teacher_a1, 'synth-teacher-a1@example.invalid'),
    (v_teacher_a2, 'synth-teacher-a2@example.invalid'),
    (v_adviser_a,  'synth-adviser-a@example.invalid'),
    (v_student_u1, 'synth-student-1@example.invalid'),
    (v_parent_u1,  'synth-parent-1@example.invalid'),
    (v_admin_b,    'synth-admin-b@example.invalid');

  insert into public.schools (id, code, name, school_type) values
    (v_school_a, 'SYNTH_AC_A', 'Synthetic Academy Alpha', 'public'),
    (v_school_b, 'SYNTH_AC_B', 'Synthetic Academy Beta', 'private');

  insert into public.profiles (id, email, display_name) values
    (v_admin_a,    'synth-admin-a@example.invalid',    'Admin Alpha'),
    (v_princ_a,    'synth-princ-a@example.invalid',    'Principal Alpha'),
    (v_teacher_a1, 'synth-teacher-a1@example.invalid', 'Teacher A1'),
    (v_teacher_a2, 'synth-teacher-a2@example.invalid', 'Teacher A2'),
    (v_adviser_a,  'synth-adviser-a@example.invalid',  'Adviser A'),
    (v_student_u1, 'synth-student-1@example.invalid',  'Student One'),
    (v_parent_u1,  'synth-parent-1@example.invalid',   'Parent One'),
    (v_admin_b,    'synth-admin-b@example.invalid',    'Admin Beta');

  insert into public.school_memberships (id, school_id, profile_id, status) values
    (v_mem_admin_a,    v_school_a, v_admin_a,    'active'),
    (v_mem_princ_a,    v_school_a, v_princ_a,    'active'),
    (v_mem_teacher_a1, v_school_a, v_teacher_a1, 'active'),
    (v_mem_teacher_a2, v_school_a, v_teacher_a2, 'active'),
    (v_mem_adviser_a,  v_school_a, v_adviser_a,  'active'),
    (v_mem_admin_b,    v_school_b, v_admin_b,    'active');

  select id into v_r_admin   from public.role_definitions where school_id is null and role_key = 'school_admin';
  select id into v_r_princ   from public.role_definitions where school_id is null and role_key = 'principal';
  select id into v_r_teacher from public.role_definitions where school_id is null and role_key = 'teacher';
  select id into v_r_adviser from public.role_definitions where school_id is null and role_key = 'class_adviser';

  insert into public.membership_roles (school_id, membership_id, role_id) values
    (v_school_a, v_mem_admin_a,    v_r_admin),
    (v_school_a, v_mem_princ_a,    v_r_princ),
    (v_school_a, v_mem_teacher_a1, v_r_teacher),
    (v_school_a, v_mem_teacher_a2, v_r_teacher),
    (v_school_a, v_mem_adviser_a,  v_r_adviser),
    (v_school_b, v_mem_admin_b,    v_r_admin);

  insert into public.teacher_profiles (id, school_id, membership_id, employee_number) values
    (v_tp_a1,      v_school_a, v_mem_teacher_a1, 'EMP-A1'),
    (v_tp_a2,      v_school_a, v_mem_teacher_a2, 'EMP-A2'),
    (v_tp_adviser, v_school_a, v_mem_adviser_a,  'EMP-ADV');

  -- TEST 1: Configurable calendars (4-quarter AND 3-term school years coexist in one school).
  insert into public.school_years (id, school_id, code, label, start_date, end_date, status) values
    (v_sy_a_4q, v_school_a, 'SY2627_Q', 'SY 2026-2027 (4 Quarters)', '2026-06-01', '2027-03-31', 'active'),
    (v_sy_a_3t, v_school_a, 'SY2728_T', 'SY 2027-2028 (3 Terms)',    '2027-06-01', '2028-03-31', 'planned');

  insert into public.academic_periods (id, school_id, school_year_id, code, label, period_type, sequence_no, start_date, end_date) values
    (v_per_q1, v_school_a, v_sy_a_4q, 'Q1', 'Quarter 1', 'quarter', 1, '2026-06-01', '2026-08-15'),
    (v_per_q2, v_school_a, v_sy_a_4q, 'Q2', 'Quarter 2', 'quarter', 2, '2026-08-16', '2026-10-31'),
    (v_per_q3, v_school_a, v_sy_a_4q, 'Q3', 'Quarter 3', 'quarter', 3, '2026-11-01', '2027-01-15'),
    (v_per_q4, v_school_a, v_sy_a_4q, 'Q4', 'Quarter 4', 'quarter', 4, '2027-01-16', '2027-03-31'),
    (v_per_t1, v_school_a, v_sy_a_3t, 'T1', 'Term 1',    'term',    1, '2027-06-01', '2027-09-10'),
    (v_per_t2, v_school_a, v_sy_a_3t, 'T2', 'Term 2',    'term',    2, '2027-09-11', '2027-12-20'),
    (v_per_t3, v_school_a, v_sy_a_3t, 'T3', 'Term 3',    'term',    3, '2028-01-05', '2028-03-31');
  raise notice 'PASS 1: 4-quarter and 3-term school years coexist cleanly.';

  -- Grade level, global curriculum, and School B private curriculum.
  insert into public.grade_levels (id, school_id, code, label, stage, sort_order) values
    (v_gl_g11, v_school_a, 'G11', 'Grade 11', 'senior_high', 11);

  insert into public.curricula (id, school_id, code, title) values
    (v_curr_glb, null,       'SYNTH_GLB_CURR', 'Synthetic Global Curriculum'),
    (v_curr_b,   v_school_b, 'SYNTH_B_CURR',   'Synthetic Private School B Curriculum');

  insert into public.curriculum_versions (id, school_id, curriculum_id, version_label, effective_date) values
    (v_cv_glb, null,       v_curr_glb, 'v1', '2026-06-01'),
    (v_cv_b,   v_school_b, v_curr_b,   'v1', '2026-06-01');

  -- TEST 2: School A can reference global curriculum_version (school_id IS NULL).
  insert into public.learning_areas (id, school_id, curriculum_version_id, code, title) values
    (v_la_math, v_school_a, v_cv_glb, 'GEN_MATH', 'General Mathematics'),
    (v_la_sci,  v_school_a, v_cv_glb, 'EARTH_SCI', 'Earth Science');
  raise notice 'PASS 2: School A linked learning areas to global curriculum baseline.';

  -- TEST 3: School A is BLOCKED from referencing School B private curriculum_version.
  v_blocked := false;
  begin
    insert into public.learning_areas (school_id, curriculum_version_id, code, title)
    values (v_school_a, v_cv_b, 'BAD_SUBJ', 'Unauthorized Cross-School Subject');
  exception when check_violation then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'FAIL 3: Cross-school curriculum_version reference was not blocked!';
  end if;
  raise notice 'PASS 3: Cross-school curriculum reference blocked by scope guard trigger.';

  -- Sections & Offerings (Teacher A1 teaches Offering 1 in Sec A1; Teacher A2 teaches Offering 2 in Sec A2)
  insert into public.sections (id, school_id, school_year_id, grade_level_id, name, adviser_teacher_id) values
    (v_sec_a1, v_school_a, v_sy_a_4q, v_gl_g11, '11 - Rizal',     v_tp_adviser),
    (v_sec_a2, v_school_a, v_sy_a_4q, v_gl_g11, '11 - Bonifacio', null);

  insert into public.class_offerings (id, school_id, academic_period_id, section_id, learning_area_id, primary_teacher_id) values
    (v_off_a1, v_school_a, v_per_q1, v_sec_a1, v_la_math, v_tp_a1),
    (v_off_a2, v_school_a, v_per_q1, v_sec_a2, v_la_sci,  v_tp_a2);

  -- Students + isolated synthetic LRN + Guardian
  insert into public.student_profiles (id, school_id, student_number, auth_user_id, first_name, last_name) values
    (v_stu_1, v_school_a, 'SYN-2026-0001', v_student_u1, 'Juan',  'Dela Cruz'),
    (v_stu_2, v_school_a, 'SYN-2026-0002', null,         'Maria', 'Santos');

  insert into public.student_identifiers (student_id, school_id, deped_lrn, lrn_verification_status) values
    (v_stu_1, v_school_a, '000000000001', 'unverified'),
    (v_stu_2, v_school_a, '000000000002', 'unverified');

  insert into public.guardian_profiles (id, school_id, auth_user_id, full_name) values
    (v_grd_1, v_school_a, v_parent_u1, 'Parent Dela Cruz');

  insert into public.student_guardians (school_id, student_id, guardian_id, relationship, can_view_records) values
    (v_school_a, v_stu_1, v_grd_1, 'Mother', true);

  -- Student 1 homeroom = Sec A1; Student 2 homeroom = Sec A2
  insert into public.student_section_enrollments (school_id, student_id, school_year_id, section_id, enrollment_status) values
    (v_school_a, v_stu_1, v_sy_a_4q, v_sec_a1, 'active'),
    (v_school_a, v_stu_2, v_sy_a_4q, v_sec_a2, 'active');

  -- TEST 4: Duplicate active homeroom section enrollment in same year is blocked.
  v_blocked := false;
  begin
    insert into public.student_section_enrollments (school_id, student_id, school_year_id, section_id, enrollment_status)
    values (v_school_a, v_stu_1, v_sy_a_4q, v_sec_a2, 'active');
  exception when unique_violation then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'FAIL 4: Duplicate active homeroom enrollment was not blocked!';
  end if;
  raise notice 'PASS 4: Duplicate active homeroom enrollment blocked.';

  -- TEST 5: Flexible subject-level enrollment allows Student 1 (Sec A1) to ALSO enroll in Offering 2 (Sec A2, irregular SHS).
  insert into public.student_subject_enrollments (school_id, student_id, class_offering_id, enrollment_type) values
    (v_school_a, v_stu_1, v_off_a1, 'regular'),
    (v_school_a, v_stu_1, v_off_a2, 'irregular'),
    (v_school_a, v_stu_2, v_off_a2, 'regular');
  raise notice 'PASS 5: Subject-level cross-section enrollment succeeded for irregular SHS student.';

  -- -------------------------------------------------------------------------
  -- RLS PERSONA TESTS (switch role to authenticated + JWT sub)
  -- -------------------------------------------------------------------------

  -- TEST 6: School Admin A sees School A LRNs and manages School A academics.
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin_a::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into v_count from public.student_identifiers where school_id = v_school_a;
  if v_count <> 2 then
    raise exception 'FAIL 6a: Admin A expected 2 LRNs, saw %', v_count;
  end if;
  -- Admin A cannot edit global curriculum.
  update public.curricula set title = 'Tampered Global' where id = v_curr_glb;
  if found then
    raise exception 'FAIL 6b: Admin A tampered with global curriculum!';
  end if;
  raise notice 'PASS 6: School Admin A sees own LRNs and cannot edit global curricula.';

  -- TEST 7: School Admin B sees ZERO School A students, offerings, or LRNs.
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin_b::text, 'role', 'authenticated')::text, true);
  select count(*) into v_count from public.student_profiles where school_id = v_school_a;
  if v_count <> 0 then
    raise exception 'FAIL 7a: Cross-school leak — Admin B saw % School A students!', v_count;
  end if;
  select count(*) into v_count from public.student_identifiers where school_id = v_school_a;
  if v_count <> 0 then
    raise exception 'FAIL 7b: Cross-school leak — Admin B saw % School A LRNs!', v_count;
  end if;
  raise notice 'PASS 7: Cross-school isolation verified (Admin B sees 0 School A rows & LRNs).';

  -- TEST 8: Principal A has read access to School A LRNs, cannot modify LRNs.
  perform set_config('request.jwt.claims', json_build_object('sub', v_princ_a::text, 'role', 'authenticated')::text, true);
  select count(*) into v_count from public.student_identifiers where school_id = v_school_a;
  if v_count <> 2 then
    raise exception 'FAIL 8a: Principal A expected 2 LRNs, saw %', v_count;
  end if;
  v_blocked := false;
  begin
    update public.student_identifiers set deped_lrn = '000000000099' where student_id = v_stu_1;
    if not found then v_blocked := true; end if;
  exception when insufficient_privilege then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'FAIL 8b: Principal A mutated LRN without students.manage_lrn!';
  end if;
  raise notice 'PASS 8: Principal A has read-only LRN access.';

  -- TEST 9: Teacher A1 sees assigned Offering 1 ONLY and ZERO LRN rows (even via view).
  perform set_config('request.jwt.claims', json_build_object('sub', v_teacher_a1::text, 'role', 'authenticated')::text, true);
  select count(*) into v_count from public.class_offerings;
  if v_count <> 1 then
    raise exception 'FAIL 9a: Teacher A1 expected 1 offering, saw %', v_count;
  end if;
  select count(*) into v_count from public.student_identifiers;
  if v_count <> 0 then
    raise exception 'FAIL 9b: Teacher A1 saw % LRN rows!', v_count;
  end if;
  select deped_lrn into v_lrn from public.student_profiles_with_lrn where id = v_stu_1;
  if v_lrn is not null then
    raise exception 'FAIL 9c: Teacher A1 leaked LRN via view!';
  end if;
  select count(*) into v_count from public.student_profiles;
  if v_count <> 1 then
    raise exception 'FAIL 9d: Teacher A1 expected 1 enrolled student (Stu 1), saw %', v_count;
  end if;
  raise notice 'PASS 9: Teacher A1 scoped strictly to assigned offering with LRN masked/denied.';

  -- TEST 10: Class Adviser sees advisory section (Sec A1) and ZERO unrelated section (Sec A2) & ZERO LRNs.
  perform set_config('request.jwt.claims', json_build_object('sub', v_adviser_a::text, 'role', 'authenticated')::text, true);
  select count(*) into v_count from public.sections;
  if v_count <> 1 then
    raise exception 'FAIL 10a: Adviser expected 1 section, saw %', v_count;
  end if;
  select count(*) into v_count from public.student_identifiers;
  if v_count <> 0 then
    raise exception 'FAIL 10b: Adviser saw % LRN rows!', v_count;
  end if;
  raise notice 'PASS 10: Class Adviser scoped to advisory section with LRN denied.';

  -- TEST 11: Student 1 (future portal) sees ONLY own profile and NOT Student 2.
  perform set_config('request.jwt.claims', json_build_object('sub', v_student_u1::text, 'role', 'authenticated')::text, true);
  select count(*) into v_count from public.student_profiles;
  if v_count <> 1 then
    raise exception 'FAIL 11a: Student 1 expected 1 profile (self), saw %', v_count;
  end if;
  select count(*) into v_count from public.student_profiles where id = v_stu_2;
  if v_count <> 0 then
    raise exception 'FAIL 11b: Student 1 saw Student 2 profile!';
  end if;
  raise notice 'PASS 11: Student portal RLS restricts access to own record only.';

  -- TEST 12: Parent 1 (future portal) sees linked child (Student 1) ONLY and NOT Student 2.
  perform set_config('request.jwt.claims', json_build_object('sub', v_parent_u1::text, 'role', 'authenticated')::text, true);
  select count(*) into v_count from public.student_profiles;
  if v_count <> 1 then
    raise exception 'FAIL 12a: Parent 1 expected 1 linked child, saw %', v_count;
  end if;
  select count(*) into v_count from public.student_profiles where id = v_stu_2;
  if v_count <> 0 then
    raise exception 'FAIL 12b: Parent 1 saw unrelated Student 2!';
  end if;
  raise notice 'PASS 12: Parent/Guardian portal RLS restricts access to linked child only.';
end;
$$;

rollback;
