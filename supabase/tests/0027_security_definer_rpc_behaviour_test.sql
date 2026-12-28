-- EduCore test 0027: behaviour of the authenticated SECURITY DEFINER RPCs.
-- Synthetic data only; everything is rolled back. Requires migrations 0001-0033.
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

insert into auth.users (id, email) select id, 't27-' || n || '@example.invalid'
from unnest(array['27000000-0000-4000-8000-000000000011','27000000-0000-4000-8000-000000000012','27000000-0000-4000-8000-000000000013','27000000-0000-4000-8000-000000000014','27000000-0000-4000-8000-000000000015','27000000-0000-4000-8000-000000000016']::uuid[]) with ordinality x(id, n);
insert into public.profiles (id, email, display_name) select id, email, 'T27 synthetic' from auth.users where email like 't27-%';
insert into public.schools (id, code, name, school_type) values
  ('27000000-0000-4000-8000-000000000001', 'T27_A', 'T27 Synthetic A', 'private'), ('27000000-0000-4000-8000-000000000002', 'T27_B', 'T27 Synthetic B', 'private');
insert into public.school_memberships (id, school_id, profile_id, status) values
  ('27000000-0000-4000-8000-000000000021','27000000-0000-4000-8000-000000000001','27000000-0000-4000-8000-000000000011','active'), ('27000000-0000-4000-8000-000000000022','27000000-0000-4000-8000-000000000002','27000000-0000-4000-8000-000000000012','active'),
  ('27000000-0000-4000-8000-000000000023','27000000-0000-4000-8000-000000000001','27000000-0000-4000-8000-000000000013','active'), ('27000000-0000-4000-8000-000000000024','27000000-0000-4000-8000-000000000002','27000000-0000-4000-8000-000000000014','active'),
  ('27000000-0000-4000-8000-000000000025','27000000-0000-4000-8000-000000000001','27000000-0000-4000-8000-000000000015','active'), ('27000000-0000-4000-8000-000000000026','27000000-0000-4000-8000-000000000002','27000000-0000-4000-8000-000000000016','active');
insert into public.role_definitions (id, school_id, role_key, label) values
  ('27000000-0000-4000-8000-000000000092','27000000-0000-4000-8000-000000000001','t27_registrar','T27 Registrar'), ('27000000-0000-4000-8000-000000000093','27000000-0000-4000-8000-000000000002','t27_registrar','T27 Registrar');
insert into public.role_permissions (role_id, permission_code) values ('27000000-0000-4000-8000-000000000092','academics.manage'), ('27000000-0000-4000-8000-000000000093','academics.manage');
insert into public.membership_roles (school_id, membership_id, role_id) values
  ('27000000-0000-4000-8000-000000000001','27000000-0000-4000-8000-000000000021','27000000-0000-4000-8000-000000000092'), ('27000000-0000-4000-8000-000000000002','27000000-0000-4000-8000-000000000022','27000000-0000-4000-8000-000000000093');
insert into public.membership_roles (school_id, membership_id, role_id)
select m.school_id, m.id, r.id from public.school_memberships m
join public.role_definitions r on r.school_id is null and r.role_key =
  case when m.id in ('27000000-0000-4000-8000-000000000023','27000000-0000-4000-8000-000000000024') then 'principal' else 'teacher' end
where m.id in ('27000000-0000-4000-8000-000000000023','27000000-0000-4000-8000-000000000024','27000000-0000-4000-8000-000000000025','27000000-0000-4000-8000-000000000026');

insert into public.school_years (id, school_id, code, label, start_date, end_date, status) values
  ('27000000-0000-4000-8000-000000000031','27000000-0000-4000-8000-000000000001','SY1','SY 1','2026-06-01','2027-03-31','active'),
  ('27000000-0000-4000-8000-000000000032','27000000-0000-4000-8000-000000000001','SY2','SY 2','2027-06-01','2028-03-31','planned');
insert into public.grade_levels (id, school_id, code, label, stage, sort_order) values
  ('27000000-0000-4000-8000-000000000041','27000000-0000-4000-8000-000000000001','G7','Grade 7','junior_high',7), ('27000000-0000-4000-8000-000000000042','27000000-0000-4000-8000-000000000001','G8','Grade 8','junior_high',8);
insert into public.teacher_profiles (id, school_id, membership_id, employee_number) values ('27000000-0000-4000-8000-000000000091','27000000-0000-4000-8000-000000000001','27000000-0000-4000-8000-000000000025','T27');
insert into public.sections (id, school_id, school_year_id, grade_level_id, name) values
  ('27000000-0000-4000-8000-000000000051','27000000-0000-4000-8000-000000000001','27000000-0000-4000-8000-000000000031','27000000-0000-4000-8000-000000000041','One'), ('27000000-0000-4000-8000-000000000052','27000000-0000-4000-8000-000000000001','27000000-0000-4000-8000-000000000031','27000000-0000-4000-8000-000000000041','Two'), ('27000000-0000-4000-8000-000000000053','27000000-0000-4000-8000-000000000001','27000000-0000-4000-8000-000000000032','27000000-0000-4000-8000-000000000042','Three');
insert into public.student_profiles (id, school_id, student_number, first_name, last_name) values
  ('27000000-0000-4000-8000-000000000061','27000000-0000-4000-8000-000000000001','T27-1','Synthetic','Learner'), ('27000000-0000-4000-8000-000000000062','27000000-0000-4000-8000-000000000001','T27-2','Synthetic','Second');

-- Legacy grading fixtures (owner inserts).
insert into public.curricula (id, school_id, code, title) values ('27000000-0000-4000-8000-000000000071','27000000-0000-4000-8000-000000000001','T27CUR','T27 Curriculum');
insert into public.curriculum_versions (id, school_id, curriculum_id, version_label, effective_date) values ('27000000-0000-4000-8000-000000000072','27000000-0000-4000-8000-000000000001','27000000-0000-4000-8000-000000000071','v1','2026-06-01');
insert into public.learning_areas (id, school_id, curriculum_version_id, code, title) values ('27000000-0000-4000-8000-000000000073','27000000-0000-4000-8000-000000000001','27000000-0000-4000-8000-000000000072','T27','T27 Subject');
insert into public.academic_periods (id, school_id, school_year_id, code, label, period_type, sequence_no, start_date, end_date)
  values ('27000000-0000-4000-8000-000000000074','27000000-0000-4000-8000-000000000001','27000000-0000-4000-8000-000000000031','T1','Term 1','term',1,'2026-06-01','2026-09-30');
insert into public.class_offerings (id, school_id, academic_period_id, section_id, learning_area_id, primary_teacher_id)
  values ('27000000-0000-4000-8000-000000000075','27000000-0000-4000-8000-000000000001','27000000-0000-4000-8000-000000000074','27000000-0000-4000-8000-000000000051','27000000-0000-4000-8000-000000000073','27000000-0000-4000-8000-000000000091');
insert into public.grading_configurations (id, school_id, config_code, title, assessment_approach) values ('27000000-0000-4000-8000-000000000081','27000000-0000-4000-8000-000000000001','T27CFG','T27 config','numerical');
insert into public.grading_configuration_versions (id, school_id, configuration_id, version_number, definition_json)
  values ('27000000-0000-4000-8000-000000000082','27000000-0000-4000-8000-000000000001','27000000-0000-4000-8000-000000000081',1,'{}');
insert into public.computed_results (id, school_id, class_offering_id, student_id, config_version_id, engine_version,
  result_status, final_numeric_grade, input_snapshot_json, snapshot_checksum) values
  ('27000000-0000-4000-8000-000000000084','27000000-0000-4000-8000-000000000001','27000000-0000-4000-8000-000000000075','27000000-0000-4000-8000-000000000061','27000000-0000-4000-8000-000000000082','t27','finalized',80,'{}',repeat('0',64)),
  ('27000000-0000-4000-8000-000000000085','27000000-0000-4000-8000-000000000001','27000000-0000-4000-8000-000000000075','27000000-0000-4000-8000-000000000062','27000000-0000-4000-8000-000000000082','t27','draft',81,'{}',repeat('0',64));
insert into public.grade_submission_batches (id, school_id, class_offering_id, config_version_id, submitted_by, status, result_ids)
  values ('27000000-0000-4000-8000-000000000086','27000000-0000-4000-8000-000000000001','27000000-0000-4000-8000-000000000075','27000000-0000-4000-8000-000000000082','27000000-0000-4000-8000-000000000015','submitted', jsonb_build_array('27000000-0000-4000-8000-000000000085'::text));

-- 1. Anonymous callers are denied.
set local role anon;
select pg_temp.denied('anon enrollment', $$select public.create_student_enrollment('27000000-0000-4000-8000-000000000001','X','A','','B')$$);
select pg_temp.denied('anon review', $$select public.review_grade_submission('27000000-0000-4000-8000-000000000086','approved')$$);
reset role;

set local role authenticated;

-- 2. Enrollment RPCs: own-school permission holder only.
select pg_temp.act_as('27000000-0000-4000-8000-000000000015');
select pg_temp.denied('teacher enrolls', $$select public.create_student_enrollment('27000000-0000-4000-8000-000000000001','X','A','','B')$$);
select pg_temp.denied('teacher places', $$select public.assign_existing_student_to_section('27000000-0000-4000-8000-000000000001','27000000-0000-4000-8000-000000000061','27000000-0000-4000-8000-000000000051')$$);
select pg_temp.denied('teacher transfers', $$select public.transfer_student_section('27000000-0000-4000-8000-000000000001','27000000-0000-4000-8000-000000000061','27000000-0000-4000-8000-000000000052')$$);
select pg_temp.act_as('27000000-0000-4000-8000-000000000012');
select pg_temp.denied('other school enrolls', $$select public.create_student_enrollment('27000000-0000-4000-8000-000000000001','X','A','','B')$$);
select pg_temp.denied('other school places', $$select public.assign_existing_student_to_section('27000000-0000-4000-8000-000000000001','27000000-0000-4000-8000-000000000061','27000000-0000-4000-8000-000000000051')$$);
select pg_temp.denied('school B id with school A section', $$select public.create_student_enrollment('27000000-0000-4000-8000-000000000002','X','A','','B',null,null,'27000000-0000-4000-8000-000000000051')$$, '23514');
select pg_temp.denied('school B id with school A learner', $$select public.assign_existing_student_to_section('27000000-0000-4000-8000-000000000002','27000000-0000-4000-8000-000000000061','27000000-0000-4000-8000-000000000051')$$, '23514');

select pg_temp.act_as('27000000-0000-4000-8000-000000000011');
select public.create_student_enrollment('27000000-0000-4000-8000-000000000001','T27-3','Synthetic','','Third',null,null,'27000000-0000-4000-8000-000000000051');
select public.assign_existing_student_to_section('27000000-0000-4000-8000-000000000001','27000000-0000-4000-8000-000000000061','27000000-0000-4000-8000-000000000051');
select public.transfer_student_section('27000000-0000-4000-8000-000000000001','27000000-0000-4000-8000-000000000061','27000000-0000-4000-8000-000000000052');

select pg_temp.act_as('27000000-0000-4000-8000-000000000015');
select pg_temp.denied('teacher records progression', format($$select public.record_student_progression('27000000-0000-4000-8000-000000000001','27000000-0000-4000-8000-000000000061',%L,'27000000-0000-4000-8000-000000000032','promoted','27000000-0000-4000-8000-000000000053')$$, gen_random_uuid()));
select pg_temp.act_as('27000000-0000-4000-8000-000000000012');
select pg_temp.denied('other school records progression', format($$select public.record_student_progression('27000000-0000-4000-8000-000000000001','27000000-0000-4000-8000-000000000061',%L,'27000000-0000-4000-8000-000000000032','promoted','27000000-0000-4000-8000-000000000053')$$, gen_random_uuid()));
select pg_temp.act_as('27000000-0000-4000-8000-000000000011');
select public.record_student_progression('27000000-0000-4000-8000-000000000001','27000000-0000-4000-8000-000000000061',
  (select id from public.student_section_enrollments where student_id = '27000000-0000-4000-8000-000000000061' and enrollment_status = 'active'),
  '27000000-0000-4000-8000-000000000032','promoted','27000000-0000-4000-8000-000000000053');

-- 3. Administrator appointment needs the protected permission (lifecycle: test 0025).
select pg_temp.denied('custom role requests admin appointment', $$select public.request_school_admin_appointment('27000000-0000-4000-8000-000000000001','27000000-0000-4000-8000-000000000025','Synthetic reason text')$$);

-- 4. Legacy grade workflow: other schools and unauthorized roles are denied.
select pg_temp.act_as('27000000-0000-4000-8000-000000000016');
select pg_temp.denied('other school preflight', $$select public.assert_teacher_offering_submission('27000000-0000-4000-8000-000000000001','27000000-0000-4000-8000-000000000075')$$);
select pg_temp.denied('other school submit', $$select public.submit_grade_batch('27000000-0000-4000-8000-000000000001','27000000-0000-4000-8000-000000000075','[]')$$);
select pg_temp.act_as('27000000-0000-4000-8000-000000000014');
select pg_temp.denied('other school review', $$select public.review_grade_submission('27000000-0000-4000-8000-000000000086','approved')$$);
select pg_temp.denied('other school publish', $$select public.publish_grade_submission('27000000-0000-4000-8000-000000000086')$$);
select pg_temp.act_as('27000000-0000-4000-8000-000000000015');
select pg_temp.denied('teacher reviews own submission', $$select public.review_grade_submission('27000000-0000-4000-8000-000000000086','approved')$$);
select pg_temp.denied('teacher publishes', $$select public.publish_grade_submission('27000000-0000-4000-8000-000000000086')$$);
select pg_temp.act_as('27000000-0000-4000-8000-000000000011');
select pg_temp.denied('registrar reviews', $$select public.review_grade_submission('27000000-0000-4000-8000-000000000086','approved')$$);

-- 5. The authorized reviewer still works.
select pg_temp.act_as('27000000-0000-4000-8000-000000000013');
select public.review_grade_submission('27000000-0000-4000-8000-000000000086','approved');

-- 6. The legacy revision RPC is no longer callable, even by a results.revise holder.
select pg_temp.denied('principal revises finalized result',
  $$select public.revise_computed_result('27000000-0000-4000-8000-000000000084','Synthetic reason',1,100,null,'{}','{}',repeat('a',64),'x')$$);
select pg_temp.denied('direct result update', $$update public.computed_results set final_numeric_grade = 100 where id = '27000000-0000-4000-8000-000000000084'$$);

reset role;

do $$
begin
  if (select final_numeric_grade from public.computed_results where id = '27000000-0000-4000-8000-000000000084') <> 80 then
    raise exception 'FAIL: finalized grade changed.';
  end if;
  if (select count(*) from public.audit_logs where school_id = '27000000-0000-4000-8000-000000000001'
        and entity_table = 'student_section_enrollments' and actor_profile_id = '27000000-0000-4000-8000-000000000011'
        and action_code = 'section_enrollment.created') <> 4
     or (select count(*) from public.audit_logs where school_id = '27000000-0000-4000-8000-000000000001'
        and actor_profile_id = '27000000-0000-4000-8000-000000000011' and action_code = 'section_enrollment.changed') <> 2 then
    raise exception 'FAIL: enrollment changes were not audited with the acting user.';
  end if;
  if exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prosecdef
       and (has_function_privilege('anon', p.oid, 'EXECUTE')
            or not coalesce(array_to_string(p.proconfig, ',') like '%search_path=%', false))) then
    raise exception 'FAIL: a definer function is anonymous-executable or has no pinned search_path.';
  end if;
  raise notice 'PASS: audit trail, unchanged grades and definer baseline.';
end $$;

rollback;
