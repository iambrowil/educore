-- EduCore Migration 0033: SECURITY DEFINER RPC audit follow-up.
-- See docs/security-definer-rpc-audit.md. Additive; no data is changed.
--
-- 1. revise_computed_result: restrict the legacy entry point.
--    No application code calls it. It accepts caller-supplied grades, evidence
--    snapshot and checksum, outside the submit/review/publish flow. The function,
--    result_revisions history and the finalized-result trigger are all kept.
--    Rollback: grant execute on the signature below to authenticated.
--
-- 2. Section enrollment audit. create/assign/transfer/progression change a
--    learner's placement without writing audit_logs, and a transfer records no
--    actor anywhere. A table trigger covers the RPCs and direct table writes.
--    Rollback: drop trigger trg_audit_section_enrollments.

begin;

revoke execute on function public.revise_computed_result(
  uuid, text, numeric, numeric, text, jsonb, jsonb, text, text
) from public, anon, authenticated;

create or replace function private.audit_section_enrollment()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_row public.student_section_enrollments%rowtype;
  v_old_status text;
begin
  if tg_op = 'DELETE' then
    v_row := old;
    v_old_status := old.enrollment_status;
  else
    v_row := new;
    if tg_op = 'UPDATE' then
      v_old_status := old.enrollment_status;
      if (new.student_id, new.section_id, new.school_year_id, new.enrollment_status,
          new.effective_from, new.effective_to)
         is not distinct from
         (old.student_id, old.section_id, old.school_year_id, old.enrollment_status,
          old.effective_from, old.effective_to) then
        return new;
      end if;
    end if;
  end if;

  insert into public.audit_logs (
    school_id, actor_profile_id, action_code, entity_table, entity_id, details_json
  ) values (
    v_row.school_id,
    -- Null for service or maintenance writes that have no signed-in profile.
    (select p.id from public.profiles p where p.id = auth.uid()),
    'section_enrollment.' || case tg_op when 'INSERT' then 'created'
      when 'UPDATE' then 'changed' else 'deleted' end,
    'student_section_enrollments',
    v_row.id,
    jsonb_build_object(
      'student_id', v_row.student_id,
      'section_id', v_row.section_id,
      'school_year_id', v_row.school_year_id,
      'previous_status', v_old_status,
      'status', case when tg_op = 'DELETE' then null else v_row.enrollment_status end
    )
  );

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

revoke all on function private.audit_section_enrollment() from public, anon, authenticated;

drop trigger if exists trg_audit_section_enrollments on public.student_section_enrollments;
create trigger trg_audit_section_enrollments
  after insert or update or delete on public.student_section_enrollments
  for each row execute function private.audit_section_enrollment();

commit;
