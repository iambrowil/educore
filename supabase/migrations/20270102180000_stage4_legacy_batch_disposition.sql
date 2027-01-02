-- EduCore Stage 4: append-only disposition of legacy batches and corrected enrolment locks.
-- Requires Stage 3A write containment. This migration does not alter legacy batch status,
-- computed results, report snapshots, events, or other historical evidence.
begin;

create table public.legacy_batch_dispositions (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null,
  batch_id uuid not null,
  original_status text not null check (original_status in ('submitted','approved')),
  disposition text not null default 'retired_never_released'
    check (disposition = 'retired_never_released'),
  actor_type text not null check (actor_type = 'platform_super_admin'),
  actor_id uuid not null references public.profiles(id) on delete restrict,
  reason text not null check (char_length(btrim(reason)) between 5 and 500),
  change_reference text not null check (char_length(btrim(change_reference)) between 1 and 200),
  disposed_at timestamptz not null default clock_timestamp(),
  constraint legacy_batch_dispositions_school_batch_key unique (school_id, batch_id),
  constraint legacy_batch_dispositions_id_school_batch_key unique (id, school_id, batch_id),
  constraint legacy_batch_dispositions_batch_fkey
    foreign key (school_id, batch_id)
    references public.grade_submission_batches(school_id, id)
    on delete restrict
);

comment on table public.legacy_batch_dispositions is
  'Append-only record that a submitted/approved legacy grade batch was retired and never released. Does not rewrite the source batch.';
comment on column public.legacy_batch_dispositions.disposition is
  'Fixed label retired_never_released. There is no reversal; corrections are separate append-only records.';

create table public.legacy_batch_disposition_corrections (
  id uuid primary key default gen_random_uuid(),
  disposition_id uuid not null,
  school_id uuid not null,
  batch_id uuid not null,
  actor_type text not null check (actor_type = 'platform_super_admin'),
  actor_id uuid not null references public.profiles(id) on delete restrict,
  reason text not null check (char_length(btrim(reason)) between 5 and 500),
  change_reference text not null check (char_length(btrim(change_reference)) between 1 and 200),
  correction_details jsonb not null default '{}'::jsonb
    check (jsonb_typeof(correction_details) = 'object'),
  created_at timestamptz not null default clock_timestamp(),
  constraint legacy_batch_disposition_corrections_reference_key
    unique (disposition_id, change_reference),
  constraint legacy_batch_disposition_corrections_disposition_fkey
    foreign key (disposition_id, school_id, batch_id)
    references public.legacy_batch_dispositions(id, school_id, batch_id)
    on delete restrict
);

comment on table public.legacy_batch_disposition_corrections is
  'Append-only correction notes. Corrections never reverse or mutate the original retired_never_released disposition.';

alter table public.legacy_batch_dispositions enable row level security;
alter table public.legacy_batch_disposition_corrections enable row level security;

revoke all on table public.legacy_batch_dispositions
  from public, anon, authenticated, service_role;
revoke all on table public.legacy_batch_disposition_corrections
  from public, anon, authenticated, service_role;
grant select on table public.legacy_batch_dispositions to authenticated;
grant select on table public.legacy_batch_disposition_corrections to authenticated;

create policy legacy_batch_dispositions_select_auditors
  on public.legacy_batch_dispositions
  for select to authenticated
  using (
    private.is_super_admin()
    or private.has_permission(school_id, 'audit.read')
  );

create policy legacy_batch_disposition_corrections_select_auditors
  on public.legacy_batch_disposition_corrections
  for select to authenticated
  using (
    private.is_super_admin()
    or private.has_permission(school_id, 'audit.read')
  );

create or replace function private.prevent_legacy_batch_disposition_mutation()
returns trigger
language plpgsql
set search_path = pg_catalog
as $function$
begin
  raise exception 'Legacy batch disposition records are append-only; record a separate correction instead.'
    using errcode = '55000';
end;
$function$;

revoke all on function private.prevent_legacy_batch_disposition_mutation()
  from public, anon, authenticated, service_role;

create trigger trg_legacy_batch_dispositions_append_only
  before update or delete on public.legacy_batch_dispositions
  for each row execute function private.prevent_legacy_batch_disposition_mutation();
alter table public.legacy_batch_dispositions
  enable always trigger trg_legacy_batch_dispositions_append_only;

create trigger trg_legacy_batch_dispositions_no_truncate
  before truncate on public.legacy_batch_dispositions
  for each statement execute function private.prevent_legacy_batch_disposition_mutation();
alter table public.legacy_batch_dispositions
  enable always trigger trg_legacy_batch_dispositions_no_truncate;

create trigger trg_legacy_batch_disposition_corrections_append_only
  before update or delete on public.legacy_batch_disposition_corrections
  for each row execute function private.prevent_legacy_batch_disposition_mutation();
alter table public.legacy_batch_disposition_corrections
  enable always trigger trg_legacy_batch_disposition_corrections_append_only;

create trigger trg_legacy_batch_disposition_corrections_no_truncate
  before truncate on public.legacy_batch_disposition_corrections
  for each statement execute function private.prevent_legacy_batch_disposition_mutation();
alter table public.legacy_batch_disposition_corrections
  enable always trigger trg_legacy_batch_disposition_corrections_no_truncate;

-- Explicit actor lookup: this is the same active, effective, global platform role
-- boundary used by private.is_super_admin(), but the actor ID comes from a server
-- route that has already verified the caller's Supabase JWT.
create or replace function private.is_platform_super_admin(p_actor_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, pg_temp
as $function$
  select p_actor_id is not null and exists (
    select 1
    from public.profiles p
    join public.school_memberships sm on sm.profile_id = p.id
    join public.membership_roles mr
      on mr.school_id = sm.school_id and mr.membership_id = sm.id
    join public.role_definitions rd on rd.id = mr.role_id
    where p.id = p_actor_id
      and p.is_active = true
      and sm.status = 'active'
      and sm.effective_from <= current_date
      and (sm.effective_to is null or sm.effective_to >= current_date)
      and mr.is_active = true
      and mr.effective_from <= current_date
      and (mr.effective_to is null or mr.effective_to >= current_date)
      and rd.is_active = true
      and rd.school_id is null
      and rd.is_platform_role = true
  );
$function$;

revoke all on function private.is_platform_super_admin(uuid)
  from public, anon, authenticated, service_role;

create or replace function public.dispose_legacy_grade_batches(
  p_actor_id uuid,
  p_school_id uuid,
  p_batch_ids uuid[],
  p_reason text,
  p_change_reference text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_reason text := btrim(coalesce(p_reason, ''));
  v_change_reference text := btrim(coalesce(p_change_reference, ''));
  v_count integer;
  v_distinct_count integer;
  v_batch record;
  v_disposition_id uuid;
  v_new_ids uuid[] := array[]::uuid[];
  v_existing_ids uuid[] := array[]::uuid[];
  v_returned_ids uuid[] := array[]::uuid[];
begin
  if not private.is_platform_super_admin(p_actor_id) then
    raise exception 'An active platform super-admin identity is required for batch disposition.'
      using errcode = '42501';
  end if;
  if p_school_id is null or p_batch_ids is null
     or cardinality(p_batch_ids) < 1 or cardinality(p_batch_ids) > 500
     or array_position(p_batch_ids, null) is not null then
    raise exception 'Provide one to 500 distinct batch IDs and a school ID.'
      using errcode = '22023';
  end if;
  select count(distinct requested_id) into v_distinct_count
  from unnest(p_batch_ids) as requested(requested_id);
  if v_distinct_count <> cardinality(p_batch_ids) then
    raise exception 'Duplicate batch IDs are not allowed.'
      using errcode = '22023';
  end if;
  if char_length(v_reason) < 5 or char_length(v_reason) > 500
     or char_length(v_change_reference) < 1 or char_length(v_change_reference) > 200 then
    raise exception 'A reason (5–500 characters) and change reference (1–200 characters) are required.'
      using errcode = '22023';
  end if;

  select count(*) into v_count
  from public.grade_submission_batches b
  where b.school_id = p_school_id and b.id = any(p_batch_ids);
  if v_count <> cardinality(p_batch_ids) then
    raise exception 'Every requested batch must exist in the selected school.'
      using errcode = 'P0002';
  end if;

  -- Canonical lock order: offerings first, then batches, each in stable ID order.
  perform co.id
  from public.class_offerings co
  join public.grade_submission_batches b
    on b.school_id = co.school_id and b.class_offering_id = co.id
  where b.school_id = p_school_id and b.id = any(p_batch_ids)
  order by co.school_id, co.id
  for update of co;

  perform b.id
  from public.grade_submission_batches b
  where b.school_id = p_school_id and b.id = any(p_batch_ids)
  order by b.id
  for update;

  for v_batch in
    select b.id, b.school_id, b.status,
           d.id as disposition_id, d.original_status, d.disposition,
           d.actor_type, d.actor_id, d.reason, d.change_reference
    from public.grade_submission_batches b
    left join public.legacy_batch_dispositions d
      on d.school_id = b.school_id and d.batch_id = b.id
    where b.school_id = p_school_id and b.id = any(p_batch_ids)
    order by b.id
  loop
    if v_batch.status = 'published' then
      raise exception 'Published batches cannot be retired by this operation.'
        using errcode = '55000';
    end if;

    if v_batch.status = 'returned' then
      if v_batch.disposition_id is not null then
        raise exception 'Returned batches must not have a legacy disposition.'
          using errcode = '55000';
      end if;
      v_returned_ids := array_append(v_returned_ids, v_batch.id);
      continue;
    end if;

    if v_batch.status not in ('submitted', 'approved') then
      raise exception 'Only submitted or approved legacy batches can be retired.'
        using errcode = '55000';
    end if;

    if v_batch.disposition_id is not null then
      if v_batch.original_status is distinct from v_batch.status
         or v_batch.disposition is distinct from 'retired_never_released'
         or v_batch.actor_type is distinct from 'platform_super_admin'
         or v_batch.actor_id is distinct from p_actor_id
         or v_batch.reason is distinct from v_reason
         or v_batch.change_reference is distinct from v_change_reference then
        raise exception 'A prior disposition exists with different immutable context; record a separate correction.'
          using errcode = '55000';
      end if;
      v_existing_ids := array_append(v_existing_ids, v_batch.id);
      continue;
    end if;

    insert into public.legacy_batch_dispositions (
      school_id, batch_id, original_status, disposition,
      actor_type, actor_id, reason, change_reference
    ) values (
      v_batch.school_id, v_batch.id, v_batch.status, 'retired_never_released',
      'platform_super_admin', p_actor_id, v_reason, v_change_reference
    )
    returning id into v_disposition_id;

    insert into public.audit_logs (
      school_id, actor_profile_id, action_code, entity_table, entity_id, details_json
    ) values (
      v_batch.school_id, p_actor_id, 'grades.batch_retired_never_released',
      'legacy_batch_dispositions', v_disposition_id,
      jsonb_build_object(
        'batch_id', v_batch.id,
        'original_status', v_batch.status,
        'disposition', 'retired_never_released',
        'reason', v_reason,
        'change_reference', v_change_reference,
        'actor_type', 'platform_super_admin'
      )
    );

    v_new_ids := array_append(v_new_ids, v_batch.id);
  end loop;

  return jsonb_build_object(
    'school_id', p_school_id,
    'operator_id', p_actor_id,
    'disposition', 'retired_never_released',
    'disposition_label', 'Retired, never released',
    'newly_disposed_batch_ids', to_jsonb(v_new_ids),
    'already_disposed_batch_ids', to_jsonb(v_existing_ids),
    'returned_batch_ids_no_action', to_jsonb(v_returned_ids)
  );
end;
$function$;

alter function public.dispose_legacy_grade_batches(uuid, uuid, uuid[], text, text) owner to postgres;
revoke all on function public.dispose_legacy_grade_batches(uuid, uuid, uuid[], text, text)
  from public, anon, authenticated;
grant execute on function public.dispose_legacy_grade_batches(uuid, uuid, uuid[], text, text)
  to service_role;

create or replace function public.record_legacy_batch_disposition_correction(
  p_actor_id uuid,
  p_disposition_id uuid,
  p_reason text,
  p_change_reference text,
  p_correction_details jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_reason text := btrim(coalesce(p_reason, ''));
  v_change_reference text := btrim(coalesce(p_change_reference, ''));
  v_disposition public.legacy_batch_dispositions%rowtype;
  v_existing public.legacy_batch_disposition_corrections%rowtype;
  v_correction_id uuid;
begin
  if not private.is_platform_super_admin(p_actor_id) then
    raise exception 'An active platform super-admin identity is required for disposition corrections.'
      using errcode = '42501';
  end if;
  if p_disposition_id is null
     or char_length(v_reason) < 5 or char_length(v_reason) > 500
     or char_length(v_change_reference) < 1 or char_length(v_change_reference) > 200
     or jsonb_typeof(coalesce(p_correction_details, '{}'::jsonb)) <> 'object' then
    raise exception 'A disposition ID, reason, change reference, and object-shaped correction details are required.'
      using errcode = '22023';
  end if;

  select * into v_disposition
  from public.legacy_batch_dispositions d
  where d.id = p_disposition_id
  for update;
  if not found then
    raise exception 'Legacy disposition was not found.'
      using errcode = 'P0002';
  end if;

  select * into v_existing
  from public.legacy_batch_disposition_corrections c
  where c.disposition_id = p_disposition_id
    and c.change_reference = v_change_reference
  for update;

  if found then
    if v_existing.actor_id is distinct from p_actor_id
       or v_existing.reason is distinct from v_reason
       or v_existing.correction_details is distinct from coalesce(p_correction_details, '{}'::jsonb) then
      raise exception 'A correction already exists with different immutable context.'
        using errcode = '55000';
    end if;
    return v_existing.id;
  end if;

  insert into public.legacy_batch_disposition_corrections (
    disposition_id, school_id, batch_id, actor_type, actor_id,
    reason, change_reference, correction_details
  ) values (
    v_disposition.id, v_disposition.school_id, v_disposition.batch_id,
    'platform_super_admin', p_actor_id, v_reason, v_change_reference,
    coalesce(p_correction_details, '{}'::jsonb)
  )
  returning id into v_correction_id;

  insert into public.audit_logs (
    school_id, actor_profile_id, action_code, entity_table, entity_id, details_json
  ) values (
    v_disposition.school_id, p_actor_id, 'grades.batch_disposition_corrected',
    'legacy_batch_disposition_corrections', v_correction_id,
    jsonb_build_object(
      'disposition_id', v_disposition.id,
      'batch_id', v_disposition.batch_id,
      'reason', v_reason,
      'change_reference', v_change_reference,
      'correction_details', coalesce(p_correction_details, '{}'::jsonb),
      'disposition_unchanged', true
    )
  );

  return v_correction_id;
end;
$function$;

alter function public.record_legacy_batch_disposition_correction(uuid, uuid, text, text, jsonb)
  owner to postgres;
revoke all on function public.record_legacy_batch_disposition_correction(uuid, uuid, text, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.record_legacy_batch_disposition_correction(uuid, uuid, text, text, jsonb)
  to service_role;

-- Expose only the status label to ordinary batch viewers. Raw reason, actor, and
-- change-reference details remain behind the audit.read/platform-operator policy.
create or replace function public.get_grade_batch_disposition_label(
  p_school_id uuid,
  p_batch_id uuid
)
returns text
language plpgsql
stable
security definer
set search_path = pg_catalog, pg_temp
as $function$
begin
  if auth.uid() is null then
    return null;
  end if;

  return (
    select 'Retired, never released'::text
    from public.grade_submission_batches b
    join public.legacy_batch_dispositions d
      on d.school_id = b.school_id and d.batch_id = b.id
    where b.school_id = p_school_id
      and b.id = p_batch_id
      and (
        private.has_permission(p_school_id, 'results.read_school')
        or private.has_permission(p_school_id, 'results.finalize')
        or private.is_assigned_teacher(p_school_id, b.class_offering_id)
      )
    limit 1
  );
end;
$function$;

alter function public.get_grade_batch_disposition_label(uuid, uuid) owner to postgres;
revoke all on function public.get_grade_batch_disposition_label(uuid, uuid)
  from public, anon, service_role;
grant execute on function public.get_grade_batch_disposition_label(uuid, uuid)
  to authenticated;

create or replace view public.grade_submission_batch_history
with (security_invoker = true)
as
select b.*,
       public.get_grade_batch_disposition_label(b.school_id, b.id) as disposition_label
from public.grade_submission_batches b;

grant select on public.grade_submission_batch_history to authenticated;

-- Replace the RLS-sensitive submitted-only check with an owner-controlled lookup that
-- includes approved batches and releases a lock only after every active submitted/approved
-- batch for that offering has an append-only disposition.
create or replace function private.prevent_submitted_enrollment_change()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_old_school_id uuid;
  v_new_school_id uuid;
  v_old_offering_id uuid;
  v_new_offering_id uuid;
begin
  if tg_op <> 'INSERT' then
    v_old_school_id := old.school_id;
    v_old_offering_id := old.class_offering_id;
  end if;
  if tg_op <> 'DELETE' then
    v_new_school_id := new.school_id;
    v_new_offering_id := new.class_offering_id;
  end if;

  -- Lock old and new offerings in a stable order before checking batch dispositions.
  perform co.id
  from public.class_offerings co
  where (co.school_id = v_old_school_id and co.id = v_old_offering_id)
     or (co.school_id = v_new_school_id and co.id = v_new_offering_id)
  order by co.school_id, co.id
  for update;

  if exists (
    select 1
    from public.grade_submission_batches b
    where b.status in ('submitted', 'approved')
      and (
        (b.school_id = v_old_school_id and b.class_offering_id = v_old_offering_id)
        or
        (b.school_id = v_new_school_id and b.class_offering_id = v_new_offering_id)
      )
      and not exists (
        select 1
        from public.legacy_batch_dispositions d
        where d.school_id = b.school_id and d.batch_id = b.id
      )
  ) then
    raise exception 'The learner roster is locked while an undisposed submitted or approved batch exists for this class.'
      using errcode = '55000';
  end if;

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$function$;

revoke all on function private.prevent_submitted_enrollment_change()
  from public, anon, authenticated, service_role;
alter table public.student_subject_enrollments
  enable always trigger trg_lock_submitted_subject_enrollments;

commit;
