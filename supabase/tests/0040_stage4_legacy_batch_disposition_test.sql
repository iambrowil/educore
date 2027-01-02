-- EduCore test 0037: cross-school isolation, platform owner protection, self-escalation and access audit.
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

insert into auth.users (id, email) select id, 't47-' || n || '@example.invalid'
from unnest(array['47000000-0000-4000-8000-000000000011','47000000-0000-4000-8000-000000000012','47000000-0000-4000-8000-000000000013','47000000-0000-4000-8000-000000000014','47000000-0000-4000-8000-000000000015','47000000-0000-4000-8000-000000000016']::uuid[]) with ordinality x(id, n);
insert into public.profiles (id, email, display_name) select id, email, 'T47 synthetic' from auth.users where email like 't47-%';
insert into public.schools (id, code, name, school_type) values
  ('47000000-0000-4000-8000-000000000001', 'T47_A', 'T47 Synthetic A', 'private'), ('47000000-0000-4000-8000-000000000002', 'T47_B', 'T47 Synthetic B', 'private');
insert into public.school_memberships (id, school_id, profile_id, status) values
  ('47000000-0000-4000-8000-000000000021','47000000-0000-4000-8000-000000000001','47000000-0000-4000-8000-000000000011','active'), ('47000000-0000-4000-8000-000000000022','47000000-0000-4000-8000-000000000002','47000000-0000-4000-8000-000000000012','active'),
  ('47000000-0000-4000-8000-000000000023','47000000-0000-4000-8000-000000000001','47000000-0000-4000-8000-000000000013','active'), ('47000000-0000-4000-8000-000000000024','47000000-0000-4000-8000-000000000002','47000000-0000-4000-8000-000000000014','active'),
  ('47000000-0000-4000-8000-000000000025','47000000-0000-4000-8000-000000000001','47000000-0000-4000-8000-000000000015','active'), ('47000000-0000-4000-8000-000000000026','47000000-0000-4000-8000-000000000002','47000000-0000-4000-8000-000000000016','active');
insert into public.role_definitions (id, school_id, role_key, label) values
  ('47000000-0000-4000-8000-000000000092','47000000-0000-4000-8000-000000000001','t27_registrar','T47 Registrar'), ('47000000-0000-4000-8000-000000000093','47000000-0000-4000-8000-000000000002','t27_registrar','T47 Registrar');
insert into public.role_permissions (role_id, permission_code) values ('47000000-0000-4000-8000-000000000092','academics.manage'), ('47000000-0000-4000-8000-000000000093','academics.manage');
insert into public.membership_roles (school_id, membership_id, role_id) values
  ('47000000-0000-4000-8000-000000000001','47000000-0000-4000-8000-000000000021','47000000-0000-4000-8000-000000000092'), ('47000000-0000-4000-8000-000000000002','47000000-0000-4000-8000-000000000022','47000000-0000-4000-8000-000000000093');
insert into public.membership_roles (school_id, membership_id, role_id)
select m.school_id, m.id, r.id from public.school_memberships m
join public.role_definitions r on r.school_id is null and r.role_key =
  case when m.id in ('47000000-0000-4000-8000-000000000023','47000000-0000-4000-8000-000000000024') then 'principal' else 'teacher' end
where m.id in ('47000000-0000-4000-8000-000000000023','47000000-0000-4000-8000-000000000024','47000000-0000-4000-8000-000000000025','47000000-0000-4000-8000-000000000026');

insert into public.school_years (id, school_id, code, label, start_date, end_date, status) values
  ('47000000-0000-4000-8000-000000000031','47000000-0000-4000-8000-000000000001','SY1','SY 1','2026-06-01','2027-03-31','active'),
  ('47000000-0000-4000-8000-000000000032','47000000-0000-4000-8000-000000000001','SY2','SY 2','2027-06-01','2028-03-31','planned');
insert into public.grade_levels (id, school_id, code, label, stage, sort_order) values
  ('47000000-0000-4000-8000-000000000041','47000000-0000-4000-8000-000000000001','G7','Grade 7','junior_high',7), ('47000000-0000-4000-8000-000000000042','47000000-0000-4000-8000-000000000001','G8','Grade 8','junior_high',8);
insert into public.teacher_profiles (id, school_id, membership_id, employee_number) values ('47000000-0000-4000-8000-000000000091','47000000-0000-4000-8000-000000000001','47000000-0000-4000-8000-000000000025','T47');
insert into public.sections (id, school_id, school_year_id, grade_level_id, name) values
  ('47000000-0000-4000-8000-000000000051','47000000-0000-4000-8000-000000000001','47000000-0000-4000-8000-000000000031','47000000-0000-4000-8000-000000000041','One'), ('47000000-0000-4000-8000-000000000052','47000000-0000-4000-8000-000000000001','47000000-0000-4000-8000-000000000031','47000000-0000-4000-8000-000000000041','Two'), ('47000000-0000-4000-8000-000000000053','47000000-0000-4000-8000-000000000001','47000000-0000-4000-8000-000000000032','47000000-0000-4000-8000-000000000042','Three');
insert into public.student_profiles (id, school_id, student_number, first_name, last_name) values
  ('47000000-0000-4000-8000-000000000061','47000000-0000-4000-8000-000000000001','T47-1','Synthetic','Learner'), ('47000000-0000-4000-8000-000000000062','47000000-0000-4000-8000-000000000001','T47-2','Synthetic','Second');

-- Stage 3A freezes these legacy tables. Disable only the statement write trigger while
-- creating synthetic fixtures, then restore ALWAYS immediately after the inserts.
alter table public.grading_configurations disable trigger trg_legacy_grade_write_freeze_20270102;
alter table public.grading_configuration_versions disable trigger trg_legacy_grade_write_freeze_20270102;
alter table public.computed_results disable trigger trg_legacy_grade_write_freeze_20270102;
alter table public.grade_submission_batches disable trigger trg_legacy_grade_write_freeze_20270102;

-- Legacy grading fixtures (owner inserts).
insert into public.curricula (id, school_id, code, title) values ('47000000-0000-4000-8000-000000000071','47000000-0000-4000-8000-000000000001','T47CUR','T47 Curriculum');
insert into public.curriculum_versions (id, school_id, curriculum_id, version_label, effective_date) values ('47000000-0000-4000-8000-000000000072','47000000-0000-4000-8000-000000000001','47000000-0000-4000-8000-000000000071','v1','2026-06-01');
insert into public.learning_areas (id, school_id, curriculum_version_id, code, title) values ('47000000-0000-4000-8000-000000000073','47000000-0000-4000-8000-000000000001','47000000-0000-4000-8000-000000000072','T47','T47 Subject');
insert into public.academic_periods (id, school_id, school_year_id, code, label, period_type, sequence_no, start_date, end_date)
  values ('47000000-0000-4000-8000-000000000074','47000000-0000-4000-8000-000000000001','47000000-0000-4000-8000-000000000031','T1','Term 1','term',1,'2026-06-01','2026-09-30');
insert into public.class_offerings (id, school_id, academic_period_id, section_id, learning_area_id, primary_teacher_id)
  values ('47000000-0000-4000-8000-000000000075','47000000-0000-4000-8000-000000000001','47000000-0000-4000-8000-000000000074','47000000-0000-4000-8000-000000000051','47000000-0000-4000-8000-000000000073','47000000-0000-4000-8000-000000000091');
insert into public.grading_configurations (id, school_id, config_code, title, assessment_approach) values ('47000000-0000-4000-8000-000000000081','47000000-0000-4000-8000-000000000001','T47CFG','T47 config','numerical');
insert into public.grading_configuration_versions (id, school_id, configuration_id, version_number, definition_json)
  values ('47000000-0000-4000-8000-000000000082','47000000-0000-4000-8000-000000000001','47000000-0000-4000-8000-000000000081',1,'{}');
insert into public.computed_results (id, school_id, class_offering_id, student_id, config_version_id, engine_version,
  result_status, final_numeric_grade, input_snapshot_json, snapshot_checksum) values
  ('47000000-0000-4000-8000-000000000084','47000000-0000-4000-8000-000000000001','47000000-0000-4000-8000-000000000075','47000000-0000-4000-8000-000000000061','47000000-0000-4000-8000-000000000082','t37','finalized',80,'{}',repeat('0',64)),
  ('47000000-0000-4000-8000-000000000085','47000000-0000-4000-8000-000000000001','47000000-0000-4000-8000-000000000075','47000000-0000-4000-8000-000000000062','47000000-0000-4000-8000-000000000082','t37','draft',81,'{}',repeat('0',64));
insert into public.grade_submission_batches (id, school_id, class_offering_id, config_version_id, submitted_by, status, result_ids)
  values ('47000000-0000-4000-8000-000000000086','47000000-0000-4000-8000-000000000001','47000000-0000-4000-8000-000000000075','47000000-0000-4000-8000-000000000082','47000000-0000-4000-8000-000000000015','submitted', jsonb_build_array('47000000-0000-4000-8000-000000000085'::text));



-- Additional offerings and batch states used to verify disposition, atomicity, and locks.
insert into public.academic_periods (
  id, school_id, school_year_id, code, label, period_type, sequence_no, start_date, end_date
) values (
  '47000000-0000-4000-8000-000000000078',
  '47000000-0000-4000-8000-000000000001',
  '47000000-0000-4000-8000-000000000031',
  'T2', 'Term 2', 'term', 2, '2026-10-01', '2027-01-31'
);
insert into public.class_offerings (id, school_id, academic_period_id, section_id, learning_area_id, primary_teacher_id)
  values
  ('47000000-0000-4000-8000-000000000076','47000000-0000-4000-8000-000000000001','47000000-0000-4000-8000-000000000074','47000000-0000-4000-8000-000000000052','47000000-0000-4000-8000-000000000073','47000000-0000-4000-8000-000000000091'),
  ('47000000-0000-4000-8000-000000000077','47000000-0000-4000-8000-000000000001','47000000-0000-4000-8000-000000000078','47000000-0000-4000-8000-000000000052','47000000-0000-4000-8000-000000000073','47000000-0000-4000-8000-000000000091');
insert into public.grade_submission_batches (id, school_id, class_offering_id, config_version_id, submitted_by, status, result_ids)
values
 ('47000000-0000-4000-8000-000000000087','47000000-0000-4000-8000-000000000001','47000000-0000-4000-8000-000000000075','47000000-0000-4000-8000-000000000082','47000000-0000-4000-8000-000000000015','submitted',jsonb_build_array('47000000-0000-4000-8000-000000000085')),
 ('47000000-0000-4000-8000-000000000088','47000000-0000-4000-8000-000000000001','47000000-0000-4000-8000-000000000076','47000000-0000-4000-8000-000000000082','47000000-0000-4000-8000-000000000015','approved',jsonb_build_array('47000000-0000-4000-8000-000000000085')),
 ('47000000-0000-4000-8000-000000000089','47000000-0000-4000-8000-000000000001','47000000-0000-4000-8000-000000000077','47000000-0000-4000-8000-000000000082','47000000-0000-4000-8000-000000000015','returned',jsonb_build_array('47000000-0000-4000-8000-000000000085')),
 ('47000000-0000-4000-8000-000000000090','47000000-0000-4000-8000-000000000001','47000000-0000-4000-8000-000000000075','47000000-0000-4000-8000-000000000082','47000000-0000-4000-8000-000000000015','published',jsonb_build_array('47000000-0000-4000-8000-000000000085')),
 ('47000000-0000-4000-8000-000000000091','47000000-0000-4000-8000-000000000001','47000000-0000-4000-8000-000000000075','47000000-0000-4000-8000-000000000082','47000000-0000-4000-8000-000000000015','submitted',jsonb_build_array('47000000-0000-4000-8000-000000000085')),
 ('47000000-0000-4000-8000-000000000092','47000000-0000-4000-8000-000000000001','47000000-0000-4000-8000-000000000076','47000000-0000-4000-8000-000000000082','47000000-0000-4000-8000-000000000015','approved',jsonb_build_array('47000000-0000-4000-8000-000000000085'));

alter table public.grading_configurations enable always trigger trg_legacy_grade_write_freeze_20270102;
alter table public.grading_configuration_versions enable always trigger trg_legacy_grade_write_freeze_20270102;
alter table public.computed_results enable always trigger trg_legacy_grade_write_freeze_20270102;
alter table public.grade_submission_batches enable always trigger trg_legacy_grade_write_freeze_20270102;

-- Additional offerings and batch states used to verify disposition, atomicity, and locks.
insert into public.sections (id, school_id, school_year_id, grade_level_id, name)
  values ('47000000-0000-4000-8000-000000000054','47000000-0000-4000-8000-000000000031','47000000-0000-4000-8000-000000000041','One-C');
insert into public.class_offerings (id, school_id, academic_period_id, section_id, learning_area_id, primary_teacher_id)
  values
  ('47000000-0000-4000-8000-000000000076','47000000-0000-4000-8000-000000000001','47000000-0000-4000-8000-000000000074','47000000-0000-4000-8000-000000000052','47000000-0000-4000-8000-000000000073','47000000-0000-4000-8000-000000000091'),
  ('47000000-0000-4000-8000-000000000077','47000000-0000-4000-8000-000000000001','47000000-0000-4000-8000-000000000074','47000000-0000-4000-8000-000000000054','47000000-0000-4000-8000-000000000073','47000000-0000-4000-8000-000000000091');
insert into public.grade_submission_batches (id, school_id, class_offering_id, config_version_id, submitted_by, status, result_ids)
values
 ('47000000-0000-4000-8000-000000000087','47000000-0000-4000-8000-000000000001','47000000-0000-4000-8000-000000000075','47000000-0000-4000-8000-000000000082','47000000-0000-4000-8000-000000000015','submitted',jsonb_build_array('47000000-0000-4000-8000-000000000085')),
 ('47000000-0000-4000-8000-000000000088','47000000-0000-4000-8000-000000000001','47000000-0000-4000-8000-000000000076','47000000-0000-4000-8000-000000000082','47000000-0000-4000-8000-000000000015','approved',jsonb_build_array('47000000-0000-4000-8000-000000000085')),
 ('47000000-0000-4000-8000-000000000089','47000000-0000-4000-8000-000000000001','47000000-0000-4000-8000-000000000077','47000000-0000-4000-8000-000000000082','47000000-0000-4000-8000-000000000015','returned',jsonb_build_array('47000000-0000-4000-8000-000000000085')),
 ('47000000-0000-4000-8000-000000000090','47000000-0000-4000-8000-000000000001','47000000-0000-4000-8000-000000000075','47000000-0000-4000-8000-000000000082','47000000-0000-4000-8000-000000000015','published',jsonb_build_array('47000000-0000-4000-8000-000000000085')),
 ('47000000-0000-4000-8000-000000000091','47000000-0000-4000-8000-000000000001','47000000-0000-4000-8000-000000000075','47000000-0000-4000-8000-000000000082','47000000-0000-4000-8000-000000000015','submitted',jsonb_build_array('47000000-0000-4000-8000-000000000085')),
 ('47000000-0000-4000-8000-000000000092','47000000-0000-4000-8000-000000000001','47000000-0000-4000-8000-000000000076','47000000-0000-4000-8000-000000000082','47000000-0000-4000-8000-000000000015','approved',jsonb_build_array('47000000-0000-4000-8000-000000000085'));

alter table public.grading_configurations enable always trigger trg_legacy_grade_write_freeze_20270102;
alter table public.grading_configuration_versions enable always trigger trg_legacy_grade_write_freeze_20270102;
alter table public.computed_results enable always trigger trg_legacy_grade_write_freeze_20270102;
alter table public.grade_submission_batches enable always trigger trg_legacy_grade_write_freeze_20270102;

-- Platform owner fixture (user 16 in school A) and a school_admin (user 15) via the appointment guard.
insert into public.school_memberships (id, school_id, profile_id, status) values ('47000000-0000-4000-8000-000000000027','47000000-0000-4000-8000-000000000001','47000000-0000-4000-8000-000000000016','active');
insert into public.membership_roles (school_id,membership_id,role_id)
  select '47000000-0000-4000-8000-000000000001','47000000-0000-4000-8000-000000000027',id from public.role_definitions where school_id is null and is_platform_role limit 1;
insert into public.school_admin_appointments (id, school_id, target_membership_id, requested_by, request_reason, status, approved_by, approved_at, approval_reason)
  values ('47000000-0000-4000-8000-000000000095','47000000-0000-4000-8000-000000000001','47000000-0000-4000-8000-000000000025','47000000-0000-4000-8000-000000000013','T47 synthetic fixture','approved','47000000-0000-4000-8000-000000000011',now(),'T47 synthetic fixture');
select pg_temp.act_as('47000000-0000-4000-8000-000000000011');
insert into public.membership_roles (school_id, membership_id, role_id, admin_appointment_id)
  select '47000000-0000-4000-8000-000000000001','47000000-0000-4000-8000-000000000025',id,'47000000-0000-4000-8000-000000000095' from public.role_definitions where school_id is null and role_key='school_admin';

-- Give the school administrator the batch-read permission for the history-view assertion.
insert into public.role_permissions (role_id, permission_code)
select id, 'results.read_school'
from public.role_definitions
where school_id is null and role_key = 'school_admin'
on conflict do nothing;

-- The operator is user 16, not the school administrator or a browser-supplied actor.
if (!fixture.includes("47000000-0000-4000-8000-000000000016")) throw new Error("platform operator fixture missing");

grant execute on function pg_temp.act_as(uuid), pg_temp.denied(text, text, text) to service_role;

-- Verify the privileged RPC is server-only and the database independently validates the actor.
do $$
begin
  if has_function_privilege('anon','public.dispose_legacy_grade_batches(uuid,uuid,uuid[],text,text)','EXECUTE')
     or has_function_privilege('authenticated','public.dispose_legacy_grade_batches(uuid,uuid,uuid[],text,text)','EXECUTE')
     or not has_function_privilege('service_role','public.dispose_legacy_grade_batches(uuid,uuid,uuid[],text,text)','EXECUTE') then
    raise exception 'FAIL: batch disposition RPC is not restricted to the server service role.';
  end if;
  if has_table_privilege('authenticated','public.legacy_batch_dispositions','INSERT')
     or has_table_privilege('authenticated','public.legacy_batch_dispositions','UPDATE')
     or has_table_privilege('authenticated','public.legacy_batch_dispositions','DELETE')
     or has_table_privilege('service_role','public.legacy_batch_dispositions','INSERT')
     or has_table_privilege('service_role','public.legacy_batch_dispositions','UPDATE')
     or has_table_privilege('service_role','public.legacy_batch_dispositions','DELETE') then
    raise exception 'FAIL: application roles have direct disposition-table write privileges.';
  end if;
end $$;

-- A school administrator is not a platform operator, even though service_role invokes the RPC.
set local role service_role;
select pg_temp.denied(
  'school administrator cannot act as platform operator',
  $$select public.dispose_legacy_grade_batches(
    '47000000-0000-4000-8000-000000000015',
    '47000000-0000-4000-8000-000000000001',
    array['47000000-0000-4000-8000-000000000086'::uuid],
    'Reviewed legacy inventory',
    'OPS-2027-001'
  )$$,
  '42501'
);

-- Two actionable batches are disposed; returned is deliberately left without a row.
select public.dispose_legacy_grade_batches(
  '47000000-0000-4000-8000-000000000016',
  '47000000-0000-4000-8000-000000000001',
  array[
    '47000000-0000-4000-8000-000000000086'::uuid,
    '47000000-0000-4000-8000-000000000088'::uuid,
    '47000000-0000-4000-8000-000000000089'::uuid
  ],
  'Reviewed legacy batch inventory and confirmed never released',
  'OPS-2027-001'
);

-- Identical retry is idempotent: same operator, status, reason and change reference.
select public.dispose_legacy_grade_batches(
  '47000000-0000-4000-8000-000000000016',
  '47000000-0000-4000-8000-000000000001',
  array[
    '47000000-0000-4000-8000-000000000086'::uuid,
    '47000000-0000-4000-8000-000000000088'::uuid,
    '47000000-0000-4000-8000-000000000089'::uuid
  ],
  'Reviewed legacy batch inventory and confirmed never released',
  'OPS-2027-001'
);

select pg_temp.denied(
  'conflicting retry cannot rewrite disposition context',
  $$select public.dispose_legacy_grade_batches(
    '47000000-0000-4000-8000-000000000016',
    '47000000-0000-4000-8000-000000000001',
    array['47000000-0000-4000-8000-000000000086'::uuid],
    'Different reason',
    'OPS-2027-001'
  )$$,
  '55000'
);

-- A published batch makes the whole reviewed list fail; batch 91 remains undisposed.
select pg_temp.denied(
  'published batch aborts the entire disposition list',
  $$select public.dispose_legacy_grade_batches(
    '47000000-0000-4000-8000-000000000016',
    '47000000-0000-4000-8000-000000000001',
    array[
      '47000000-0000-4000-8000-000000000091'::uuid,
      '47000000-0000-4000-8000-000000000090'::uuid
    ],
    'Reviewed legacy batch inventory and confirmed never released',
    'OPS-2027-001'
  )$$,
  '55000'
);

reset role;

do $$
declare
  v_count integer;
  v_status text;
  v_actor uuid;
  v_disposition uuid;
  v_correction uuid;
begin
  select count(*) into v_count from public.legacy_batch_dispositions;
  if v_count <> 2 then raise exception 'FAIL: expected 2 disposition rows, found %.', v_count; end if;
  if exists (select 1 from public.legacy_batch_dispositions where batch_id = '47000000-0000-4000-8000-000000000089') then
    raise exception 'FAIL: returned batch received a disposition.';
  end if;
  if exists (select 1 from public.legacy_batch_dispositions where batch_id = '47000000-0000-4000-8000-000000000091') then
    raise exception 'FAIL: failed mixed list partially disposed batch 91.';
  end if;
  if (select status from public.grade_submission_batches where id='47000000-0000-4000-8000-000000000086') <> 'submitted'
     or (select status from public.grade_submission_batches where id='47000000-0000-4000-8000-000000000088') <> 'approved' then
    raise exception 'FAIL: original batch status was rewritten.';
  end if;
  if exists (
    select 1 from public.legacy_batch_dispositions
    where actor_id <> '47000000-0000-4000-8000-000000000016'
       or actor_type <> 'platform_super_admin'
       or disposition <> 'retired_never_released'
       or reason <> 'Reviewed legacy batch inventory and confirmed never released'
       or change_reference <> 'OPS-2027-001'
  ) then
    raise exception 'FAIL: disposition actor or immutable context is incorrect.';
  end if;
  select count(*) into v_count from public.audit_logs
  where action_code='grades.batch_retired_never_released'
    and entity_table='legacy_batch_dispositions';
  if v_count <> 2 then raise exception 'FAIL: expected one audit row per disposition, found %.', v_count; end if;

  select id into v_disposition from public.legacy_batch_dispositions
  where batch_id='47000000-0000-4000-8000-000000000086';

  -- A correction is a separate append-only audit record; it never reverses the disposition.
  perform public.record_legacy_batch_disposition_correction(
    '47000000-0000-4000-8000-000000000016',
    v_disposition,
    'Correcting the supporting review reference details',
    'OPS-CORR-001',
    jsonb_build_object('clarification','The original retirement decision remains unchanged.')
  );
  perform public.record_legacy_batch_disposition_correction(
    '47000000-0000-4000-8000-000000000016',
    v_disposition,
    'Correcting the supporting review reference details',
    'OPS-CORR-001',
    jsonb_build_object('clarification','The original retirement decision remains unchanged.')
  );
  select count(*) into v_count from public.legacy_batch_disposition_corrections
  where disposition_id=v_disposition and change_reference='OPS-CORR-001';
  if v_count <> 1 then raise exception 'FAIL: correction retry was not idempotent.'; end if;

  if (select disposition from public.legacy_batch_dispositions where id=v_disposition) <> 'retired_never_released' then
    raise exception 'FAIL: correction changed the original disposition.';
  end if;

  perform pg_temp.denied(
    'conflicting correction retry cannot rewrite correction context',
    format($q$select public.record_legacy_batch_disposition_correction(
      '47000000-0000-4000-8000-000000000016', %L,
      'Different correction reason', 'OPS-CORR-001', '{"clarification":"conflict"}'::jsonb
    )$q$, v_disposition),
    '55000'
  );

  -- Append-only triggers must be ALWAYS enabled on both tables.
  if (select tgenabled from pg_trigger where tgrelid='public.legacy_batch_dispositions'::regclass and tgname='trg_legacy_batch_dispositions_append_only') <> 'A'
     or (select tgenabled from pg_trigger where tgrelid='public.legacy_batch_dispositions'::regclass and tgname='trg_legacy_batch_dispositions_no_truncate') <> 'A'
     or (select tgenabled from pg_trigger where tgrelid='public.legacy_batch_disposition_corrections'::regclass and tgname='trg_legacy_batch_disposition_corrections_append_only') <> 'A'
     or (select tgenabled from pg_trigger where tgrelid='public.legacy_batch_disposition_corrections'::regclass and tgname='trg_legacy_batch_disposition_corrections_no_truncate') <> 'A' then
    raise exception 'FAIL: disposition/correction append-only triggers are not ALWAYS enabled.';
  end if;

  begin
    update public.legacy_batch_dispositions set reason=reason where id=v_disposition;
    raise exception 'FAIL: disposition UPDATE was allowed.';
  exception when sqlstate '55000' then null;
  end;
  begin
    delete from public.legacy_batch_dispositions where id=v_disposition;
    raise exception 'FAIL: disposition DELETE was allowed.';
  exception when sqlstate '55000' then null;
  end;
  begin
    update public.legacy_batch_disposition_corrections
      set reason=reason where disposition_id=v_disposition;
    raise exception 'FAIL: correction UPDATE was allowed.';
  exception when sqlstate '55000' then null;
  end;
  begin
    delete from public.legacy_batch_disposition_corrections
      where disposition_id=v_disposition;
    raise exception 'FAIL: correction DELETE was allowed.';
  exception when sqlstate '55000' then null;
  end;
  begin
    truncate table public.legacy_batch_disposition_corrections;
    raise exception 'FAIL: correction TRUNCATE was allowed.';
  exception when sqlstate '55000' then null;
  end;
end $$;

-- A school administrator who can view the original batch sees the retired label.
set local role authenticated;
select pg_temp.act_as('47000000-0000-4000-8000-000000000015');
do $$
declare v_label text; v_count integer;
begin
  select disposition_label into v_label
  from public.grade_submission_batch_history
  where id='47000000-0000-4000-8000-000000000086';
  if v_label <> 'Retired, never released' then
    raise exception 'FAIL: authorized batch viewer did not see the retired label.';
  end if;
  select count(*) into v_count
  from public.grade_submission_batch_history
  where id='47000000-0000-4000-8000-000000000089';
  if v_count <> 1 then
    raise exception 'FAIL: authorized batch viewer lost access to a returned batch.';
  end if;
end $$;

-- A different school's ordinary user cannot see the batch or its disposition.
select pg_temp.act_as('47000000-0000-4000-8000-000000000012');
do $$
declare v_count integer;
begin
  select count(*) into v_count
  from public.grade_submission_batch_history
  where id='47000000-0000-4000-8000-000000000086';
  if v_count <> 0 then
    raise exception 'FAIL: cross-school user saw a retired batch.';
  end if;
end $$;
reset role;

-- One undisposed submitted batch keeps the offering locked even when another is disposed.
select pg_temp.denied(
  'undisposed submitted batch still locks offering',
  $$insert into public.student_subject_enrollments (school_id, student_id, class_offering_id)
    values ('47000000-0000-4000-8000-000000000001','47000000-0000-4000-8000-000000000061','47000000-0000-4000-8000-000000000075')$$,
  '55000'
);

-- Disposing the remaining submitted batches releases the offering.
set local role service_role;
select public.dispose_legacy_grade_batches(
  '47000000-0000-4000-8000-000000000016',
  '47000000-0000-4000-8000-000000000001',
  array['47000000-0000-4000-8000-000000000087'::uuid,'47000000-0000-4000-8000-000000000091'::uuid],
  'Reviewed legacy batch inventory and confirmed never released',
  'OPS-2027-001'
);
-- Approved batches also lock an offering until disposition.
select pg_temp.denied(
  'undisposed approved batch still locks offering',
  $$insert into public.student_subject_enrollments (school_id, student_id, class_offering_id)
    values ('47000000-0000-4000-8000-000000000001','47000000-0000-4000-8000-000000000062','47000000-0000-4000-8000-000000000076')$$,
  '55000'
);
select public.dispose_legacy_grade_batches(
  '47000000-0000-4000-8000-000000000016',
  '47000000-0000-4000-8000-000000000001',
  array['47000000-0000-4000-8000-000000000092'::uuid],
  'Reviewed legacy batch inventory and confirmed never released',
  'OPS-2027-001'
);
reset role;

-- After all submitted/approved batches are dispositioned, enrolment changes are allowed.
insert into public.student_subject_enrollments (school_id, student_id, class_offering_id)
values
 ('47000000-0000-4000-8000-000000000001','47000000-0000-4000-8000-000000000061','47000000-0000-4000-8000-000000000075'),
 ('47000000-0000-4000-8000-000000000001','47000000-0000-4000-8000-000000000062','47000000-0000-4000-8000-000000000076'),
 ('47000000-0000-4000-8000-000000000001','47000000-0000-4000-8000-000000000061','47000000-0000-4000-8000-000000000077');

do $$
begin
  if not exists (select 1 from public.student_subject_enrollments where student_id='47000000-0000-4000-8000-000000000061' and class_offering_id='47000000-0000-4000-8000-000000000075')
     or not exists (select 1 from public.student_subject_enrollments where student_id='47000000-0000-4000-8000-000000000062' and class_offering_id='47000000-0000-4000-8000-000000000076')
     or not exists (select 1 from public.student_subject_enrollments where student_id='47000000-0000-4000-8000-000000000061' and class_offering_id='47000000-0000-4000-8000-000000000077') then
    raise exception 'FAIL: released or returned offering locks still block valid enrolment changes.';
  end if;
  raise notice 'PASS: Stage 4 dispositions, operator identity, idempotency, atomicity, corrections, viewer label, and enrolment-lock release.';
end $$;

rollback;
