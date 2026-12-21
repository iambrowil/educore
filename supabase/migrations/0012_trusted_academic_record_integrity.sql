-- EduCore Migration 0012: Trusted Academic Record Integrity
-- Hardens finalized result revisions, official report snapshots, and audit provenance.
-- Apply after Migration 0010. This migration does not modify existing academic records.

begin;

-- ---------------------------------------------------------------------------
-- 1. Finalized result changes must have an immutable, matching revision record.
--    The only supported revision path is the transactional RPC below.
-- ---------------------------------------------------------------------------
create or replace function private.protect_finalized_result()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_previous_snapshot jsonb;
  v_new_snapshot jsonb;
  v_has_revision boolean;
begin
  if old.result_status in ('finalized', 'revised') then
    if not private.has_permission(old.school_id, 'results.revise') then
      raise exception 'Finalized results are locked. An authorized revision is required.'
        using errcode = '42501';
    end if;

    if new.school_id <> old.school_id
       or new.config_version_id <> old.config_version_id then
      raise exception 'Historical result tenant and grading configuration cannot be changed.'
        using errcode = '22000';
    end if;

    v_previous_snapshot := jsonb_build_object(
      'result_status', old.result_status,
      'raw_weighted_score', old.raw_weighted_score,
      'final_numeric_grade', old.final_numeric_grade,
      'final_descriptor', old.final_descriptor,
      'competency_summary', old.competency_summary,
      'input_snapshot_json', old.input_snapshot_json,
      'snapshot_checksum', old.snapshot_checksum,
      'engine_version', old.engine_version
    );

    v_new_snapshot := jsonb_build_object(
      'result_status', new.result_status,
      'raw_weighted_score', new.raw_weighted_score,
      'final_numeric_grade', new.final_numeric_grade,
      'final_descriptor', new.final_descriptor,
      'competency_summary', new.competency_summary,
      'input_snapshot_json', new.input_snapshot_json,
      'snapshot_checksum', new.snapshot_checksum,
      'engine_version', new.engine_version
    );

    select exists (
      select 1
      from public.result_revisions rr
      where rr.school_id = old.school_id
        and rr.computed_result_id = old.id
        and rr.requested_by = auth.uid()
        and rr.previous_snapshot = v_previous_snapshot
        and rr.new_snapshot = v_new_snapshot
    ) into v_has_revision;

    if not v_has_revision then
      raise exception 'A matching immutable result revision record is required.'
        using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

create or replace function public.revise_computed_result(
  p_computed_result_id uuid,
  p_reason text,
  p_raw_weighted_score numeric,
  p_final_numeric_grade numeric,
  p_final_descriptor text,
  p_competency_summary jsonb,
  p_input_snapshot_json jsonb,
  p_snapshot_checksum text,
  p_engine_version text
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_result public.computed_results%rowtype;
  v_revision_id uuid := gen_random_uuid();
  v_previous_snapshot jsonb;
  v_new_snapshot jsonb;
begin
  if auth.uid() is null then
    raise exception 'An authenticated user is required to revise a result.'
      using errcode = '42501';
  end if;

  if char_length(btrim(coalesce(p_reason, ''))) < 5
     or char_length(btrim(p_reason)) > 500 then
    raise exception 'Revision reason must contain 5 to 500 characters.'
      using errcode = '22023';
  end if;

  if p_input_snapshot_json is null
     or p_competency_summary is null
     or p_snapshot_checksum is null
     or p_snapshot_checksum !~ '^[0-9a-f]{64}
     or char_length(btrim(coalesce(p_engine_version, ''))) not between 1 and 40 then
    raise exception 'Revision snapshot, checksum, and engine version are required and must be valid.'
      using errcode = '22023';
  end if;

  select *
  into v_result
  from public.computed_results
  where id = p_computed_result_id
  for update;

  if not found then
    raise exception 'Computed result not found.'
      using errcode = 'P0002';
  end if;

  if v_result.result_status not in ('finalized', 'revised') then
    raise exception 'Only finalized results can use the revision workflow.'
      using errcode = '22000';
  end if;

  if not private.has_permission(v_result.school_id, 'results.revise') then
    raise exception 'The results.revise permission is required.'
      using errcode = '42501';
  end if;

  v_previous_snapshot := jsonb_build_object(
    'result_status', v_result.result_status,
    'raw_weighted_score', v_result.raw_weighted_score,
    'final_numeric_grade', v_result.final_numeric_grade,
    'final_descriptor', v_result.final_descriptor,
    'competency_summary', v_result.competency_summary,
    'input_snapshot_json', v_result.input_snapshot_json,
    'snapshot_checksum', v_result.snapshot_checksum,
    'engine_version', v_result.engine_version
  );

  v_new_snapshot := jsonb_build_object(
    'result_status', 'revised',
    'raw_weighted_score', p_raw_weighted_score,
    'final_numeric_grade', p_final_numeric_grade,
    'final_descriptor', p_final_descriptor,
    'competency_summary', p_competency_summary,
    'input_snapshot_json', p_input_snapshot_json,
    'snapshot_checksum', p_snapshot_checksum,
    'engine_version', p_engine_version
  );

  insert into public.result_revisions (
    id, school_id, computed_result_id, previous_snapshot, new_snapshot,
    reason, requested_by
  ) values (
    v_revision_id, v_result.school_id, v_result.id,
    v_previous_snapshot, v_new_snapshot, btrim(p_reason), auth.uid()
  );

  update public.computed_results
  set result_status = 'revised',
      raw_weighted_score = p_raw_weighted_score,
      final_numeric_grade = p_final_numeric_grade,
      final_descriptor = p_final_descriptor,
      competency_summary = p_competency_summary,
      input_snapshot_json = p_input_snapshot_json,
      snapshot_checksum = p_snapshot_checksum,
      engine_version = p_engine_version
  where id = v_result.id;

  insert into public.audit_logs (
    school_id, actor_profile_id, action_code, entity_table, entity_id, details_json
  ) values (
    v_result.school_id,
    auth.uid(),
    'result.revised',
    'computed_results',
    v_result.id,
    jsonb_build_object('revision_id', v_revision_id, 'reason', btrim(p_reason))
  );

  return v_revision_id;
end;
$$;

revoke all on function public.revise_computed_result(
  uuid, text, numeric, numeric, text, jsonb, jsonb, text, text
) from public, anon;
grant execute on function public.revise_computed_result(
  uuid, text, numeric, numeric, text, jsonb, jsonb, text, text
) to authenticated;

-- No client can manufacture a revision or audit event independently of the RPC.
drop policy if exists result_revisions_insert_authorized on public.result_revisions;
revoke insert on public.result_revisions from anon, authenticated;
revoke insert on public.audit_logs from anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Only users authorized to finalize may create official report snapshots.
--    School-wide readers may create draft/non-official snapshots only.
-- ---------------------------------------------------------------------------
drop policy if exists report_snapshots_insert_authorized on public.report_snapshots;

create policy report_snapshots_insert_authorized
  on public.report_snapshots for insert
  to authenticated
  with check (
    (is_official = false and private.has_permission(school_id, 'results.read_school'))
    or
    (is_official = true and private.has_permission(school_id, 'results.finalize'))
  );

commit;

     or char_length(btrim(coalesce(p_engine_version, ''))) not between 1 and 40 then
    raise exception 'Revision snapshot, checksum, and engine version are required and must be valid.'
      using errcode = '22023';
  end if;

  select *
  into v_result
  from public.computed_results
  where id = p_computed_result_id
  for update;

  if not found then
    raise exception 'Computed result not found.'
      using errcode = 'P0002';
  end if;

  if v_result.result_status not in ('finalized', 'revised') then
    raise exception 'Only finalized results can use the revision workflow.'
      using errcode = '22000';
  end if;

  if not private.has_permission(v_result.school_id, 'results.revise') then
    raise exception 'The results.revise permission is required.'
      using errcode = '42501';
  end if;

  v_previous_snapshot := jsonb_build_object(
    'result_status', v_result.result_status,
    'raw_weighted_score', v_result.raw_weighted_score,
    'final_numeric_grade', v_result.final_numeric_grade,
    'final_descriptor', v_result.final_descriptor,
    'competency_summary', v_result.competency_summary,
    'input_snapshot_json', v_result.input_snapshot_json,
    'snapshot_checksum', v_result.snapshot_checksum,
    'engine_version', v_result.engine_version
  );

  v_new_snapshot := jsonb_build_object(
    'result_status', 'revised',
    'raw_weighted_score', p_raw_weighted_score,
    'final_numeric_grade', p_final_numeric_grade,
    'final_descriptor', p_final_descriptor,
    'competency_summary', p_competency_summary,
    'input_snapshot_json', p_input_snapshot_json,
    'snapshot_checksum', p_snapshot_checksum,
    'engine_version', p_engine_version
  );

  insert into public.result_revisions (
    id, school_id, computed_result_id, previous_snapshot, new_snapshot,
    reason, requested_by
  ) values (
    v_revision_id, v_result.school_id, v_result.id,
    v_previous_snapshot, v_new_snapshot, btrim(p_reason), auth.uid()
  );

  update public.computed_results
  set result_status = 'revised',
      raw_weighted_score = p_raw_weighted_score,
      final_numeric_grade = p_final_numeric_grade,
      final_descriptor = p_final_descriptor,
      competency_summary = p_competency_summary,
      input_snapshot_json = p_input_snapshot_json,
      snapshot_checksum = p_snapshot_checksum,
      engine_version = p_engine_version
  where id = v_result.id;

  insert into public.audit_logs (
    school_id, actor_profile_id, action_code, entity_table, entity_id, details_json
  ) values (
    v_result.school_id,
    auth.uid(),
    'result.revised',
    'computed_results',
    v_result.id,
    jsonb_build_object('revision_id', v_revision_id, 'reason', btrim(p_reason))
  );

  return v_revision_id;
end;
$$;

revoke all on function public.revise_computed_result(
  uuid, text, numeric, numeric, text, jsonb, jsonb, text, text
) from public, anon;
grant execute on function public.revise_computed_result(
  uuid, text, numeric, numeric, text, jsonb, jsonb, text, text
) to authenticated;

-- No client can manufacture a revision or audit event independently of the RPC.
drop policy if exists result_revisions_insert_authorized on public.result_revisions;
revoke insert on public.result_revisions from anon, authenticated;
revoke insert on public.audit_logs from anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Only users authorized to finalize may create official report snapshots.
--    School-wide readers may create draft/non-official snapshots only.
-- ---------------------------------------------------------------------------
drop policy if exists report_snapshots_insert_authorized on public.report_snapshots;

create policy report_snapshots_insert_authorized
  on public.report_snapshots for insert
  to authenticated
  with check (
    (is_official = false and private.has_permission(school_id, 'results.read_school'))
    or
    (is_official = true and private.has_permission(school_id, 'results.finalize'))
  );

commit;
