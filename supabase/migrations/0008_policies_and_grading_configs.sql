-- EduCore Migration 0008: Policy Registry, Template Mappings & Immutable Grading Configurations
-- Phase 4 & 5 — Hybrid global/school policy registry, deterministic template mappings,
-- versioned grading configurations with hard immutability on publish, optional dual approval,
-- and section/offering configuration assignments.
--
-- Pre-flight check: Confirm Migrations 0001–0007 are applied before running this file.

begin;

-- ---------------------------------------------------------------------------
-- 1. Hybrid Global / School Policy Registry
-- ---------------------------------------------------------------------------
create table if not exists public.grading_policies (
  id                  uuid primary key default gen_random_uuid(),
  school_id           uuid references public.schools(id) on delete restrict, -- NULL = global baseline
  policy_code         text not null check (char_length(btrim(policy_code)) between 2 and 60),
  title               text not null check (char_length(btrim(title)) between 3 and 180),
  authority_tier      text not null check (
    authority_tier in (
      'deped_issuance',
      'regional_memo',
      'division_memo',
      'school_policy',
      'teacher_interpretation'
    )
  ),
  reference_number    text not null default '',
  issuing_body        text not null default '',
  effective_date      date,
  source_url          text not null default '',
  storage_path        text,
  status              text not null default 'draft' check (
    status in ('draft', 'active', 'superseded', 'archived')
  ),
  superseded_by_id    uuid references public.grading_policies(id) on delete set null,
  notes               text not null default '',
  created_by          uuid references public.profiles(id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

create unique index if not exists idx_grading_policies_global_code
  on public.grading_policies (policy_code)
  where school_id is null;

create unique index if not exists idx_grading_policies_school_code
  on public.grading_policies (school_id, policy_code)
  where school_id is not null;

create index if not exists idx_grading_policies_scope_status
  on public.grading_policies (school_id, status, authority_tier);

drop trigger if exists trg_grading_policies_updated_at on public.grading_policies;
create trigger trg_grading_policies_updated_at
  before update on public.grading_policies
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------
-- 2. Phase 4 Template Interpretation Mappings (linked to immutable template versions)
-- ---------------------------------------------------------------------------
create table if not exists public.template_interpretation_mappings (
  id                  uuid primary key default gen_random_uuid(),
  school_id           uuid not null references public.schools(id) on delete restrict,
  template_version_id uuid not null,
  sheet_name          text not null check (char_length(btrim(sheet_name)) between 1 and 120),
  row_number          integer not null check (row_number >= 1),
  column_letter       text not null check (column_letter ~ '^[A-Z]{1,4}$'),
  detected_header     text not null default '',
  mapped_field        text not null check (
    mapped_field in (
      'learner_id',
      'learner_name',
      'written_work',
      'performance_task',
      'period_exam',
      'rubric_criterion',
      'competency_code',
      'descriptive_note',
      'computed_total',
      'ignored',
      'unknown'
    )
  ),
  confidence_score    numeric(4,3) not null default 0 check (confidence_score >= 0 and confidence_score <= 1),
  is_manual_override  boolean not null default false,
  component_label     text,
  max_score           numeric(10,2) check (max_score is null or max_score > 0),
  weight_percent      numeric(6,3) check (weight_percent is null or (weight_percent >= 0 and weight_percent <= 100)),
  warning_note        text,
  reviewed_by         uuid references public.profiles(id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  foreign key (school_id, template_version_id)
    references public.excel_template_versions(school_id, id) on delete cascade
);

create index if not exists idx_template_mappings_version
  on public.template_interpretation_mappings (school_id, template_version_id, sheet_name);

drop trigger if exists trg_template_mappings_updated_at on public.template_interpretation_mappings;
create trigger trg_template_mappings_updated_at
  before update on public.template_interpretation_mappings
  for each row execute function private.set_updated_at();

drop trigger if exists trg_template_mappings_lock_school on public.template_interpretation_mappings;
create trigger trg_template_mappings_lock_school
  before update on public.template_interpretation_mappings
  for each row execute function private.prevent_school_id_change();

-- ---------------------------------------------------------------------------
-- 3. Grading Configuration Series & Immutable Versions
-- ---------------------------------------------------------------------------
create table if not exists public.grading_configurations (
  id                  uuid primary key default gen_random_uuid(),
  school_id           uuid not null references public.schools(id) on delete restrict,
  config_code         text not null check (char_length(btrim(config_code)) between 2 and 60),
  title               text not null check (char_length(btrim(title)) between 3 and 140),
  assessment_approach text not null check (
    assessment_approach in ('numerical', 'descriptive', 'rubric', 'competency', 'hybrid')
  ),
  policy_id           uuid references public.grading_policies(id) on delete set null,
  source_template_version_id uuid,
  status              text not null default 'active' check (status in ('active', 'archived')),
  created_by          uuid references public.profiles(id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (school_id, id),
  unique (school_id, config_code),
  foreign key (school_id, source_template_version_id)
    references public.excel_template_versions(school_id, id) on delete set null
);

-- Guard policy scope (NULL global OR same school_id) to close MATCH SIMPLE gap.
create or replace function private.enforce_grading_config_policy_scope()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_policy_school uuid;
begin
  if new.policy_id is not null then
    select school_id into v_policy_school
    from public.grading_policies
    where id = new.policy_id;

    if not found then
      raise exception 'Referenced grading policy does not exist.' using errcode = '23503';
    end if;

    if v_policy_school is not null and v_policy_school <> new.school_id then
      raise exception 'Cannot link a grading configuration to another school''s private policy.'
        using errcode = '23503';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_grading_configurations_policy_scope on public.grading_configurations;
create trigger trg_grading_configurations_policy_scope
  before insert or update on public.grading_configurations
  for each row execute function private.enforce_grading_config_policy_scope();

drop trigger if exists trg_grading_configurations_updated_at on public.grading_configurations;
create trigger trg_grading_configurations_updated_at
  before update on public.grading_configurations
  for each row execute function private.set_updated_at();

drop trigger if exists trg_grading_configurations_lock_school on public.grading_configurations;
create trigger trg_grading_configurations_lock_school
  before update on public.grading_configurations
  for each row execute function private.prevent_school_id_change();

create table if not exists public.grading_configuration_versions (
  id                  uuid primary key default gen_random_uuid(),
  school_id           uuid not null references public.schools(id) on delete restrict,
  configuration_id    uuid not null,
  version_number      integer not null check (version_number >= 1),
  status              text not null default 'draft' check (
    status in ('draft', 'in_review', 'approved', 'published', 'rejected', 'superseded')
  ),
  is_synthetic_preset boolean not null default false,
  definition_json     jsonb not null,
  review_notes        text not null default '',
  submitted_by        uuid references public.profiles(id) on delete set null,
  submitted_at        timestamptz,
  published_by        uuid references public.profiles(id) on delete set null,
  published_at        timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (school_id, id),
  unique (school_id, configuration_id, version_number),
  foreign key (school_id, configuration_id)
    references public.grading_configurations(school_id, id) on delete restrict
);

create index if not exists idx_grading_config_versions_lookup
  on public.grading_configuration_versions (school_id, configuration_id, status, version_number desc);

create table if not exists public.grading_config_approvals (
  id                  uuid primary key default gen_random_uuid(),
  school_id           uuid not null references public.schools(id) on delete restrict,
  config_version_id   uuid not null,
  approver_profile_id uuid not null references public.profiles(id) on delete restrict,
  decision            text not null check (decision in ('approved', 'rejected')),
  remarks             text not null default '',
  decided_at          timestamptz not null default now(),
  unique (school_id, config_version_id, approver_profile_id),
  foreign key (school_id, config_version_id)
    references public.grading_configuration_versions(school_id, id) on delete cascade
);

-- HARD IMMUTABILITY + OPTIONAL DUAL APPROVAL ENFORCEMENT ON PUBLISHED VERSIONS
create or replace function private.protect_grading_config_version()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_require_dual boolean;
  v_approvals integer;
begin
  -- Once published or superseded, definition and provenance cannot change.
  -- Only transition allowed is published -> superseded.
  if old.status = 'published' then
    if new.status = 'superseded'
       and new.definition_json is not distinct from old.definition_json
       and new.configuration_id = old.configuration_id
       and new.version_number = old.version_number
       and new.published_by is not distinct from old.published_by
       and new.published_at is not distinct from old.published_at then
      return new;
    end if;
    raise exception 'Published grading configuration version is immutable. Create a new version instead.'
      using errcode = '22000';
  end if;

  if old.status = 'superseded' then
    raise exception 'Superseded grading configuration versions are permanently locked.'
      using errcode = '22000';
  end if;

  -- Check approval threshold before allowing transition into 'published'.
  if new.status = 'published' and old.status <> 'published' then
    select require_dual_approval into v_require_dual
    from public.schools
    where id = new.school_id;

    select count(distinct approver_profile_id) into v_approvals
    from public.grading_config_approvals
    where school_id = new.school_id
      and config_version_id = new.id
      and decision = 'approved';

    if coalesce(v_require_dual, false) and v_approvals < 2 then
      raise exception 'School requires dual approval: at least 2 distinct approvers must approve before publishing.'
        using errcode = '22000';
    end if;

    if not coalesce(v_require_dual, false) and v_approvals < 1 then
      raise exception 'At least 1 authorized approval is required before publishing.'
        using errcode = '22000';
    end if;

    new.published_at := coalesce(new.published_at, now());
  end if;

  return new;
end;
$$;

drop trigger if exists trg_grading_config_versions_protect on public.grading_configuration_versions;
create trigger trg_grading_config_versions_protect
  before update on public.grading_configuration_versions
  for each row execute function private.protect_grading_config_version();

drop trigger if exists trg_grading_config_versions_updated_at on public.grading_configuration_versions;
create trigger trg_grading_config_versions_updated_at
  before update on public.grading_configuration_versions
  for each row execute function private.set_updated_at();

drop trigger if exists trg_grading_config_versions_lock_school on public.grading_configuration_versions;
create trigger trg_grading_config_versions_lock_school
  before update on public.grading_configuration_versions
  for each row execute function private.prevent_school_id_change();

-- ---------------------------------------------------------------------------
-- 4. Configuration Assignments (Pin Published Version to Class Offerings)
-- ---------------------------------------------------------------------------
create table if not exists public.configuration_assignments (
  id                  uuid primary key default gen_random_uuid(),
  school_id           uuid not null references public.schools(id) on delete restrict,
  config_version_id   uuid not null,
  class_offering_id   uuid not null,
  assigned_by         uuid references public.profiles(id) on delete set null,
  assigned_at         timestamptz not null default now(),
  status              text not null default 'active' check (status in ('active', 'replaced')),
  unique (school_id, id),
  foreign key (school_id, config_version_id)
    references public.grading_configuration_versions(school_id, id) on delete restrict,
  foreign key (school_id, class_offering_id)
    references public.class_offerings(school_id, id) on delete restrict
);

create unique index if not exists idx_config_assignments_active_offering
  on public.configuration_assignments (school_id, class_offering_id)
  where status = 'active';

-- Only published configuration versions can be assigned to a live class offering.
create or replace function private.enforce_published_config_assignment()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_status text;
begin
  select status into v_status
  from public.grading_configuration_versions
  where school_id = new.school_id
    and id = new.config_version_id;

  if v_status is distinct from 'published' then
    raise exception 'Only published grading configuration versions can be assigned to a class offering.'
      using errcode = '22000';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_config_assignments_require_published on public.configuration_assignments;
create trigger trg_config_assignments_require_published
  before insert or update on public.configuration_assignments
  for each row execute function private.enforce_published_config_assignment();

-- ---------------------------------------------------------------------------
-- 5. Enable Row Level Security (Deny-by-default)
-- ---------------------------------------------------------------------------
alter table public.grading_policies enable row level security;
alter table public.template_interpretation_mappings enable row level security;
alter table public.grading_configurations enable row level security;
alter table public.grading_configuration_versions enable row level security;
alter table public.grading_config_approvals enable row level security;
alter table public.configuration_assignments enable row level security;

create policy grading_policies_select_global_or_school
  on public.grading_policies for select
  to authenticated
  using (school_id is null or private.has_school_membership(school_id));

create policy grading_policies_insert_scoped
  on public.grading_policies for insert
  to authenticated
  with check (
    private.is_super_admin()
    or (school_id is not null and private.has_permission(school_id, 'policies.manage'))
  );

create policy grading_policies_update_scoped
  on public.grading_policies for update
  to authenticated
  using (
    private.is_super_admin()
    or (school_id is not null and private.has_permission(school_id, 'policies.manage'))
  )
  with check (
    private.is_super_admin()
    or (school_id is not null and private.has_permission(school_id, 'policies.manage'))
  );

create policy template_mappings_select_authorized
  on public.template_interpretation_mappings for select
  to authenticated
  using (
    private.has_permission(school_id, 'templates.manage')
    or private.has_permission(school_id, 'grading.approve')
    or private.has_permission(school_id, 'policies.read')
  );

create policy template_mappings_write_manage
  on public.template_interpretation_mappings for all
  to authenticated
  using (private.has_permission(school_id, 'templates.manage'))
  with check (private.has_permission(school_id, 'templates.manage'));

create policy grading_configs_select_member
  on public.grading_configurations for select
  to authenticated
  using (
    private.has_permission(school_id, 'grading.draft')
    or private.has_permission(school_id, 'grading.approve')
    or private.has_permission(school_id, 'policies.read')
    or private.has_permission(school_id, 'grading.read_assigned')
  );

create policy grading_configs_write_draft
  on public.grading_configurations for insert
  to authenticated
  with check (private.has_permission(school_id, 'grading.draft'));

create policy grading_configs_update_draft
  on public.grading_configurations for update
  to authenticated
  using (
    private.has_permission(school_id, 'grading.draft')
    or private.has_permission(school_id, 'grading.approve')
  )
  with check (
    private.has_permission(school_id, 'grading.draft')
    or private.has_permission(school_id, 'grading.approve')
  );

create policy grading_config_versions_select_member
  on public.grading_configuration_versions for select
  to authenticated
  using (
    private.has_permission(school_id, 'grading.draft')
    or private.has_permission(school_id, 'grading.approve')
    or private.has_permission(school_id, 'policies.read')
    or (status = 'published' and private.has_permission(school_id, 'grading.read_assigned'))
  );

create policy grading_config_versions_insert_draft
  on public.grading_configuration_versions for insert
  to authenticated
  with check (
    private.has_permission(school_id, 'grading.draft')
    and status = 'draft'
  );

create policy grading_config_versions_update_authorized
  on public.grading_configuration_versions for update
  to authenticated
  using (
    private.has_permission(school_id, 'grading.draft')
    or private.has_permission(school_id, 'grading.approve')
  )
  with check (
    private.has_permission(school_id, 'grading.draft')
    or private.has_permission(school_id, 'grading.approve')
  );

create policy grading_config_approvals_select_authorized
  on public.grading_config_approvals for select
  to authenticated
  using (
    private.has_permission(school_id, 'grading.draft')
    or private.has_permission(school_id, 'grading.approve')
    or private.has_permission(school_id, 'audit.read')
  );

create policy grading_config_approvals_insert_approver
  on public.grading_config_approvals for insert
  to authenticated
  with check (
    approver_profile_id = auth.uid()
    and private.has_permission(school_id, 'grading.approve')
  );

create policy config_assignments_select_scoped
  on public.configuration_assignments for select
  to authenticated
  using (
    private.has_permission(school_id, 'grading.approve')
    or private.has_permission(school_id, 'academics.manage')
    or private.is_assigned_teacher(school_id, class_offering_id)
  );

create policy config_assignments_write_admin
  on public.configuration_assignments for insert
  to authenticated
  with check (
    private.has_permission(school_id, 'grading.approve')
    or private.has_permission(school_id, 'academics.manage')
  );

commit;
