-- EduCore Migration 0029: atomic bulk student progression
-- The wrapper invokes the already-validated single-student RPC inside one PostgreSQL
-- transaction. Any failed row aborts the entire batch; no partial promotion is committed.

begin;

create or replace function public.record_student_progression_batch(
  p_school_id uuid,
  p_target_school_year_id uuid,
  p_decisions jsonb
)
returns uuid[]
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_item jsonb;
  v_result uuid[] := array[]::uuid[];
  v_seen_enrollments uuid[] := array[]::uuid[];
  v_enrollment_id uuid;
  v_student_id uuid;
  v_target_section_id uuid;
  v_decision text;
  v_reason text;
  v_count integer;
begin
  if auth.uid() is null then
    raise exception 'Authentication is required.' using errcode = '42501';
  end if;
  if p_decisions is null or jsonb_typeof(p_decisions) <> 'array' then
    raise exception 'Batch decisions must be a JSON array.' using errcode = '22023';
  end if;

  v_count := jsonb_array_length(p_decisions);
  if v_count < 1 or v_count > 500 then
    raise exception 'A batch must contain between 1 and 500 learners.' using errcode = '22023';
  end if;

  if not private.has_permission(p_school_id, 'academics.manage') then
    raise exception 'You do not have permission to record student progression.' using errcode = '42501';
  end if;

  for v_item in select value from jsonb_array_elements(p_decisions)
  loop
    if jsonb_typeof(v_item) <> 'object'
       or not (v_item ? 'student_id')
       or not (v_item ? 'source_enrollment_id')
       or not (v_item ? 'decision') then
      raise exception 'Each batch item must include student_id, source_enrollment_id, and decision.'
        using errcode = '22023';
    end if;

    begin
      v_student_id := (v_item ->> 'student_id')::uuid;
      v_enrollment_id := (v_item ->> 'source_enrollment_id')::uuid;
      v_target_section_id := nullif(v_item ->> 'target_section_id', '')::uuid;
    exception when invalid_text_representation then
      raise exception 'Batch item contains an invalid UUID.' using errcode = '22023';
    end;

    v_decision := v_item ->> 'decision';
    v_reason := coalesce(v_item ->> 'reason', '');

    if v_enrollment_id = any(v_seen_enrollments) then
      raise exception 'A source enrollment appears more than once in the batch.' using errcode = '23505';
    end if;
    v_seen_enrollments := array_append(v_seen_enrollments, v_enrollment_id);

    v_result := array_append(
      v_result,
      public.record_student_progression(
        p_school_id,
        v_student_id,
        v_enrollment_id,
        p_target_school_year_id,
        v_decision,
        v_target_section_id,
        v_reason
      )
    );
  end loop;

  return v_result;
end;
$$;

revoke all on function public.record_student_progression_batch(uuid, uuid, jsonb) from public, anon;
grant execute on function public.record_student_progression_batch(uuid, uuid, jsonb) to authenticated;

commit;
