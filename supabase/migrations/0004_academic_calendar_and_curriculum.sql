-- EduCore Migration 0004: Academic Calendar & Curriculum Structure
-- Phase 1C — School years, configurable academic periods (never hardcoded to 4 quarters),
-- grade levels, hybrid global/school-scoped curricula & curriculum versions, learning areas,
-- and sections.
--
-- Depends on:
--   - 0001_extensions_and_private_security.sql (private schema + trigger helpers)
--   - 0002_identity_schools_and_rbac.sql (public.schools)
--
-- Safety notes:
--   - Wrapped in a transaction so partial schema changes cannot commit.
--   - Uses idempotent DDL where PostgreSQL permits.
--   - Does NOT modify Migrations 0001–0003.

begin;

-- ---------------------------------------------------------------------------
-- 1. School Years (each year owns its own academic-period calendar)
-- ---------------------------------------------------------------------------
create table if not exists public.school_years (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete restrict,
  code text not null,
  label text not null check (char_length(trim(label)) > 0),
  start_date date not null,
  end_date date not null,
  status text not null default 'planned'
    check (status in ('planned', 'active', 'locked', 'archived')),
  locked_at timestamptz null,
  archived_at timestamptz null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint school_years_school_id_id_unique unique (school_id, id),
  constraint school_years_code_unique unique (school_id, code),
  constraint school_years_dates_valid check (end_date > start_date),
  constraint school_years_status_consistency check (
    (status = 'archived' and archived_at is not null)
    or (status <> 'archived' and archived_at is null)
  )
);

-- At most one active school year per school at a time.
create unique index if not exists idx_school_years_one_active
  on public.school_years (school_id)
  where status = 'active';

create index if not exists idx_school_years_lookup
  on public.school_years (school_id, status, start_date desc);

drop trigger if exists trg_school_years_updated_at on public.school_years;
create trigger trg_school_years_updated_at
  before update on public.school_years
  for each row execute function private.set_updated_at();

drop trigger if exists trg_school_years_lock_school on public.school_years;
create trigger trg_school_years_lock_school
  before update on public.school_years
  for each row execute function private.prevent_school_id_change();

-- ---------------------------------------------------------------------------
-- 2. Academic Periods (configurable: 3-term, 4-quarter, 2-semester, custom)
-- ---------------------------------------------------------------------------
create table if not exists public.academic_periods (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete restrict,
  school_year_id uuid not null,
  code text not null,
  label text not null check (char_length(trim(label)) > 0),
  period_type text not null default 'custom'
    check (period_type in ('quarter', 'term', 'trimester', 'semester', 'summer', 'custom')),
  sequence_no smallint not null check (sequence_no > 0),
  start_date date not null,
  end_date date not null,
  is_locked boolean not null default false,
  locked_at timestamptz null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint academic_periods_school_id_id_unique unique (school_id, id),
  constraint academic_periods_code_unique unique (school_id, school_year_id, code),
  constraint academic_periods_seq_unique unique (school_id, school_year_id, sequence_no),
  constraint academic_periods_dates_valid check (end_date >= start_date),
  constraint academic_periods_school_year_fk
    foreign key (school_id, school_year_id)
    references public.school_years(school_id, id)
    on delete restrict,
  constraint academic_periods_lock_consistency check (
    (is_locked = true and locked_at is not null)
    or (is_locked = false and locked_at is null)
  )
);

create index if not exists idx_academic_periods_lookup
  on public.academic_periods (school_id, school_year_id, sequence_no);

-- Ensure period dates stay within the parent school year's boundaries.
create or replace function private.validate_academic_period_bounds()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_sy_start date;
  v_sy_end date;
begin
  select start_date, end_date
    into v_sy_start, v_sy_end
  from public.school_years
  where school_id = new.school_id
    and id = new.school_year_id;

  if not found then
    raise exception 'Parent school_year does not exist in this school.'
      using errcode = '23503';
  end if;

  if new.start_date < v_sy_start or new.end_date > v_sy_end then
    raise exception 'Academic period dates (% to %) must fall within school year bounds (% to %).',
      new.start_date, new.end_date, v_sy_start, v_sy_end
      using errcode = '23514';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_academic_periods_bounds on public.academic_periods;
create trigger trg_academic_periods_bounds
  before insert or update on public.academic_periods
  for each row execute function private.validate_academic_period_bounds();

drop trigger if exists trg_academic_periods_updated_at on public.academic_periods;
create trigger trg_academic_periods_updated_at
  before update on public.academic_periods
  for each row execute function private.set_updated_at();

drop trigger if exists trg_academic_periods_lock_school on public.academic_periods;
create trigger trg_academic_periods_lock_school
  before update on public.academic_periods
  for each row execute function private.prevent_school_id_change();

-- ---------------------------------------------------------------------------
-- 3. Grade Levels (Elementary K–6, JHS 7–10, SHS 11–12)
-- ---------------------------------------------------------------------------
create table if not exists public.grade_levels (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete restrict,
  code text not null,
  label text not null check (char_length(trim(label)) > 0),
  stage text not null
    check (stage in ('kindergarten', 'elementary', 'junior_high', 'senior_high', 'custom')),
  sort_order smallint not null check (sort_order >= 0),
  is_active boolean not null default true,
  archived_at timestamptz null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint grade_levels_school_id_id_unique unique (school_id, id),
  constraint grade_levels_code_unique unique (school_id, code)
);

create index if not exists idx_grade_levels_lookup
  on public.grade_levels (school_id, stage, sort_order);

drop trigger if exists trg_grade_levels_updated_at on public.grade_levels;
create trigger trg_grade_levels_updated_at
  before update on public.grade_levels
  for each row execute function private.set_updated_at();

drop trigger if exists trg_grade_levels_lock_school on public.grade_levels;
create trigger trg_grade_levels_lock_school
  before update on public.grade_levels
  for each row execute function private.prevent_school_id_change();

-- ---------------------------------------------------------------------------
-- 4. Curricula (hybrid scope: school_id IS NULL = global baseline)
-- ---------------------------------------------------------------------------
create table if not exists public.curricula (
  id uuid primary key default gen_random_uuid(),
  school_id uuid null references public.schools(id) on delete restrict,
  code text not null check (char_length(trim(code)) > 0),
  title text not null check (char_length(trim(title)) > 0),
  description text not null default '',
  issuing_authority text not null default '',
  is_active boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create unique index if not exists idx_curricula_global_code
  on public.curricula (code)
  where school_id is null;

create unique index if not exists idx_curricula_school_code
  on public.curricula (school_id, code)
  where school_id is not null;

drop trigger if exists trg_curricula_updated_at on public.curricula;
create trigger trg_curricula_updated_at
  before update on public.curricula
  for each row execute function private.set_updated_at();

drop trigger if exists trg_curricula_lock_school on public.curricula;
create trigger trg_curricula_lock_school
  before update on public.curricula
  for each row execute function private.prevent_school_id_change();

-- ---------------------------------------------------------------------------
-- 5. Curriculum Versions (hybrid scope: global baseline OR school-specific)
-- ---------------------------------------------------------------------------
create table if not exists public.curriculum_versions (
  id uuid primary key default gen_random_uuid(),
  school_id uuid null references public.schools(id) on delete restrict,
  curriculum_id uuid not null references public.curricula(id) on delete restrict,
  version_label text not null check (char_length(trim(version_label)) > 0),
  effective_date date not null,
  status text not null default 'active'
    check (status in ('draft', 'active', 'superseded', 'archived')),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create unique index if not exists idx_curriculum_versions_global_unique
  on public.curriculum_versions (curriculum_id, version_label)
  where school_id is null;

create unique index if not exists idx_curriculum_versions_school_unique
  on public.curriculum_versions (school_id, curriculum_id, version_label)
  where school_id is not null;

-- Static-SQL guard closing PostgreSQL's MATCH SIMPLE NULL loophole.
create or replace function private.enforce_curriculum_version_scope()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_parent_school_id uuid;
begin
  select school_id into v_parent_school_id
  from public.curricula
  where id = new.curriculum_id;

  if not found then
    raise exception 'Referenced curriculum_id % does not exist.', new.curriculum_id
      using errcode = '23503';
  end if;

  -- A global curriculum version (school_id IS NULL) may only reference a global curriculum.
  if new.school_id is null and v_parent_school_id is not null then
    raise exception 'A global curriculum version cannot reference a school-scoped curriculum.'
      using errcode = '23514';
  end if;

  -- A school-scoped version may reference a global curriculum OR its own school's curriculum.
  if new.school_id is not null
     and v_parent_school_id is not null
     and v_parent_school_id <> new.school_id then
    raise exception 'Cross-tenant curriculum reference blocked.'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_curriculum_versions_scope on public.curriculum_versions;
create trigger trg_curriculum_versions_scope
  before insert or update on public.curriculum_versions
  for each row execute function private.enforce_curriculum_version_scope();

drop trigger if exists trg_curriculum_versions_updated_at on public.curriculum_versions;
create trigger trg_curriculum_versions_updated_at
  before update on public.curriculum_versions
  for each row execute function private.set_updated_at();

drop trigger if exists trg_curriculum_versions_lock_school on public.curriculum_versions;
create trigger trg_curriculum_versions_lock_school
  before update on public.curriculum_versions
  for each row execute function private.prevent_school_id_change();

-- ---------------------------------------------------------------------------
-- 6. Learning Areas / Subjects (strictly school-owned, may cite global curriculum)
-- ---------------------------------------------------------------------------
create table if not exists public.learning_areas (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete restrict,
  curriculum_version_id uuid not null references public.curriculum_versions(id) on delete restrict,
  code text not null,
  title text not null check (char_length(trim(title)) > 0),
  track text not null default '',
  description text not null default '',
  is_active boolean not null default true,
  archived_at timestamptz null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint learning_areas_school_id_id_unique unique (school_id, id),
  constraint learning_areas_code_unique unique (school_id, curriculum_version_id, code)
);

create index if not exists idx_learning_areas_lookup
  on public.learning_areas (school_id, curriculum_version_id, is_active);

-- Ensure learning_areas cannot reference another school's private curriculum_version.
create or replace function private.enforce_learning_area_curriculum_scope()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_cv_school_id uuid;
begin
  select school_id into v_cv_school_id
  from public.curriculum_versions
  where id = new.curriculum_version_id;

  if not found then
    raise exception 'Referenced curriculum_version_id % does not exist.', new.curriculum_version_id
      using errcode = '23503';
  end if;

  if v_cv_school_id is not null and v_cv_school_id <> new.school_id then
    raise exception 'Cross-tenant curriculum_version reference blocked.'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_learning_areas_curriculum_scope on public.learning_areas;
create trigger trg_learning_areas_curriculum_scope
  before insert or update on public.learning_areas
  for each row execute function private.enforce_learning_area_curriculum_scope();

drop trigger if exists trg_learning_areas_updated_at on public.learning_areas;
create trigger trg_learning_areas_updated_at
  before update on public.learning_areas
  for each row execute function private.set_updated_at();

drop trigger if exists trg_learning_areas_lock_school on public.learning_areas;
create trigger trg_learning_areas_lock_school
  before update on public.learning_areas
  for each row execute function private.prevent_school_id_change();

-- ---------------------------------------------------------------------------
-- 7. Sections (scoped per school_year and grade_level)
-- Note: adviser_teacher_id FK is attached in Migration 0005 once teacher_profiles exists.
-- ---------------------------------------------------------------------------
create table if not exists public.sections (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete restrict,
  school_year_id uuid not null,
  grade_level_id uuid not null,
  name text not null check (char_length(trim(name)) > 0),
  adviser_teacher_id uuid null,
  capacity integer null check (capacity is null or capacity > 0),
  status text not null default 'active'
    check (status in ('active', 'archived')),
  archived_at timestamptz null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint sections_school_id_id_unique unique (school_id, id),
  constraint sections_unique_name_per_year unique (school_id, school_year_id, name),
  constraint sections_school_year_fk
    foreign key (school_id, school_year_id)
    references public.school_years(school_id, id)
    on delete restrict,
  constraint sections_grade_level_fk
    foreign key (school_id, grade_level_id)
    references public.grade_levels(school_id, id)
    on delete restrict
);

create index if not exists idx_sections_lookup
  on public.sections (school_id, school_year_id, grade_level_id);

create index if not exists idx_sections_adviser
  on public.sections (school_id, adviser_teacher_id)
  where adviser_teacher_id is not null;

drop trigger if exists trg_sections_updated_at on public.sections;
create trigger trg_sections_updated_at
  before update on public.sections
  for each row execute function private.set_updated_at();

drop trigger if exists trg_sections_lock_school on public.sections;
create trigger trg_sections_lock_school
  before update on public.sections
  for each row execute function private.prevent_school_id_change();

commit;
