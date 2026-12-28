-- EduCore Integrity Test 0025: engine approval at approval, publication and revision.
-- Calls the real RPCs with synthetic records; rolled back. Run after migration 0031.

begin;

-- Approval exists only inside this rolled-back test transaction.
update private.grading_engine_versions set status = 'approved', approved_at = now(), revoked_at = null
where engine_version = '1.2.0-deterministic';

-- Synthetic school, teacher, class and two learners.
insert into auth.users (id, email) values
  ('e0000000-0000-4000-8000-000000000001', 'engine-teacher@example.invalid');
insert into public.schools (id, code, name, school_type) values
  ('e1000000-0000-4000-8000-000000000001', 'ENGINE_TEST', 'Synthetic Engine School', 'private');
insert into public.profiles (id, email, display_name) values
  ('e0000000-0000-4000-8000-000000000001', 'engine-teacher@example.invalid', 'Synthetic Teacher');
insert into public.school_memberships (id, school_id, profile_id, status) values
  ('e2000000-0000-4000-8000-000000000001', 'e1000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000001', 'active');
insert into public.membership_roles (school_id, membership_id, role_id)
  select 'e1000000-0000-4000-8000-000000000001', 'e2000000-0000-4000-8000-000000000001', id
  from public.role_definitions where role_key = 'teacher' and school_id is null;

insert into public.school_years (id, school_id, code, label, start_date, end_date, status) values
  ('e3000000-0000-4000-8000-000000000001', 'e1000000-0000-4000-8000-000000000001', '2026-2027', 'SY 2026-2027', '2026-06-01', '2027-04-30', 'active');
insert into public.academic_periods (id, school_id, school_year_id, code, label, sequence_no, start_date, end_date) values
  ('e3100000-0000-4000-8000-000000000001', 'e1000000-0000-4000-8000-000000000001', 'e3000000-0000-4000-8000-000000000001', 'Q1', 'Quarter 1', 1, '2026-06-01', '2026-08-31');
insert into public.grade_levels (id, school_id, code, label, stage, sort_order) values
  ('e3200000-0000-4000-8000-000000000001', 'e1000000-0000-4000-8000-000000000001', 'G10', 'Grade 10', 'junior_high', 10);
insert into public.curricula (id, school_id, code, title) values
  ('e3300000-0000-4000-8000-000000000001', 'e1000000-0000-4000-8000-000000000001', 'ENG-CUR', 'Synthetic Curriculum');
insert into public.curriculum_versions (id, school_id, curriculum_id, version_label, effective_date, status) values
  ('e3400000-0000-4000-8000-000000000001', 'e1000000-0000-4000-8000-000000000001', 'e3300000-0000-4000-8000-000000000001', 'v1', '2026-06-01', 'active');
insert into public.learning_areas (id, school_id, curriculum_version_id, code, title) values
  ('e3500000-0000-4000-8000-000000000001', 'e1000000-0000-4000-8000-000000000001', 'e3400000-0000-4000-8000-000000000001', 'TLE', 'Synthetic TLE');
insert into public.sections (id, school_id, school_year_id, grade_level_id, name) values
  ('e3600000-0000-4000-8000-000000000001', 'e1000000-0000-4000-8000-000000000001', 'e3000000-0000-4000-8000-000000000001', 'e3200000-0000-4000-8000-000000000001', 'Synthetic Section');
insert into public.teacher_profiles (id, school_id, membership_id) values
  ('e4000000-0000-4000-8000-000000000001', 'e1000000-0000-4000-8000-000000000001', 'e2000000-0000-4000-8000-000000000001');
insert into public.class_offerings (id, school_id, academic_period_id, section_id, learning_area_id, primary_teacher_id, status) values
  ('e5000000-0000-4000-8000-000000000001', 'e1000000-0000-4000-8000-000000000001', 'e3100000-0000-4000-8000-000000000001', 'e3600000-0000-4000-8000-000000000001', 'e3500000-0000-4000-8000-000000000001', 'e4000000-0000-4000-8000-000000000001', 'active');
insert into public.teacher_assignments (school_id, teacher_id, class_offering_id, assignment_role, is_active) values
  ('e1000000-0000-4000-8000-000000000001', 'e4000000-0000-4000-8000-000000000001', 'e5000000-0000-4000-8000-000000000001', 'primary', true);
insert into public.student_profiles (id, school_id, student_number, first_name, last_name) values
  ('e6000000-0000-4000-8000-000000000001', 'e1000000-0000-4000-8000-000000000001', 'ENG-001', 'Learner', 'One'),
  ('e6000000-0000-4000-8000-000000000002', 'e1000000-0000-4000-8000-000000000001', 'ENG-002', 'Learner', 'Two');
insert into public.student_subject_enrollments (school_id, student_id, class_offering_id, enrollment_status)
  select school_id, id, 'e5000000-0000-4000-8000-000000000001', 'enrolled'
  from public.student_profiles where school_id = 'e1000000-0000-4000-8000-000000000001';
insert into public.grading_configurations (id, school_id, config_code, title, assessment_approach) values
  ('e7000000-0000-4000-8000-000000000001', 'e1000000-0000-4000-8000-000000000001', 'ENG-CFG', 'Synthetic Config', 'numerical');
insert into public.grading_configuration_versions (id, school_id, configuration_id, version_number, status, definition_json) values
  ('e7100000-0000-4000-8000-000000000001', 'e1000000-0000-4000-8000-000000000001', 'e7000000-0000-4000-8000-000000000001', 1, 'published', '{"synthetic": true, "config_version": 1}');
insert into public.configuration_assignments (school_id, config_version_id, class_offering_id, status) values
  ('e1000000-0000-4000-8000-000000000001', 'e7100000-0000-4000-8000-000000000001', 'e5000000-0000-4000-8000-000000000001', 'active');
insert into public.assessment_items (id, school_id, class_offering_id, config_version_id, component_key, item_code, title, assessment_mode, max_score, sequence_no) values
  ('e8000000-0000-4000-8000-000000000001', 'e1000000-0000-4000-8000-000000000001', 'e5000000-0000-4000-8000-000000000001', 'e7100000-0000-4000-8000-000000000001', 'w', 'W1', 'Synthetic Work', 'numerical', 100, 1);
insert into public.assessment_scores (school_id, assessment_item_id, student_id, score_status, numeric_score)
  select school_id, 'e8000000-0000-4000-8000-000000000001', id, 'recorded', 80
  from public.student_profiles where school_id = 'e1000000-0000-4000-8000-000000000001';

-- Server-style drafts whose input snapshot matches the live configuration and evidence.
insert into public.computed_results (id, school_id, class_offering_id, student_id, config_version_id, engine_version, result_status, final_numeric_grade, input_snapshot_json, snapshot_checksum)
  select ('e9000000-0000-4000-8000-00000000000' || right(sp.student_number, 1))::uuid,
         sp.school_id, 'e5000000-0000-4000-8000-000000000001', sp.id, 'e7100000-0000-4000-8000-000000000001',
         '1.2.0-deterministic', 'draft', 80,
         jsonb_build_object(
           'engine_version', '1.2.0-deterministic',
           'config', '{"synthetic": true, "config_version": 1}'::jsonb,
           'items', jsonb_build_array(jsonb_build_object('item_id', 'e8000000-0000-4000-8000-000000000001', 'component_key', 'w', 'title', 'Synthetic Work', 'assessment_mode', 'numerical', 'max_score', 100)),
           'scores', jsonb_build_array(jsonb_build_object('item_id', 'e8000000-0000-4000-8000-000000000001', 'status', 'recorded', 'numeric_score', sc.numeric_score, 'descriptive_value', null, 'rubric_level_key', null, 'competency_rating', null))
         ),
         repeat('0', 64)
  from public.student_profiles sp
  join public.assessment_scores sc on sc.school_id = sp.school_id and sc.student_id = sp.id
  where sp.school_id = 'e1000000-0000-4000-8000-000000000001';

-- Set one draft's stored and snapshot versions (run as the privileged test role).
create function pg_temp.set_versions(p_student int, p_stored text, p_snapshot text) returns void language sql as $f$
  update public.computed_results
  set engine_version = p_stored,
      input_snapshot_json = jsonb_set(input_snapshot_json, '{engine_version}', to_jsonb(p_snapshot))
  where id = ('e9000000-0000-4000-8000-00000000000' || p_student)::uuid;
$f$;


-- Independent reviewer.
insert into auth.users (id, email) values ('e0000000-0000-4000-8000-000000000002', 'engine-reviewer@example.invalid');
insert into public.profiles (id, email, display_name) values ('e0000000-0000-4000-8000-000000000002', 'engine-reviewer@example.invalid', 'Synthetic Reviewer');
insert into public.school_memberships (id, school_id, profile_id, status) values
  ('e2000000-0000-4000-8000-000000000002', 'e1000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000002', 'active');
insert into public.membership_roles (school_id, membership_id, role_id)
  select 'e1000000-0000-4000-8000-000000000001', 'e2000000-0000-4000-8000-000000000002', id
  from public.role_definitions where role_key = 'principal' and school_id is null;

-- Run one statement as an authenticated user. Returns 'ok' or the error message.
create function pg_temp.run_as(p_user int, p_sql text) returns text language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', format('{"sub":"e0000000-0000-4000-8000-00000000000%s","role":"authenticated"}', p_user), true);
  set local role authenticated;
  execute p_sql;
  reset role;
  return 'ok';
exception when others then
  return sqlerrm;
end;
$f$;

create function pg_temp.expect(p_case text, p_result text, p_expected text) returns void language plpgsql as $f$
begin
  if position(p_expected in p_result) = 0 then
    raise exception 'FAIL %: expected "%", got "%"', p_case, p_expected, p_result;
  end if;
  raise notice 'PASS %', p_case;
end;
$f$;

create function pg_temp.set_status(p_status text) returns void language sql as $f$
  update private.grading_engine_versions
  set status = p_status,
      approved_at = now(),
      revoked_at = case when p_status = 'revoked' then now() end
  where engine_version = '1.2.0-deterministic';
$f$;

create function pg_temp.state() returns text language sql as $f$
  select concat_ws('|',
    (select string_agg(concat_ws(',', id, result_status, engine_version, input_snapshot_json->>'engine_version', finalized_by), ';' order by id)
       from public.computed_results where school_id = 'e1000000-0000-4000-8000-000000000001'),
    (select string_agg(concat_ws(',', status, reviewed_by), ';') from public.grade_submission_batches where school_id = 'e1000000-0000-4000-8000-000000000001'),
    (select count(*) from public.grade_submission_events where school_id = 'e1000000-0000-4000-8000-000000000001'),
    (select count(*) from public.report_snapshots where school_id = 'e1000000-0000-4000-8000-000000000001'),
    (select count(*) from public.audit_logs where school_id = 'e1000000-0000-4000-8000-000000000001'));
$f$;

-- Both mismatch directions on the second learner, so the first is processed before the failure.
create function pg_temp.check_mismatches(p_stage text, p_sql text) returns void language plpgsql as $f$
declare
  v_case record;
  v_before text;
begin
  for v_case in select * from (values
    ('1.2.0-deterministic', '1.0.0-deterministic', 'stored approved, snapshot legacy'),
    ('1.0.0-deterministic', '1.2.0-deterministic', 'stored legacy, snapshot approved')
  ) as c(stored, snap, label)
  loop
    perform pg_temp.set_versions(2, v_case.stored, v_case.snap);
    v_before := pg_temp.state();
    perform pg_temp.expect(p_stage || ' rejects ' || v_case.label, pg_temp.run_as(2, p_sql), 'does not match');
    if pg_temp.state() is distinct from v_before then
      raise exception 'FAIL: rejected % left partial writes.', p_stage;
    end if;
  end loop;
  perform pg_temp.set_versions(2, '1.2.0-deterministic', '1.2.0-deterministic');
end;
$f$;

do $$
declare
  v_school uuid := 'e1000000-0000-4000-8000-000000000001';
  v_batch uuid;
  v_approve text;
  v_publish text;
  v_revise text;
begin
  perform pg_temp.expect('submit', pg_temp.run_as(1, $q$select public.submit_grade_batch('e1000000-0000-4000-8000-000000000001','e5000000-0000-4000-8000-000000000001','["e9000000-0000-4000-8000-000000000001","e9000000-0000-4000-8000-000000000002"]')$q$), 'ok');
  select id into v_batch from public.grade_submission_batches where school_id = v_school;
  v_approve := format('select public.review_grade_submission(%L, ''approved'', '''')', v_batch);
  v_publish := format('select public.publish_grade_submission(%L)', v_batch);

  -- Approval.
  perform pg_temp.set_status('revoked');
  perform pg_temp.expect('approval of revoked version rejected', pg_temp.run_as(2, v_approve), 'is not approved');
  if exists (select 1 from public.computed_results where school_id = v_school and result_status <> 'draft')
     or (select status from public.grade_submission_batches where id = v_batch) <> 'submitted' then
    raise exception 'FAIL: rejected approval left partial writes.';
  end if;
  perform pg_temp.expect('returning stays allowed',
    pg_temp.run_as(2, format('select public.review_grade_submission(%L, ''returned'', ''Recalculate please'')', v_batch)), 'ok');
  update public.grade_submission_batches set status = 'submitted', reviewed_by = null, reviewed_at = null where id = v_batch;
  perform pg_temp.set_status('approved');
  perform pg_temp.check_mismatches('approval', v_approve);
  perform pg_temp.expect('approval of approved version', pg_temp.run_as(2, v_approve), 'ok');

  -- Publication.
  perform pg_temp.set_status('revoked');
  perform pg_temp.expect('publication of revoked version rejected', pg_temp.run_as(2, v_publish), 'is not approved');
  if exists (select 1 from public.report_snapshots where school_id = v_school)
     or (select status from public.grade_submission_batches where id = v_batch) <> 'approved' then
    raise exception 'FAIL: rejected publication left partial writes.';
  end if;
  perform pg_temp.set_status('approved');
  -- Finalized rows are protected; lift the guard only inside this rolled-back test to forge a mismatch.
  alter table public.computed_results disable trigger trg_computed_results_protect;
  perform pg_temp.check_mismatches('publication', v_publish);
  alter table public.computed_results enable trigger trg_computed_results_protect;
  perform pg_temp.expect('publication of approved version', pg_temp.run_as(2, v_publish), 'ok');
  perform pg_temp.set_status('revoked');
  perform pg_temp.expect('retry of published batch', pg_temp.run_as(2, v_publish), 'ok');
  perform pg_temp.set_status('approved');

  -- Revision.
  v_revise := $q$select public.revise_computed_result('e9000000-0000-4000-8000-000000000001','Synthetic correction',80,81,null,'{}','{"engine_version":"%s"}',repeat('a',64),'%s')$q$;
  perform pg_temp.expect('revision with legacy version rejected',
    pg_temp.run_as(2, format(v_revise, '1.0.0-deterministic', '1.0.0-deterministic')), 'is not approved');
  perform pg_temp.expect('revision with mismatched snapshot rejected',
    pg_temp.run_as(2, format(v_revise, '1.0.0-deterministic', '1.2.0-deterministic')), 'does not match');
  if exists (select 1 from public.result_revisions where school_id = v_school) then
    raise exception 'FAIL: rejected revision left a revision record.';
  end if;
  perform pg_temp.expect('revision with approved version',
    pg_temp.run_as(2, format(v_revise, '1.2.0-deterministic', '1.2.0-deterministic')), 'ok');
end;
$$;

rollback;
