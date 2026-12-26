-- EduCore Integrity Test 0024: database-enforced grading engine approval.
-- Calls the real submit_grade_batch RPC as an authenticated assigned teacher.
-- Synthetic records only; everything is rolled back. Run after migration 0030.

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

-- Call the real RPC as the authenticated teacher. Returns 'ok' or the error message.
create function pg_temp.submit() returns text language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', '{"sub":"e0000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
  set local role authenticated;
  perform public.submit_grade_batch(
    'e1000000-0000-4000-8000-000000000001', 'e5000000-0000-4000-8000-000000000001',
    '["e9000000-0000-4000-8000-000000000001","e9000000-0000-4000-8000-000000000002"]'::jsonb);
  reset role;
  return 'ok';
exception when others then
  return sqlerrm;  -- the subtransaction rollback also restores the role
end;
$f$;

create function pg_temp.assert_rejected(p_case text, p_expected text) returns void language plpgsql as $f$
declare v_result text := pg_temp.submit();
begin
  if position(p_expected in v_result) = 0 then
    raise exception 'FAIL %: expected "%", got "%"', p_case, p_expected, v_result;
  end if;
  if exists (select 1 from public.grade_submission_batches where school_id = 'e1000000-0000-4000-8000-000000000001')
     or exists (select 1 from public.grade_submission_events where school_id = 'e1000000-0000-4000-8000-000000000001')
     or exists (select 1 from public.audit_logs where school_id = 'e1000000-0000-4000-8000-000000000001' and action_code = 'grades.submitted')
     or exists (select 1 from public.computed_results where school_id = 'e1000000-0000-4000-8000-000000000001' and snapshot_checksum <> repeat('0', 64)) then
    raise exception 'FAIL %: a rejected submission left partial writes.', p_case;
  end if;
  raise notice 'PASS %', p_case;
end;
$f$;

do $$
declare v_version text;
begin
  -- B. Legacy and unregistered versions, with matching snapshots.
  foreach v_version in array array['1.0.0', '1.0.0-deterministic', '1.1.0-deterministic', '9.9.9-unregistered'] loop
    perform pg_temp.set_versions(1, v_version, v_version);
    perform pg_temp.set_versions(2, v_version, v_version);
    perform pg_temp.assert_rejected('B ' || v_version, 'is not approved for submission');
  end loop;

  -- C. Snapshot mismatch in both directions.
  perform pg_temp.set_versions(1, '1.2.0-deterministic', '1.0.0-deterministic');
  perform pg_temp.set_versions(2, '1.2.0-deterministic', '1.2.0-deterministic');
  perform pg_temp.assert_rejected('C approved result, legacy snapshot', 'changed after calculation');
  perform pg_temp.set_versions(1, '1.0.0-deterministic', '1.2.0-deterministic');
  perform pg_temp.assert_rejected('C legacy result, approved snapshot', 'is not approved for submission');

  -- D. Mixed batch: the approved first result must not be submitted on its own.
  perform pg_temp.set_versions(1, '1.2.0-deterministic', '1.2.0-deterministic');
  perform pg_temp.set_versions(2, '1.0.0-deterministic', '1.0.0-deterministic');
  perform pg_temp.assert_rejected('D mixed batch', 'is not approved for submission');
  perform pg_temp.set_versions(2, '1.2.0-deterministic', '1.2.0-deterministic');
end;
$$;

-- E. No application role can read or change the registry.
do $$
declare
  v_role text;
  v_sql text;
begin
  foreach v_role in array array['anon', 'authenticated', 'service_role'] loop
    foreach v_sql in array array[
      'update private.grading_engine_versions set status = ''approved'', approved_at = now() where engine_version = ''1.0.0''',
      'insert into private.grading_engine_versions (engine_version, status, approved_at, release_reference) values (''self-approved'', ''approved'', now(), ''attempt'')',
      'delete from private.grading_engine_versions',
      'truncate private.grading_engine_versions'
    ] loop
      begin
        execute format('set local role %I', v_role);
        execute v_sql;
        raise exception 'FAIL E: % could run: %', v_role, v_sql;
      exception when insufficient_privilege then
        null;
      end;
      reset role;
    end loop;
  end loop;
  begin
    delete from private.grading_engine_versions where engine_version = '1.0.0';
    raise exception 'FAIL E: registry history could be deleted.';
  exception when check_violation then
    null;
  end;
  raise notice 'PASS E registry protection';
end;
$$;

-- A. The approved engine submits.
do $$
declare v_result text := pg_temp.submit();
begin
  if v_result <> 'ok' then raise exception 'FAIL A: %', v_result; end if;
  if (select count(*) from public.grade_submission_batches where school_id = 'e1000000-0000-4000-8000-000000000001' and status = 'submitted') <> 1
     or (select count(*) from public.grade_submission_events where school_id = 'e1000000-0000-4000-8000-000000000001') <> 1 then
    raise exception 'FAIL A: expected one batch and one event.';
  end if;
  raise notice 'PASS A approved engine';
end;
$$;

-- F. Revocation blocks the next submission of a previously accepted version.
do $$
declare v_result text;
begin
  update public.grade_submission_batches set status = 'returned'
  where school_id = 'e1000000-0000-4000-8000-000000000001';
  update private.grading_engine_versions set status = 'revoked', revoked_at = now()
  where engine_version = '1.2.0-deterministic';
  v_result := pg_temp.submit();
  if position('is not approved for submission' in v_result) = 0 then
    raise exception 'FAIL F: revoked version was not rejected: %', v_result;
  end if;
  if (select count(*) from public.grade_submission_batches where school_id = 'e1000000-0000-4000-8000-000000000001') <> 1 then
    raise exception 'FAIL F: a new batch was created.';
  end if;
  raise notice 'PASS F revocation';
end;
$$;

rollback;
