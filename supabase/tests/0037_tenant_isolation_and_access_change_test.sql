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

insert into auth.users (id, email) select id, 't37-' || n || '@example.invalid'
from unnest(array['37000000-0000-4000-8000-000000000011','37000000-0000-4000-8000-000000000012','37000000-0000-4000-8000-000000000013','37000000-0000-4000-8000-000000000014','37000000-0000-4000-8000-000000000015','37000000-0000-4000-8000-000000000016']::uuid[]) with ordinality x(id, n);
insert into public.profiles (id, email, display_name) select id, email, 'T37 synthetic' from auth.users where email like 't37-%';
insert into public.schools (id, code, name, school_type) values
  ('37000000-0000-4000-8000-000000000001', 'T37_A', 'T37 Synthetic A', 'private'), ('37000000-0000-4000-8000-000000000002', 'T37_B', 'T37 Synthetic B', 'private');
insert into public.school_memberships (id, school_id, profile_id, status) values
  ('37000000-0000-4000-8000-000000000021','37000000-0000-4000-8000-000000000001','37000000-0000-4000-8000-000000000011','active'), ('37000000-0000-4000-8000-000000000022','37000000-0000-4000-8000-000000000002','37000000-0000-4000-8000-000000000012','active'),
  ('37000000-0000-4000-8000-000000000023','37000000-0000-4000-8000-000000000001','37000000-0000-4000-8000-000000000013','active'), ('37000000-0000-4000-8000-000000000024','37000000-0000-4000-8000-000000000002','37000000-0000-4000-8000-000000000014','active'),
  ('37000000-0000-4000-8000-000000000025','37000000-0000-4000-8000-000000000001','37000000-0000-4000-8000-000000000015','active'), ('37000000-0000-4000-8000-000000000026','37000000-0000-4000-8000-000000000002','37000000-0000-4000-8000-000000000016','active');
insert into public.role_definitions (id, school_id, role_key, label) values
  ('37000000-0000-4000-8000-000000000092','37000000-0000-4000-8000-000000000001','t27_registrar','T37 Registrar'), ('37000000-0000-4000-8000-000000000093','37000000-0000-4000-8000-000000000002','t27_registrar','T37 Registrar');
insert into public.role_permissions (role_id, permission_code) values ('37000000-0000-4000-8000-000000000092','academics.manage'), ('37000000-0000-4000-8000-000000000093','academics.manage');
insert into public.membership_roles (school_id, membership_id, role_id) values
  ('37000000-0000-4000-8000-000000000001','37000000-0000-4000-8000-000000000021','37000000-0000-4000-8000-000000000092'), ('37000000-0000-4000-8000-000000000002','37000000-0000-4000-8000-000000000022','37000000-0000-4000-8000-000000000093');
insert into public.membership_roles (school_id, membership_id, role_id)
select m.school_id, m.id, r.id from public.school_memberships m
join public.role_definitions r on r.school_id is null and r.role_key =
  case when m.id in ('37000000-0000-4000-8000-000000000023','37000000-0000-4000-8000-000000000024') then 'principal' else 'teacher' end
where m.id in ('37000000-0000-4000-8000-000000000023','37000000-0000-4000-8000-000000000024','37000000-0000-4000-8000-000000000025','37000000-0000-4000-8000-000000000026');

insert into public.school_years (id, school_id, code, label, start_date, end_date, status) values
  ('37000000-0000-4000-8000-000000000031','37000000-0000-4000-8000-000000000001','SY1','SY 1','2026-06-01','2027-03-31','active'),
  ('37000000-0000-4000-8000-000000000032','37000000-0000-4000-8000-000000000001','SY2','SY 2','2027-06-01','2028-03-31','planned');
insert into public.grade_levels (id, school_id, code, label, stage, sort_order) values
  ('37000000-0000-4000-8000-000000000041','37000000-0000-4000-8000-000000000001','G7','Grade 7','junior_high',7), ('37000000-0000-4000-8000-000000000042','37000000-0000-4000-8000-000000000001','G8','Grade 8','junior_high',8);
insert into public.teacher_profiles (id, school_id, membership_id, employee_number) values ('37000000-0000-4000-8000-000000000091','37000000-0000-4000-8000-000000000001','37000000-0000-4000-8000-000000000025','T37');
insert into public.sections (id, school_id, school_year_id, grade_level_id, name) values
  ('37000000-0000-4000-8000-000000000051','37000000-0000-4000-8000-000000000001','37000000-0000-4000-8000-000000000031','37000000-0000-4000-8000-000000000041','One'), ('37000000-0000-4000-8000-000000000052','37000000-0000-4000-8000-000000000001','37000000-0000-4000-8000-000000000031','37000000-0000-4000-8000-000000000041','Two'), ('37000000-0000-4000-8000-000000000053','37000000-0000-4000-8000-000000000001','37000000-0000-4000-8000-000000000032','37000000-0000-4000-8000-000000000042','Three');
insert into public.student_profiles (id, school_id, student_number, first_name, last_name) values
  ('37000000-0000-4000-8000-000000000061','37000000-0000-4000-8000-000000000001','T37-1','Synthetic','Learner'), ('37000000-0000-4000-8000-000000000062','37000000-0000-4000-8000-000000000001','T37-2','Synthetic','Second');

-- Legacy grading fixtures (owner inserts).
insert into public.curricula (id, school_id, code, title) values ('37000000-0000-4000-8000-000000000071','37000000-0000-4000-8000-000000000001','T37CUR','T37 Curriculum');
insert into public.curriculum_versions (id, school_id, curriculum_id, version_label, effective_date) values ('37000000-0000-4000-8000-000000000072','37000000-0000-4000-8000-000000000001','37000000-0000-4000-8000-000000000071','v1','2026-06-01');
insert into public.learning_areas (id, school_id, curriculum_version_id, code, title) values ('37000000-0000-4000-8000-000000000073','37000000-0000-4000-8000-000000000001','37000000-0000-4000-8000-000000000072','T37','T37 Subject');
insert into public.academic_periods (id, school_id, school_year_id, code, label, period_type, sequence_no, start_date, end_date)
  values ('37000000-0000-4000-8000-000000000074','37000000-0000-4000-8000-000000000001','37000000-0000-4000-8000-000000000031','T1','Term 1','term',1,'2026-06-01','2026-09-30');
insert into public.class_offerings (id, school_id, academic_period_id, section_id, learning_area_id, primary_teacher_id)
  values ('37000000-0000-4000-8000-000000000075','37000000-0000-4000-8000-000000000001','37000000-0000-4000-8000-000000000074','37000000-0000-4000-8000-000000000051','37000000-0000-4000-8000-000000000073','37000000-0000-4000-8000-000000000091');
insert into public.grading_configurations (id, school_id, config_code, title, assessment_approach) values ('37000000-0000-4000-8000-000000000081','37000000-0000-4000-8000-000000000001','T37CFG','T37 config','numerical');
insert into public.grading_configuration_versions (id, school_id, configuration_id, version_number, definition_json)
  values ('37000000-0000-4000-8000-000000000082','37000000-0000-4000-8000-000000000001','37000000-0000-4000-8000-000000000081',1,'{}');
insert into public.computed_results (id, school_id, class_offering_id, student_id, config_version_id, engine_version,
  result_status, final_numeric_grade, input_snapshot_json, snapshot_checksum) values
  ('37000000-0000-4000-8000-000000000084','37000000-0000-4000-8000-000000000001','37000000-0000-4000-8000-000000000075','37000000-0000-4000-8000-000000000061','37000000-0000-4000-8000-000000000082','t37','finalized',80,'{}',repeat('0',64)),
  ('37000000-0000-4000-8000-000000000085','37000000-0000-4000-8000-000000000001','37000000-0000-4000-8000-000000000075','37000000-0000-4000-8000-000000000062','37000000-0000-4000-8000-000000000082','t37','draft',81,'{}',repeat('0',64));
insert into public.grade_submission_batches (id, school_id, class_offering_id, config_version_id, submitted_by, status, result_ids)
  values ('37000000-0000-4000-8000-000000000086','37000000-0000-4000-8000-000000000001','37000000-0000-4000-8000-000000000075','37000000-0000-4000-8000-000000000082','37000000-0000-4000-8000-000000000015','submitted', jsonb_build_array('37000000-0000-4000-8000-000000000085'::text));



-- Platform owner fixture (user 16 in school A) and a school_admin (user 15) via the appointment guard.
insert into public.school_memberships (id, school_id, profile_id, status) values ('37000000-0000-4000-8000-000000000027','37000000-0000-4000-8000-000000000001','37000000-0000-4000-8000-000000000016','active');
insert into public.membership_roles (school_id,membership_id,role_id)
  select '37000000-0000-4000-8000-000000000001','37000000-0000-4000-8000-000000000027',id from public.role_definitions where school_id is null and is_platform_role limit 1;
insert into public.school_admin_appointments (id, school_id, target_membership_id, requested_by, request_reason, status, approved_by, approved_at, approval_reason)
  values ('37000000-0000-4000-8000-000000000095','37000000-0000-4000-8000-000000000001','37000000-0000-4000-8000-000000000025','37000000-0000-4000-8000-000000000013','T37 synthetic fixture','approved','37000000-0000-4000-8000-000000000011',now(),'T37 synthetic fixture');
select pg_temp.act_as('37000000-0000-4000-8000-000000000011');
insert into public.membership_roles (school_id, membership_id, role_id, admin_appointment_id)
  select '37000000-0000-4000-8000-000000000001','37000000-0000-4000-8000-000000000025',id,'37000000-0000-4000-8000-000000000095' from public.role_definitions where school_id is null and role_key='school_admin';
select set_config('request.jwt.claims', '{}', true);
update public.schools set status='inactive' where id='37000000-0000-4000-8000-000000000002';

set local role authenticated;
select pg_temp.act_as('37000000-0000-4000-8000-000000000015');
do $$ declare n int; begin
  if (select count(*) from public.school_memberships where id='37000000-0000-4000-8000-000000000027')
   + (select count(*) from public.membership_roles where membership_id='37000000-0000-4000-8000-000000000027')
   + (select count(*) from public.profiles where id='37000000-0000-4000-8000-000000000016') <> 0 then
    raise exception 'FAIL: school admin can see the platform owner.';
  end if;
  update public.school_memberships set status='suspended' where id='37000000-0000-4000-8000-000000000027';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: school admin changed the platform owner membership.'; end if;
  delete from public.school_memberships where id='37000000-0000-4000-8000-000000000027';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: school admin deleted the platform owner membership.'; end if;
  if (select count(*) from public.school_memberships where school_id='37000000-0000-4000-8000-000000000001') = 0 then
    raise exception 'FAIL: school admin lost sight of ordinary memberships.';
  end if;
  raise notice 'PASS: platform owner hidden and protected.';
end $$;
select pg_temp.denied('self-assign principal', $q$insert into public.membership_roles (school_id, membership_id, role_id) select '37000000-0000-4000-8000-000000000001','37000000-0000-4000-8000-000000000025',id from public.role_definitions where school_id is null and role_key='principal'$q$);
-- the same admin may still assign an ordinary role to someone else
insert into public.membership_roles (school_id, membership_id, role_id)
  select '37000000-0000-4000-8000-000000000001','37000000-0000-4000-8000-000000000023',id from public.role_definitions where school_id is null and role_key='teacher';
do $$ begin
  if not exists (select 1 from public.audit_logs where school_id='37000000-0000-4000-8000-000000000001' and entity_table='membership_roles'
       and action_code='membership_roles.insert' and actor_profile_id='37000000-0000-4000-8000-000000000015') then
    raise exception 'FAIL: role assignment not audited.';
  end if;
  raise notice 'PASS: role assignment audited with actor.';
end $$;
reset role;
select set_config('request.jwt.claims', '{}', true);
update public.schools set status='inactive' where id='37000000-0000-4000-8000-000000000001';
set local role authenticated;
select pg_temp.act_as('37000000-0000-4000-8000-000000000015');
select pg_temp.denied('school admin reactivates own school', $q$update public.schools set status='active' where id='37000000-0000-4000-8000-000000000001'$q$);
select pg_temp.act_as('37000000-0000-4000-8000-000000000016');
do $$ declare n int; begin
  update public.schools set status='active' where id='37000000-0000-4000-8000-000000000001';
  get diagnostics n = row_count;
  if n <> 1 or not private.is_super_admin() then raise exception 'FAIL: platform owner lost control.'; end if;
  raise notice 'PASS: platform owner retains control.';
end $$;
reset role;
-- extra synthetic School A rows
update public.profiles set is_active=true, deactivated_at=null where id='37000000-0000-4000-8000-000000000011';
update public.grade_submission_batches set status='returned' where school_id='37000000-0000-4000-8000-000000000001';
insert into public.student_identifiers (school_id, student_id, deped_lrn) values ('37000000-0000-4000-8000-000000000001','37000000-0000-4000-8000-000000000061','000000000037');
insert into public.student_subject_enrollments (school_id, student_id, class_offering_id) values ('37000000-0000-4000-8000-000000000001','37000000-0000-4000-8000-000000000061','37000000-0000-4000-8000-000000000075');
insert into public.student_section_enrollments (school_id, student_id, school_year_id, section_id) values ('37000000-0000-4000-8000-000000000001','37000000-0000-4000-8000-000000000061','37000000-0000-4000-8000-000000000031','37000000-0000-4000-8000-000000000051');
select pg_temp.act_as('37000000-0000-4000-8000-000000000011');
insert into public.school_announcements (school_id, author_profile_id, title, body) values ('37000000-0000-4000-8000-000000000001','37000000-0000-4000-8000-000000000011','T37 title','T37 body text');
insert into public.school_chat_messages (school_id, sender_profile_id, sender_name, body) values ('37000000-0000-4000-8000-000000000001','37000000-0000-4000-8000-000000000011','T37','T37 message');
insert into public.report_snapshots (school_id, report_type, payload_json, payload_checksum, generated_by) select '37000000-0000-4000-8000-000000000001','class_record','{}',repeat('0',64),'37000000-0000-4000-8000-000000000011' from (select pg_temp.act_as('37000000-0000-4000-8000-000000000011')) x;
-- attacker: School B member holding every school-B role that can be held
insert into public.membership_roles (school_id, membership_id, role_id) select '37000000-0000-4000-8000-000000000002','37000000-0000-4000-8000-000000000022',id from public.role_definitions where school_id is null and role_key in ('principal','teacher','class_adviser');
insert into public.role_permissions (role_id, permission_code) select '37000000-0000-4000-8000-000000000093', code from public.permissions where not is_protected and not is_platform_only on conflict do nothing;
create temp table snap(t text, j jsonb) on commit drop;
create temp table res(t text, a_rows int, sel int, upd text, del text, ins text) on commit drop;
grant all on snap, res to authenticated;
do $$ declare t text; begin
 for t in select c.relname from pg_class c join pg_attribute a on a.attrelid=c.oid and a.attname='school_id' where c.relnamespace='public'::regnamespace and c.relkind='r' order by 1 loop
  execute format('insert into snap select %L, to_jsonb(x) from public.%I x where school_id=''37000000-0000-4000-8000-000000000001'' limit 1', t, t);
  execute format('insert into res(t,a_rows) select %L, count(*) from public.%I where school_id=''37000000-0000-4000-8000-000000000001''', t, t);
 end loop; end $$;
set local role authenticated; select pg_temp.act_as('37000000-0000-4000-8000-000000000012');
do $$ declare r record; n int; v text; s jsonb; begin
 for r in select * from res where a_rows > 0 loop
  execute format('select count(*) from public.%I where school_id=''37000000-0000-4000-8000-000000000001''', r.t) into n; update res set sel=n where t=r.t;
  begin execute format('update public.%I set school_id=school_id where school_id=''37000000-0000-4000-8000-000000000001''', r.t); get diagnostics n=row_count; v:=n::text; raise exception 'undo' using errcode='P0099', detail=v;
  exception when sqlstate 'P0099' then get stacked diagnostics v=pg_exception_detail; when others then v:=sqlstate; end; update res set upd=v where t=r.t;
  begin execute format('delete from public.%I where school_id=''37000000-0000-4000-8000-000000000001''', r.t); get diagnostics n=row_count; v:=n::text; raise exception 'undo' using errcode='P0099', detail=v;
  exception when sqlstate 'P0099' then get stacked diagnostics v=pg_exception_detail; when others then v:=sqlstate; end; update res set del=v where t=r.t;
  select j into s from snap where t=r.t; if s ? 'id' and jsonb_typeof(s->'id')='string' then s := s || jsonb_build_object('id', gen_random_uuid()); end if;
  begin execute format('insert into public.%I overriding system value select * from jsonb_populate_record(null::public.%I, $1)', r.t, r.t) using s; raise exception 'undo' using errcode='P0099', detail='INSERTED';
  exception when sqlstate 'P0099' then get stacked diagnostics v=pg_exception_detail; when others then v:=sqlstate; end; update res set ins=v where t=r.t;
 end loop; end $$;
reset role;
do $$ declare bad text; begin
  select string_agg(t, ', ') into bad from res where a_rows > 0
    and (sel <> 0 or upd not in ('0','42501') or del not in ('0','42501') or ins = 'INSERTED' or ins is null);
  if bad is not null then raise exception 'FAIL: school B reached school A rows in: %', bad; end if;
  if (select count(*) from res where a_rows > 0) < 20 then raise exception 'FAIL: cross-school fixture too small.'; end if;
  raise notice 'PASS: cross-school select/insert/update/delete denied on % tables.', (select count(*) from res where a_rows > 0);
end $$;

rollback;
