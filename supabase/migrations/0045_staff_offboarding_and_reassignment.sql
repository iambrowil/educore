-- EduCore Migration 0045: remove a teacher's access and hand their classes to someone else.
-- Additive; nothing is deleted. Administrator accounts are refused here on purpose:
-- removing an administrator belongs to the Owner role, which does not exist yet.
-- Rollback: drop the four public functions, private.audit_teaching_change and its triggers.

begin;

create or replace function private.assert_reason(p_reason text)
returns text language plpgsql immutable set search_path = public, pg_temp as $$
begin
  if char_length(btrim(coalesce(p_reason, ''))) < 5 then
    raise exception 'Give a reason of at least 5 characters.' using errcode = '22023';
  end if;
  return btrim(p_reason);
end;
$$;

create or replace function private.lock_non_admin_membership(p_membership_id uuid)
returns public.school_memberships language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v public.school_memberships;
begin
  select * into v from public.school_memberships where id = p_membership_id for update;
  -- Same answer for unknown, other-school and platform rows: nothing is revealed.
  if not found or not private.has_permission(v.school_id, 'memberships.manage')
     or (private.is_platform_membership(v.id) and not private.is_super_admin()) then
    raise exception 'You are not allowed to manage this staff account.' using errcode = '42501';
  end if;
  if v.profile_id = auth.uid() then
    raise exception 'You cannot remove or restore your own access.' using errcode = '42501';
  end if;
  if exists (select 1 from public.membership_roles mr
             join public.role_permissions rp on rp.role_id = mr.role_id
             join public.permissions p on p.code = rp.permission_code
             where mr.membership_id = v.id and mr.is_active and p.is_protected)
     and not private.is_super_admin() then
    raise exception 'Administrator accounts cannot be removed here.' using errcode = '42501';
  end if;
  return v;
end;
$$;

create or replace function public.remove_staff_access(p_membership_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_reason text := private.assert_reason(p_reason);
  v public.school_memberships := private.lock_non_admin_membership(p_membership_id);
begin
  if v.status <> 'active' then
    raise exception 'This account does not have active access.' using errcode = '22023';
  end if;
  update public.school_memberships set status = 'suspended' where id = v.id;
  update public.teacher_profiles set employment_status = 'separated'
    where school_id = v.school_id and membership_id = v.id;
  update public.teacher_assignments ta set is_active = false
    from public.teacher_profiles tp
    where tp.id = ta.teacher_id and tp.membership_id = v.id and ta.is_active;
  insert into public.audit_logs (school_id, actor_profile_id, action_code, entity_table, entity_id, details_json)
  values (v.school_id, auth.uid(), 'staff.access_removed', 'school_memberships', v.id,
          jsonb_build_object('reason', v_reason));
end;
$$;

create or replace function public.restore_staff_access(p_membership_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_reason text := private.assert_reason(p_reason);
  v public.school_memberships := private.lock_non_admin_membership(p_membership_id);
begin
  if v.status <> 'suspended' then
    raise exception 'Only suspended accounts can be restored.' using errcode = '22023';
  end if;
  update public.school_memberships set status = 'active' where id = v.id;
  update public.teacher_profiles set employment_status = 'active'
    where school_id = v.school_id and membership_id = v.id and employment_status = 'separated';
  insert into public.audit_logs (school_id, actor_profile_id, action_code, entity_table, entity_id, details_json)
  values (v.school_id, auth.uid(), 'staff.access_restored', 'school_memberships', v.id,
          jsonb_build_object('reason', v_reason));
end;
$$;

create or replace function private.assert_available_teacher(p_school_id uuid, p_teacher_id uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not exists (select 1 from public.teacher_profiles tp
                 join public.school_memberships sm on sm.id = tp.membership_id and sm.school_id = tp.school_id
                 where tp.id = p_teacher_id and tp.school_id = p_school_id
                   and tp.employment_status = 'active' and sm.status = 'active') then
    raise exception 'Choose an active teacher of this school.' using errcode = '22023';
  end if;
end;
$$;

-- p_ends_on null: the new teacher takes over. p_ends_on set: acting teacher until that date.
create or replace function public.reassign_class(p_offering_id uuid, p_teacher_id uuid, p_reason text, p_ends_on date default null)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_reason text := private.assert_reason(p_reason);
  v public.class_offerings;
begin
  select * into v from public.class_offerings where id = p_offering_id for update;
  if not found or not private.has_permission(v.school_id, 'academics.manage') then
    raise exception 'You are not allowed to reassign this class.' using errcode = '42501';
  end if;
  if v.status = 'archived' then
    raise exception 'Archived classes cannot be reassigned.' using errcode = '22023';
  end if;
  perform private.assert_available_teacher(v.school_id, p_teacher_id);
  if p_ends_on is null then
    update public.class_offerings set primary_teacher_id = p_teacher_id where id = v.id;
  else
    if p_ends_on < current_date then
      raise exception 'The end date cannot be in the past.' using errcode = '22023';
    end if;
    insert into public.teacher_assignments (school_id, teacher_id, class_offering_id, assignment_role, effective_from, effective_to)
    values (v.school_id, p_teacher_id, v.id, 'substitute', current_date, p_ends_on);
  end if;
  insert into public.audit_logs (school_id, actor_profile_id, action_code, entity_table, entity_id, details_json)
  values (v.school_id, auth.uid(), 'class.reassigned', 'class_offerings', v.id,
          jsonb_build_object('reason', v_reason, 'teacher_id', p_teacher_id, 'previous_teacher_id', v.primary_teacher_id, 'ends_on', p_ends_on));
end;
$$;

create or replace function public.reassign_advisory(p_section_id uuid, p_teacher_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_reason text := private.assert_reason(p_reason);
  v public.sections;
begin
  select * into v from public.sections where id = p_section_id for update;
  if not found or not private.has_permission(v.school_id, 'academics.manage') then
    raise exception 'You are not allowed to reassign this advisory.' using errcode = '42501';
  end if;
  if v.status = 'archived' then
    raise exception 'Archived sections cannot be reassigned.' using errcode = '22023';
  end if;
  perform private.assert_available_teacher(v.school_id, p_teacher_id);
  update public.sections set adviser_teacher_id = p_teacher_id where id = v.id;
  insert into public.audit_logs (school_id, actor_profile_id, action_code, entity_table, entity_id, details_json)
  values (v.school_id, auth.uid(), 'advisory.reassigned', 'sections', v.id,
          jsonb_build_object('reason', v_reason, 'teacher_id', p_teacher_id, 'previous_teacher_id', v.adviser_teacher_id));
end;
$$;

-- Direct table writes remain possible for academic admins, so record them too.
create or replace function private.audit_teaching_change()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v jsonb := to_jsonb(new);
  o jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) else '{}'::jsonb end;
  k text := tg_argv[0];
begin
  if tg_table_name <> 'teacher_assignments' and (o ->> k) is not distinct from (v ->> k) then
    return new;
  end if;
  insert into public.audit_logs (school_id, actor_profile_id, action_code, entity_table, entity_id, details_json)
  values ((v ->> 'school_id')::uuid, (select p.id from public.profiles p where p.id = auth.uid()),
          tg_table_name || '.teacher_' || lower(tg_op), tg_table_name, (v ->> 'id')::uuid,
          jsonb_build_object('before', o ->> k, 'after', v ->> k, 'is_active', v -> 'is_active', 'effective_to', v -> 'effective_to'));
  return new;
end;
$$;

create trigger trg_audit_offering_teacher_0045 after insert or update on public.class_offerings
  for each row execute function private.audit_teaching_change('primary_teacher_id');
create trigger trg_audit_section_adviser_0045 after insert or update on public.sections
  for each row execute function private.audit_teaching_change('adviser_teacher_id');
create trigger trg_audit_teacher_assignment_0045 after insert or update on public.teacher_assignments
  for each row execute function private.audit_teaching_change('teacher_id');

revoke all on function private.assert_reason(text), private.lock_non_admin_membership(uuid),
  private.assert_available_teacher(uuid, uuid), private.audit_teaching_change() from public, anon, authenticated;
revoke all on function public.remove_staff_access(uuid, text), public.restore_staff_access(uuid, text),
  public.reassign_class(uuid, uuid, text, date), public.reassign_advisory(uuid, uuid, text) from public, anon;
grant execute on function public.remove_staff_access(uuid, text), public.restore_staff_access(uuid, text),
  public.reassign_class(uuid, uuid, text, date), public.reassign_advisory(uuid, uuid, text) to authenticated;

commit;
