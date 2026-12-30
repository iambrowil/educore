-- EduCore test 0039: staff offboarding and class reassignment.
-- Synthetic data only; everything is rolled back. Requires migrations 0001-0033 and 0043.
begin;

create function pg_temp.act_as(p_user uuid) returns void language sql as $f$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$f$;

-- The call must fail with exactly this SQLSTATE (42501 = not authorized).
create function pg_temp.denied(p_label text, p_sql text, p_state text default '42501') returns void language plpgsql as $f$
declare v_state text;
begin
  begin
    execute p_sql;
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate;
    if v_state = p_state then raise notice 'PASS: % denied (%)', p_label, v_state; return; end if;
    raise exception 'FAIL: % raised % (%), expected %', p_label, v_state, sqlerrm, p_state;
  end;
  raise exception 'FAIL: % was allowed.', p_label;
end $f$;

grant execute on function pg_temp.act_as(uuid), pg_temp.denied(text, text, text) to authenticated, anon;

insert into auth.users (id, email) select id, 't39-' || n || '@example.invalid'
from unnest(array['39000000-0000-4000-8000-000000000011','39000000-0000-4000-8000-000000000012','39000000-0000-4000-8000-000000000013','39000000-0000-4000-8000-000000000014','39000000-0000-4000-8000-000000000015','39000000-0000-4000-8000-000000000016']::uuid[]) with ordinality x(id, n);
insert into public.profiles (id, email, display_name) select id, email, 'T39 synthetic' from auth.users where email like 't39-%';
insert into public.schools (id, code, name, school_type) values
  ('39000000-0000-4000-8000-000000000001', 'T39_A', 'T39 Synthetic A', 'private'), ('39000000-0000-4000-8000-000000000002', 'T39_B', 'T39 Synthetic B', 'private');
insert into public.school_memberships (id, school_id, profile_id, status) values
  ('39000000-0000-4000-8000-000000000021','39000000-0000-4000-8000-000000000001','39000000-0000-4000-8000-000000000011','active'), ('39000000-0000-4000-8000-000000000022','39000000-0000-4000-8000-000000000002','39000000-0000-4000-8000-000000000012','active'),
  ('39000000-0000-4000-8000-000000000023','39000000-0000-4000-8000-000000000001','39000000-0000-4000-8000-000000000013','active'), ('39000000-0000-4000-8000-000000000024','39000000-0000-4000-8000-000000000002','39000000-0000-4000-8000-000000000014','active'),
  ('39000000-0000-4000-8000-000000000025','39000000-0000-4000-8000-000000000001','39000000-0000-4000-8000-000000000015','active'), ('39000000-0000-4000-8000-000000000026','39000000-0000-4000-8000-000000000002','39000000-0000-4000-8000-000000000016','active');
insert into public.role_definitions (id, school_id, role_key, label) values
  ('39000000-0000-4000-8000-000000000092','39000000-0000-4000-8000-000000000001','t27_registrar','T39 Registrar'), ('39000000-0000-4000-8000-000000000093','39000000-0000-4000-8000-000000000002','t27_registrar','T39 Registrar');
insert into public.role_permissions (role_id, permission_code) values ('39000000-0000-4000-8000-000000000092','academics.manage'), ('39000000-0000-4000-8000-000000000093','academics.manage');
insert into public.membership_roles (school_id, membership_id, role_id) values
  ('39000000-0000-4000-8000-000000000001','39000000-0000-4000-8000-000000000021','39000000-0000-4000-8000-000000000092'), ('39000000-0000-4000-8000-000000000002','39000000-0000-4000-8000-000000000022','39000000-0000-4000-8000-000000000093');
insert into public.membership_roles (school_id, membership_id, role_id)
select m.school_id, m.id, r.id from public.school_memberships m
join public.role_definitions r on r.school_id is null and r.role_key =
  case when m.id in ('39000000-0000-4000-8000-000000000023','39000000-0000-4000-8000-000000000024') then 'principal' else 'teacher' end
where m.id in ('39000000-0000-4000-8000-000000000023','39000000-0000-4000-8000-000000000024','39000000-0000-4000-8000-000000000025','39000000-0000-4000-8000-000000000026');

insert into public.school_years (id, school_id, code, label, start_date, end_date, status) values
  ('39000000-0000-4000-8000-000000000031','39000000-0000-4000-8000-000000000001','SY1','SY 1','2026-06-01','2027-03-31','active'),
  ('39000000-0000-4000-8000-000000000032','39000000-0000-4000-8000-000000000001','SY2','SY 2','2027-06-01','2028-03-31','planned');
insert into public.grade_levels (id, school_id, code, label, stage, sort_order) values
  ('39000000-0000-4000-8000-000000000041','39000000-0000-4000-8000-000000000001','G7','Grade 7','junior_high',7), ('39000000-0000-4000-8000-000000000042','39000000-0000-4000-8000-000000000001','G8','Grade 8','junior_high',8);
insert into public.teacher_profiles (id, school_id, membership_id, employee_number) values ('39000000-0000-4000-8000-000000000091','39000000-0000-4000-8000-000000000001','39000000-0000-4000-8000-000000000025','T39');
insert into public.sections (id, school_id, school_year_id, grade_level_id, name) values
  ('39000000-0000-4000-8000-000000000051','39000000-0000-4000-8000-000000000001','39000000-0000-4000-8000-000000000031','39000000-0000-4000-8000-000000000041','One'), ('39000000-0000-4000-8000-000000000052','39000000-0000-4000-8000-000000000001','39000000-0000-4000-8000-000000000031','39000000-0000-4000-8000-000000000041','Two'), ('39000000-0000-4000-8000-000000000053','39000000-0000-4000-8000-000000000001','39000000-0000-4000-8000-000000000032','39000000-0000-4000-8000-000000000042','Three');
insert into public.student_profiles (id, school_id, student_number, first_name, last_name) values
  ('39000000-0000-4000-8000-000000000061','39000000-0000-4000-8000-000000000001','T39-1','Synthetic','Learner'), ('39000000-0000-4000-8000-000000000062','39000000-0000-4000-8000-000000000001','T39-2','Synthetic','Second');

-- Legacy grading fixtures (owner inserts).
insert into public.curricula (id, school_id, code, title) values ('39000000-0000-4000-8000-000000000071','39000000-0000-4000-8000-000000000001','T39CUR','T39 Curriculum');
insert into public.curriculum_versions (id, school_id, curriculum_id, version_label, effective_date) values ('39000000-0000-4000-8000-000000000072','39000000-0000-4000-8000-000000000001','39000000-0000-4000-8000-000000000071','v1','2026-06-01');
insert into public.learning_areas (id, school_id, curriculum_version_id, code, title) values ('39000000-0000-4000-8000-000000000073','39000000-0000-4000-8000-000000000001','39000000-0000-4000-8000-000000000072','T39','T39 Subject');
insert into public.academic_periods (id, school_id, school_year_id, code, label, period_type, sequence_no, start_date, end_date)
  values ('39000000-0000-4000-8000-000000000074','39000000-0000-4000-8000-000000000001','39000000-0000-4000-8000-000000000031','T1','Term 1','term',1,'2026-06-01','2026-09-30');
insert into public.class_offerings (id, school_id, academic_period_id, section_id, learning_area_id, primary_teacher_id)
  values ('39000000-0000-4000-8000-000000000075','39000000-0000-4000-8000-000000000001','39000000-0000-4000-8000-000000000074','39000000-0000-4000-8000-000000000051','39000000-0000-4000-8000-000000000073','39000000-0000-4000-8000-000000000091');
insert into public.grading_configurations (id, school_id, config_code, title, assessment_approach) values ('39000000-0000-4000-8000-000000000081','39000000-0000-4000-8000-000000000001','T39CFG','T39 config','numerical');
insert into public.grading_configuration_versions (id, school_id, configuration_id, version_number, definition_json)
  values ('39000000-0000-4000-8000-000000000082','39000000-0000-4000-8000-000000000001','39000000-0000-4000-8000-000000000081',1,'{}');
insert into public.computed_results (id, school_id, class_offering_id, student_id, config_version_id, engine_version,
  result_status, final_numeric_grade, input_snapshot_json, snapshot_checksum) values
  ('39000000-0000-4000-8000-000000000084','39000000-0000-4000-8000-000000000001','39000000-0000-4000-8000-000000000075','39000000-0000-4000-8000-000000000061','39000000-0000-4000-8000-000000000082','t39','finalized',80,'{}',repeat('0',64)),
  ('39000000-0000-4000-8000-000000000085','39000000-0000-4000-8000-000000000001','39000000-0000-4000-8000-000000000075','39000000-0000-4000-8000-000000000062','39000000-0000-4000-8000-000000000082','t39','draft',81,'{}',repeat('0',64));
insert into public.grade_submission_batches (id, school_id, class_offering_id, config_version_id, submitted_by, status, result_ids)
  values ('39000000-0000-4000-8000-000000000086','39000000-0000-4000-8000-000000000001','39000000-0000-4000-8000-000000000075','39000000-0000-4000-8000-000000000082','39000000-0000-4000-8000-000000000015','submitted', jsonb_build_array('39000000-0000-4000-8000-000000000085'::text));




-- Extra users: 17 will be the school administrator, 18 the replacement teacher.
insert into auth.users (id, email) values ('39000000-0000-4000-8000-000000000017','t39-17@example.invalid'), ('39000000-0000-4000-8000-000000000018','t39-18@example.invalid');
insert into public.profiles (id, email, display_name) values
  ('39000000-0000-4000-8000-000000000017','t39-17@example.invalid','T39 synthetic'), ('39000000-0000-4000-8000-000000000018','t39-18@example.invalid','T39 synthetic')
  on conflict (id) do nothing;
insert into public.school_memberships (id, school_id, profile_id, status) values
  ('39000000-0000-4000-8000-000000000027','39000000-0000-4000-8000-000000000001','39000000-0000-4000-8000-000000000017','active'), ('39000000-0000-4000-8000-000000000028','39000000-0000-4000-8000-000000000001','39000000-0000-4000-8000-000000000018','active');
insert into public.teacher_profiles (id, school_id, membership_id, employee_number) values ('39000000-0000-4000-8000-000000000098','39000000-0000-4000-8000-000000000001','39000000-0000-4000-8000-000000000028','T39-2');
insert into public.school_admin_appointments (id, school_id, target_membership_id, requested_by, request_reason, status, approved_by, approved_at, approval_reason)
  values ('39000000-0000-4000-8000-000000000095','39000000-0000-4000-8000-000000000001','39000000-0000-4000-8000-000000000027','39000000-0000-4000-8000-000000000013','T39 synthetic fixture','approved','39000000-0000-4000-8000-000000000011',now(),'T39 synthetic fixture');
select pg_temp.act_as('39000000-0000-4000-8000-000000000011');
insert into public.membership_roles (school_id, membership_id, role_id, admin_appointment_id)
  select '39000000-0000-4000-8000-000000000001','39000000-0000-4000-8000-000000000027',id,'39000000-0000-4000-8000-000000000095' from public.role_definitions where school_id is null and role_key='school_admin';

set local role authenticated;
-- A teacher, and a school B user, cannot remove anyone or reassign school A classes.
select pg_temp.act_as('39000000-0000-4000-8000-000000000015');
select pg_temp.denied('teacher removes a colleague', $q$select public.remove_staff_access('39000000-0000-4000-8000-000000000028','no reason at all')$q$, '42501');
select pg_temp.denied('teacher reassigns a class', $q$select public.reassign_class('39000000-0000-4000-8000-000000000075','39000000-0000-4000-8000-000000000098','no reason at all')$q$, '42501');
select pg_temp.act_as('39000000-0000-4000-8000-000000000016');
select pg_temp.denied('other school removes teacher', $q$select public.remove_staff_access('39000000-0000-4000-8000-000000000025','no reason at all')$q$, '42501');
select pg_temp.denied('other school reassigns class', $q$select public.reassign_class('39000000-0000-4000-8000-000000000075','39000000-0000-4000-8000-000000000098','no reason at all')$q$, '42501');
select pg_temp.denied('other school reassigns advisory', $q$select public.reassign_advisory('39000000-0000-4000-8000-000000000051','39000000-0000-4000-8000-000000000098','no reason at all')$q$, '42501');
select pg_temp.act_as('39000000-0000-4000-8000-000000000017');
select pg_temp.denied('admin removes a principal', $q$select public.remove_staff_access('39000000-0000-4000-8000-000000000023','no reason at all')$q$, '42501');
select pg_temp.denied('admin removes self', $q$select public.remove_staff_access('39000000-0000-4000-8000-000000000027','no reason at all')$q$, '42501');
select pg_temp.denied('missing reason', $q$select public.remove_staff_access('39000000-0000-4000-8000-000000000025','  ')$q$, '22023');
select public.remove_staff_access('39000000-0000-4000-8000-000000000025','Left without notice (synthetic)');
do $$ begin
  if (select status from public.school_memberships where id='39000000-0000-4000-8000-000000000025') <> 'suspended'
     or (select employment_status from public.teacher_profiles where id='39000000-0000-4000-8000-000000000091') <> 'separated'
     or (select primary_teacher_id from public.class_offerings where id='39000000-0000-4000-8000-000000000075') <> '39000000-0000-4000-8000-000000000091' then
    raise exception 'FAIL: removal did not suspend access while keeping the class history.';
  end if;
  raise notice 'PASS: access removed, history kept.';
end $$;
select pg_temp.act_as('39000000-0000-4000-8000-000000000015');
do $$ begin
  if private.is_assigned_teacher('39000000-0000-4000-8000-000000000001','39000000-0000-4000-8000-000000000075') then raise exception 'FAIL: removed teacher still holds the class.'; end if;
  if (select count(*) from public.student_profiles where school_id='39000000-0000-4000-8000-000000000001') <> 0 then raise exception 'FAIL: removed teacher still reads learners.'; end if;
  raise notice 'PASS: removed teacher loses access at once.';
end $$;
select pg_temp.act_as('39000000-0000-4000-8000-000000000017');
select pg_temp.denied('reassign to a removed teacher', $q$select public.reassign_class('39000000-0000-4000-8000-000000000075','39000000-0000-4000-8000-000000000091','no reason at all')$q$, '22023');
select pg_temp.denied('acting end date in the past', $q$select public.reassign_class('39000000-0000-4000-8000-000000000075','39000000-0000-4000-8000-000000000098','no reason at all', current_date - 1)$q$, '22023');
select public.reassign_class('39000000-0000-4000-8000-000000000075','39000000-0000-4000-8000-000000000098','Acting until replacement (synthetic)', current_date + 30);
select pg_temp.act_as('39000000-0000-4000-8000-000000000018');
do $$ begin
  if not private.is_assigned_teacher('39000000-0000-4000-8000-000000000001','39000000-0000-4000-8000-000000000075') then raise exception 'FAIL: acting teacher cannot work on the class.'; end if;
  raise notice 'PASS: acting teacher holds the class.';
end $$;
select pg_temp.act_as('39000000-0000-4000-8000-000000000017');
select public.reassign_class('39000000-0000-4000-8000-000000000075','39000000-0000-4000-8000-000000000098','Permanent replacement (synthetic)');
select public.reassign_advisory('39000000-0000-4000-8000-000000000051','39000000-0000-4000-8000-000000000098','Permanent replacement (synthetic)');
select public.restore_staff_access('39000000-0000-4000-8000-000000000025','Removed by mistake (synthetic)');
reset role;
do $$ begin
  if (select primary_teacher_id from public.class_offerings where id='39000000-0000-4000-8000-000000000075') <> '39000000-0000-4000-8000-000000000098'
     or (select adviser_teacher_id from public.sections where id='39000000-0000-4000-8000-000000000051') <> '39000000-0000-4000-8000-000000000098'
     or (select status from public.school_memberships where id='39000000-0000-4000-8000-000000000025') <> 'active' then
    raise exception 'FAIL: reassignment or restore not applied.';
  end if;
  if (select count(distinct action_code) from public.audit_logs where school_id='39000000-0000-4000-8000-000000000001' and actor_profile_id='39000000-0000-4000-8000-000000000017'
      and action_code in ('staff.access_removed','staff.access_restored','class.reassigned','advisory.reassigned')) <> 4 then
    raise exception 'FAIL: staff changes not audited.';
  end if;
  raise notice 'PASS: reassigned, restored and audited.';
end $$;
set local role authenticated;
select pg_temp.act_as('39000000-0000-4000-8000-000000000011');
select pg_temp.denied('member without memberships.manage removes an admin', $q$select public.remove_staff_access('39000000-0000-4000-8000-000000000027','no reason at all')$q$, '42501');
reset role;

rollback;
