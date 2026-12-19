-- EduCore Migration 0010: Computed Results, Audited Revisions, Report Snapshots & Audit Logs
-- Phase 7 & 8 — Finalization locks, reproducible calculation snapshots pinned to
-- grading_configuration_versions, append-only revision history, and immutable audit logs.
--
-- Pre-flight check: Confirm Migrations 0001–0009 are applied before running this file.

begin;

create table if not exists public.computed_results (
  id                  uuid primary key default gen_random_uuid(),
  school_id           uuid not null references public.schools(id) on delete restrict,
  class_offering_id   uuid not null,
  student_id          uuid not null,
  config_version_id   uuid not null,
  engine_version      text not null check (char_length(btrim(engine_version)) between 1 and 40),
  result_status       text not null default 'draft' check (
    result_status in ('draft', 'finalized', 'revised')
  ),
  raw_weighted_score  numeric(10,4),
  final_numeric_grade numeric(10,4),
  final_descriptor    text,
  competency_summary  jsonb not null default '{}'::jsonb,
  input_snapshot_json jsonb not null,
  snapshot_checksum   text not null check (snapshot_checksum ~ '^[0-9a-f]{64}$'),
  finalized_by        uuid references public.profiles(id) on delete set null,
  finalized_at        timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (school_id, id),
  unique (school_id, class_offering_id, student_id),
  foreign key (school_id, class_offering_id)
    references public.class_offerings(school_id, id) on delete restrict,
  foreign key (school_id, student_id)
    references public.student_profiles(school_id, id) on delete restrict,
  foreign key (school_id, config_version_id)
    references public.grading_configuration_versions(school_id, id) on delete restrict
);

create index if not exists idx_computed_results_student
  on public.computed_results (school_id, student_id, result_status);

-- Finalized results cannot be silently edited; authorized corrections require result_revisions.
create or replace function private.protect_finalized_result()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if old.result_status in ('finalized', 'revised') then
    if not private.has_permission(new.school_id, 'results.revise') then
      raise exception 'Finalized results are locked. Submit an authorized revision request instead.'
        using errcode = '42501';
    end if;
    if new.config_version_id <> old.config_version_id then
      raise exception 'Historical result cannot be reassigned to a different grading configuration version.'
        using errcode = '22000';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_computed_results_protect on public.computed_results;
create trigger trg_computed_results_protect
  before update on public.computed_results
  for each row execute function private.protect_finalized_result();

drop trigger if exists trg_computed_results_updated_at on public.computed_results;
create trigger trg_computed_results_updated_at
  before update on public.computed_results
  for each row execute function private.set_updated_at();

drop trigger if exists trg_computed_results_lock_school on public.computed_results;
create trigger trg_computed_results_lock_school
  before update on public.computed_results
  for each row execute function private.prevent_school_id_change();

-- ---------------------------------------------------------------------------
-- Append-Only Result Revisions (Audited Corrections)
-- ---------------------------------------------------------------------------
create table if not exists public.result_revisions (
  id                  uuid primary key default gen_random_uuid(),
  school_id           uuid not null references public.schools(id) on delete restrict,
  computed_result_id  uuid not null,
  previous_snapshot   jsonb not null,
  new_snapshot        jsonb not null,
  reason              text not null check (char_length(btrim(reason)) between 5 and 500),
  requested_by        uuid references public.profiles(id) on delete set null,
  approved_by         uuid references public.profiles(id) on delete set null,
  created_at          timestamptz not null default now(),
  foreign key (school_id, computed_result_id)
    references public.computed_results(school_id, id) on delete restrict
);

drop trigger if exists trg_result_revisions_immutable on public.result_revisions;
create trigger trg_result_revisions_immutable
  before update or delete on public.result_revisions
  for each row execute function private.prevent_mutation();

-- ---------------------------------------------------------------------------
-- Locked Report Snapshots (Official vs Draft Preview)
-- ---------------------------------------------------------------------------
create table if not exists public.report_snapshots (
  id                  uuid primary key default gen_random_uuid(),
  school_id           uuid not null references public.schools(id) on delete restrict,
  report_type         text not null check (
    report_type in ('class_record', 'student_progress', 'competency_summary', 'academic_history')
  ),
  is_official         boolean not null default false,
  school_year_id      uuid references public.school_years(id) on delete restrict,
  academic_period_id  uuid references public.academic_periods(id) on delete restrict,
  student_id          uuid references public.student_profiles(id) on delete restrict,
  class_offering_id   uuid references public.class_offerings(id) on delete restrict,
  payload_json        jsonb not null,
  payload_checksum    text not null check (payload_checksum ~ '^[0-9a-f]{64}$'),
  generated_by        uuid references public.profiles(id) on delete set null,
  created_at          timestamptz not null default now()
);

drop trigger if exists trg_report_snapshots_immutable on public.report_snapshots;
create trigger trg_report_snapshots_immutable
  before update or delete on public.report_snapshots
  for each row execute function private.prevent_mutation();

-- ---------------------------------------------------------------------------
-- Immutable Append-Only Audit Logs
-- ---------------------------------------------------------------------------
create table if not exists public.audit_logs (
  id                  uuid primary key default gen_random_uuid(),
  school_id           uuid references public.schools(id) on delete restrict,
  actor_profile_id    uuid references public.profiles(id) on delete set null,
  action_code         text not null check (char_length(btrim(action_code)) between 2 and 80),
  entity_table        text not null check (char_length(btrim(entity_table)) between 2 and 80),
  entity_id           uuid,
  details_json        jsonb not null default '{}'::jsonb,
  created_at          timestamptz not null default now()
);

create index if not exists idx_audit_logs_school_time
  on public.audit_logs (school_id, created_at desc);

drop trigger if exists trg_audit_logs_immutable on public.audit_logs;
create trigger trg_audit_logs_immutable
  before update or delete on public.audit_logs
  for each row execute function private.prevent_mutation();

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.computed_results enable row level security;
alter table public.result_revisions enable row level security;
alter table public.report_snapshots enable row level security;
alter table public.audit_logs enable row level security;

create policy computed_results_select_scoped
  on public.computed_results for select
  to authenticated
  using (
    private.has_permission(school_id, 'results.read_school')
    or private.is_assigned_teacher(school_id, class_offering_id)
    or (
      private.has_permission(school_id, 'results.read_advisory')
      and exists (
        select 1
        from public.class_offerings co
        where co.school_id = computed_results.school_id
          and co.id = computed_results.class_offering_id
          and private.is_section_adviser(co.school_id, co.section_id)
      )
    )
    or (
      result_status in ('finalized', 'revised')
      and (
        private.is_student_self(school_id, student_id)
        or private.is_authorized_guardian(school_id, student_id)
      )
    )
  );

create policy computed_results_insert_assigned
  on public.computed_results for insert
  to authenticated
  with check (
    private.has_permission(school_id, 'assessments.manage_assigned')
    and private.is_assigned_teacher(school_id, class_offering_id)
  );

create policy computed_results_update_authorized
  on public.computed_results for update
  to authenticated
  using (
    (private.has_permission(school_id, 'assessments.manage_assigned') and private.is_assigned_teacher(school_id, class_offering_id))
    or private.has_permission(school_id, 'results.finalize')
    or private.has_permission(school_id, 'results.revise')
  )
  with check (
    (private.has_permission(school_id, 'assessments.manage_assigned') and private.is_assigned_teacher(school_id, class_offering_id))
    or private.has_permission(school_id, 'results.finalize')
    or private.has_permission(school_id, 'results.revise')
  );

create policy result_revisions_select_authorized
  on public.result_revisions for select
  to authenticated
  using (
    private.has_permission(school_id, 'results.read_school')
    or private.has_permission(school_id, 'audit.read')
    or private.has_permission(school_id, 'results.revise')
  );

create policy result_revisions_insert_authorized
  on public.result_revisions for insert
  to authenticated
  with check (
    requested_by = auth.uid()
    and (
      private.has_permission(school_id, 'results.revise')
      or private.has_permission(school_id, 'results.finalize')
    )
  );

create policy report_snapshots_select_scoped
  on public.report_snapshots for select
  to authenticated
  using (
    private.has_permission(school_id, 'results.read_school')
    or (class_offering_id is not null and private.is_assigned_teacher(school_id, class_offering_id))
    or (
      is_official = true
      and student_id is not null
      and (
        private.is_student_self(school_id, student_id)
        or private.is_authorized_guardian(school_id, student_id)
      )
    )
  );

create policy report_snapshots_insert_authorized
  on public.report_snapshots for insert
  to authenticated
  with check (
    private.has_permission(school_id, 'results.finalize')
    or private.has_permission(school_id, 'results.read_school')
  );

create policy audit_logs_select_authorized
  on public.audit_logs for select
  to authenticated
  using (
    private.is_super_admin()
    or (school_id is not null and private.has_permission(school_id, 'audit.read'))
  );

create policy audit_logs_insert_member
  on public.audit_logs for insert
  to authenticated
  with check (
    actor_profile_id = auth.uid()
    and (school_id is null or private.has_school_membership(school_id))
  );

commit;
