-- EduCore Runtime Persona Test 0016:
-- Student and guardian accounts can read only their linked OFFICIAL report snapshots.
-- Uses synthetic auth identities and rolls back every inserted record.
-- Run after migrations 0001-0022 with a privileged PostgreSQL connection.

begin;

do $$
declare
  v_school uuid := '61616161-6161-4161-8161-616161616161';
  v_admin uuid := 'a1111111-1111-4111-8111-111111111111';
  v_student_a_user uuid := 'a2222222-2222-4222-8222-222222222222';
  v_student_b_user uuid := 'a3333333-3333-4333-8333-333333333333';
  v_guardian_a_user uuid := 'a4444444-4444-4444-8444-444444444444';
  v_guardian_b_user uuid := 'a5555555-5555-4555-8555-555555555555';
  v_student_a uuid := 'b1111111-1111-4111-8111-111111111111';
  v_student_b uuid := 'b2222222-2222-4222-8222-222222222222';
  v_guardian_a uuid := 'c1111111-1111-4111-8111-111111111111';
  v_guardian_b uuid := 'c2222222-2222-4222-8222-222222222222';
  v_visible integer;
  v_draft_snapshot uuid;
begin
  -- Synthetic auth users and profiles.
  insert into auth.users (id, email) values
    (v_admin, 'runtime-admin@example.invalid'),
    (v_student_a_user, 'runtime-student-a@example.invalid'),
    (v_student_b_user, 'runtime-student-b@example.invalid'),
    (v_guardian_a_user, 'runtime-guardian-a@example.invalid'),
    (v_guardian_b_user, 'runtime-guardian-b@example.invalid');

  insert into public.schools (id, code, name, school_type) values
    (v_school, 'RUNTIME_RLS', 'Synthetic Runtime RLS School', 'private');

  insert into public.profiles (id, email, display_name) values
    (v_admin, 'runtime-admin@example.invalid', 'Synthetic Runtime Admin'),
    (v_student_a_user, 'runtime-student-a@example.invalid', 'Synthetic Student A'),
    (v_student_b_user, 'runtime-student-b@example.invalid', 'Synthetic Student B'),
    (v_guardian_a_user, 'runtime-guardian-a@example.invalid', 'Synthetic Guardian A'),
    (v_guardian_b_user, 'runtime-guardian-b@example.invalid', 'Synthetic Guardian B');

  insert into public.student_profiles (
    id, school_id, student_number, auth_user_id, first_name, last_name, status
  ) values
    (v_student_a, v_school, 'RLS-STU-001', v_student_a_user, 'Student', 'Alpha', 'active'),
    (v_student_b, v_school, 'RLS-STU-002', v_student_b_user, 'Student', 'Beta', 'active');

  insert into public.guardian_profiles (
    id, school_id, auth_user_id, full_name, email, status
  ) values
    (v_guardian_a, v_school, v_guardian_a_user, 'Guardian Alpha', 'runtime-guardian-a@example.invalid', 'active'),
    (v_guardian_b, v_school, v_guardian_b_user, 'Guardian Beta', 'runtime-guardian-b@example.invalid', 'active');

  -- Guardian A is linked only to Student A. Guardian B has no learner link.
  insert into public.student_guardians (
    school_id, student_id, guardian_id, relationship, can_view_records, is_active
  ) values (
    v_school, v_student_a, v_guardian_a, 'parent', true, true
  );

  -- The snapshot preparation trigger requires the actor to match generated_by.
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', v_admin::text, 'role', 'service_role')::text,
    true
  );

  -- Seed historical official rows as the database owner. This is test-fixture setup only;
  -- restore the ALWAYS guard before testing normal access or attempted promotion.
  alter table public.report_snapshots disable trigger trg_00_report_snapshots_official_guard;

  insert into public.report_snapshots (
    school_id, report_type, is_official, student_id,
    payload_json, payload_checksum, generated_by
  ) values
    (
      v_school, 'student_progress', true, v_student_a,
      jsonb_build_object('synthetic', true, 'learner', 'A', 'publication', 'official'),
      repeat('0', 64), v_admin
    ),
    (
      v_school, 'student_progress', false, v_student_a,
      jsonb_build_object('synthetic', true, 'learner', 'A', 'publication', 'draft'),
      repeat('0', 64), v_admin
    ),
    (
      v_school, 'student_progress', true, v_student_b,
      jsonb_build_object('synthetic', true, 'learner', 'B', 'publication', 'official'),
      repeat('0', 64), v_admin
    );

  alter table public.report_snapshots
    enable always trigger trg_00_report_snapshots_official_guard;

  select id into v_draft_snapshot
  from public.report_snapshots
  where school_id = v_school and payload_json ->> 'publication' = 'draft'
  limit 1;

  if v_draft_snapshot is null then
    raise exception 'FAIL: ordinary snapshot fixture was not created.';
  end if;

  -- Ordinary rows cannot be promoted into official records.
  begin
    update public.report_snapshots set is_official = true where id = v_draft_snapshot;
    raise exception 'FAIL: ordinary-to-official snapshot transition was allowed.';
  exception when sqlstate '55000' then
    null;
  end;

  -- New official snapshot insertion is blocked, including privileged RPC paths.
  begin
    insert into public.report_snapshots (is_official) values (true);
    raise exception 'FAIL: official snapshot insertion was allowed.';
  exception when sqlstate '55000' then
    null;
  end;

  -- Student A: exactly one visible row (own official snapshot); draft excluded.
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', v_student_a_user::text, 'role', 'authenticated')::text,
    true
  );
  set local role authenticated;
  select count(*) into v_visible
  from public.report_snapshots
  where school_id = v_school;
  if v_visible <> 1 then
    raise exception 'FAIL: Student A expected 1 own official snapshot, saw %.', v_visible;
  end if;

  -- Student B: sees only their own official snapshot, never Student A's.
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', v_student_b_user::text, 'role', 'authenticated')::text,
    true
  );
  select count(*) into v_visible
  from public.report_snapshots
  where school_id = v_school;
  if v_visible <> 1 then
    raise exception 'FAIL: Student B expected 1 own official snapshot, saw %.', v_visible;
  end if;

  -- Guardian A: sees the linked learner's official snapshot only.
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', v_guardian_a_user::text, 'role', 'authenticated')::text,
    true
  );
  select count(*) into v_visible
  from public.report_snapshots
  where school_id = v_school;
  if v_visible <> 1 then
    raise exception 'FAIL: Guardian A expected 1 linked official snapshot, saw %.', v_visible;
  end if;

  -- Guardian B: no student link means no report access.
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', v_guardian_b_user::text, 'role', 'authenticated')::text,
    true
  );
  select count(*) into v_visible
  from public.report_snapshots
  where school_id = v_school;
  if v_visible <> 0 then
    raise exception 'FAIL: Unlinked Guardian B expected 0 snapshots, saw %.', v_visible;
  end if;

  raise notice 'PASS: Student and guardian persona RLS checks; own/link-only official snapshots, drafts and unrelated learners hidden.';
end;
$$;

rollback;
