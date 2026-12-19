-- EduCore Migration 0005: People, Class Offerings, Assignments & Flexible Enrollments
-- Phase 1C — Teacher profiles, student profiles (internal student_number PK-independent
-- from optional LRN), isolated student_identifiers table for DepEd LRN (RA 10173),
-- login-ready guardian profiles, class offerings, teacher assignments, and dual-layer
-- enrollments (homeroom section timeline + subject-level offerings for irregular/SHS).
--
-- Depends on:
--   - 0001_extensions_and_private_security.sql
--   - 0002_identity_schools_and_rbac.sql (schools, profiles, school_memberships)
--   - 0004_academic_calendar_and_curriculum.sql (school_years, academic_periods, learning_areas, sections)
--
-- Safety notes:
--   - Wrapped in a transaction.
--   - LRN is NEVER used as a primary key and lives in its own RLS-restricted table.
--   - Staff-only login is active in Phase 1; nullable auth_user_id prepares future portals.

begin;

-- ---------------------------------------------------------------------------
-- 1. Teacher Profiles (linked to school_memberships)
-- ---------------------------------------------------------------------------
create table if not exists public.teacher_profiles (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete restrict,
  membership_id uuid not null,
  employee_number text null,
  position_title text not null default '',
  department text not null default '',
  employment_status text not null default 'active'
    check (employment_status in ('active', 'on_leave', 'separated', 'archived')),
  hired_date date null,
  archived_at timestamptz null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint teacher_profiles_school_id_id_unique unique (school_id, id),
  constraint teacher_profiles_membership_unique unique (school_id, membership_id),
  constraint teacher_profiles_membership_fk
    foreign key (school_id, membership_id)
    references public.school_memberships(school_id, id)
    on delete restrict
);

create unique index if not exists idx_teacher_profiles_emp_no
  on public.teacher_profiles (school_id, employee_number)
  where employee_number is not null;

create index if not exists idx_teacher_profiles_lookup
  on public.teacher_profiles (school_id, employment_status);

drop trigger if exists trg_teacher_profiles_updated_at on public.teacher_profiles;
create trigger trg_teacher_profiles_updated_at
  before update on public.teacher_profiles
  for each row execute function private.set_updated_at();

drop trigger if exists trg_teacher_profiles_lock_school on public.teacher_profiles;
create trigger trg_teacher_profiles_lock_school
  before update on public.teacher_profiles
  for each row execute function private.prevent_school_id_change();

-- Attach deferred adviser FK on public.sections now that teacher_profiles exists.
do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'sections_adviser_teacher_fk'
      and conrelid = 'public.sections'::regclass
  ) then
    alter table public.sections
      add constraint sections_adviser_teacher_fk
      foreign key (school_id, adviser_teacher_id)
      references public.teacher_profiles(school_id, id)
      on delete restrict;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 2. Student Profiles (internal UUID PK + school-issued student_number;
--    LRN is stored separately in public.student_identifiers for strict RLS)
-- ---------------------------------------------------------------------------
create table if not exists public.student_profiles (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete restrict,
  -- Independent school-issued identifier (never the DepEd LRN).
  student_number text not null check (char_length(trim(student_number)) > 0),
  -- Nullable so Phase 1 works with staff-only login; populated when student portal activates.
  auth_user_id uuid null references public.profiles(id) on delete restrict,
  first_name text not null check (char_length(trim(first_name)) > 0),
  middle_name text null,
  last_name text not null check (char_length(trim(last_name)) > 0),
  suffix text null,
  sex text null check (sex is null or sex in ('male', 'female', 'unspecified')),
  birth_date date null,
  status text not null default 'active'
    check (status in ('active', 'transferred_out', 'graduated', 'inactive', 'archived')),
  archived_at timestamptz null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint student_profiles_school_id_id_unique unique (school_id, id),
  constraint student_profiles_student_number_unique unique (school_id, student_number)
);

create unique index if not exists idx_student_profiles_auth_user
  on public.student_profiles (school_id, auth_user_id)
  where auth_user_id is not null;

create index if not exists idx_student_profiles_name_lookup
  on public.student_profiles (school_id, last_name, first_name);

drop trigger if exists trg_student_profiles_updated_at on public.student_profiles;
create trigger trg_student_profiles_updated_at
  before update on public.student_profiles
  for each row execute function private.set_updated_at();

drop trigger if exists trg_student_profiles_lock_school on public.student_profiles;
create trigger trg_student_profiles_lock_school
  before update on public.student_profiles
  for each row execute function private.prevent_school_id_change();

-- ---------------------------------------------------------------------------
-- 3. Student Sensitive Identifiers (optional DepEd LRN isolated for column-level RLS)
-- Separating LRN into a 1:1 table ensures PostgREST SELECT * on student_profiles
-- never leaks LRN values to unauthorized teachers or non-admin roles (RA 10173).
-- ---------------------------------------------------------------------------
create table if not exists public.student_identifiers (
  student_id uuid primary key,
  school_id uuid not null references public.schools(id) on delete restrict,
  deped_lrn text null check (deped_lrn is null or deped_lrn ~ '^[0-9]{12}$'),
  lrn_verification_status text not null default 'unverified'
    check (lrn_verification_status in ('unverified', 'verified', 'pending_correction')),
  notes text not null default '',
  updated_by uuid null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint student_identifiers_student_fk
    foreign key (school_id, student_id)
    references public.student_profiles(school_id, id)
    on delete restrict
);

-- Prevent assigning the same LRN to two different learners inside the same school.
create unique index if not exists idx_student_identifiers_school_lrn
  on public.student_identifiers (school_id, deped_lrn)
  where deped_lrn is not null;

drop trigger if exists trg_student_identifiers_updated_at on public.student_identifiers;
create trigger trg_student_identifiers_updated_at
  before update on public.student_identifiers
  for each row execute function private.set_updated_at();

drop trigger if exists trg_student_identifiers_lock_school on public.student_identifiers;
create trigger trg_student_identifiers_lock_school
  before update on public.student_identifiers
  for each row execute function private.prevent_school_id_change();

-- ---------------------------------------------------------------------------
-- 4. Guardian Profiles & Student-Guardian Links (login-ready for parent portal)
-- ---------------------------------------------------------------------------
create table if not exists public.guardian_profiles (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete restrict,
  auth_user_id uuid null references public.profiles(id) on delete restrict,
  full_name text not null check (char_length(trim(full_name)) > 0),
  email text null check (email is null or email = lower(email)),
  contact_number text null,
  status text not null default 'active'
    check (status in ('active', 'inactive', 'archived')),
  archived_at timestamptz null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint guardian_profiles_school_id_id_unique unique (school_id, id)
);

create unique index if not exists idx_guardian_profiles_auth_user
  on public.guardian_profiles (school_id, auth_user_id)
  where auth_user_id is not null;

drop trigger if exists trg_guardian_profiles_updated_at on public.guardian_profiles;
create trigger trg_guardian_profiles_updated_at
  before update on public.guardian_profiles
  for each row execute function private.set_updated_at();

drop trigger if exists trg_guardian_profiles_lock_school on public.guardian_profiles;
create trigger trg_guardian_profiles_lock_school
  before update on public.guardian_profiles
  for each row execute function private.prevent_school_id_change();

create table if not exists public.student_guardians (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete restrict,
  student_id uuid not null,
  guardian_id uuid not null,
  relationship text not null check (char_length(trim(relationship)) > 0),
  is_primary_contact boolean not null default false,
  can_view_records boolean not null default true,
  is_active boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint student_guardians_unique_pair unique (school_id, student_id, guardian_id),
  constraint student_guardians_student_fk
    foreign key (school_id, student_id)
    references public.student_profiles(school_id, id)
    on delete restrict,
  constraint student_guardians_guardian_fk
    foreign key (school_id, guardian_id)
    references public.guardian_profiles(school_id, id)
    on delete restrict
);

create index if not exists idx_student_guardians_lookup
  on public.student_guardians (school_id, guardian_id, student_id)
  where is_active = true;

drop trigger if exists trg_student_guardians_updated_at on public.student_guardians;
create trigger trg_student_guardians_updated_at
  before update on public.student_guardians
  for each row execute function private.set_updated_at();

drop trigger if exists trg_student_guardians_lock_school on public.student_guardians;
create trigger trg_student_guardians_lock_school
  before update on public.student_guardians
  for each row execute function private.prevent_school_id_change();

-- ---------------------------------------------------------------------------
-- 5. Class Offerings (core anchor linking period + host section + subject + lead teacher)
-- ---------------------------------------------------------------------------
create table if not exists public.class_offerings (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete restrict,
  academic_period_id uuid not null,
  section_id uuid not null,
  learning_area_id uuid not null,
  primary_teacher_id uuid null,
  status text not null default 'active'
    check (status in ('planned', 'active', 'locked', 'archived')),
  archived_at timestamptz null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint class_offerings_school_id_id_unique unique (school_id, id),
  constraint class_offerings_unique_slot
    unique (school_id, academic_period_id, section_id, learning_area_id),
  constraint class_offerings_period_fk
    foreign key (school_id, academic_period_id)
    references public.academic_periods(school_id, id)
    on delete restrict,
  constraint class_offerings_section_fk
    foreign key (school_id, section_id)
    references public.sections(school_id, id)
    on delete restrict,
  constraint class_offerings_learning_area_fk
    foreign key (school_id, learning_area_id)
    references public.learning_areas(school_id, id)
    on delete restrict,
  constraint class_offerings_teacher_fk
    foreign key (school_id, primary_teacher_id)
    references public.teacher_profiles(school_id, id)
    on delete restrict
);

create index if not exists idx_class_offerings_teacher
  on public.class_offerings (school_id, academic_period_id, primary_teacher_id);

create index if not exists idx_class_offerings_section
  on public.class_offerings (school_id, section_id, academic_period_id);

-- Ensure academic_period and section belong to the SAME school_year.
create or replace function private.validate_class_offering_year()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_period_sy uuid;
  v_section_sy uuid;
begin
  select school_year_id into v_period_sy
  from public.academic_periods
  where school_id = new.school_id and id = new.academic_period_id;

  select school_year_id into v_section_sy
  from public.sections
  where school_id = new.school_id and id = new.section_id;

  if v_period_sy is distinct from v_section_sy then
    raise exception 'Class offering mismatch: academic_period and section must belong to the same school year.'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_class_offerings_same_year on public.class_offerings;
create trigger trg_class_offerings_same_year
  before insert or update on public.class_offerings
  for each row execute function private.validate_class_offering_year();

drop trigger if exists trg_class_offerings_updated_at on public.class_offerings;
create trigger trg_class_offerings_updated_at
  before update on public.class_offerings
  for each row execute function private.set_updated_at();

drop trigger if exists trg_class_offerings_lock_school on public.class_offerings;
create trigger trg_class_offerings_lock_school
  before update on public.class_offerings
  for each row execute function private.prevent_school_id_change();

-- ---------------------------------------------------------------------------
-- 6. Teacher Assignments (co-teachers, substitutes, subject leads)
-- ---------------------------------------------------------------------------
create table if not exists public.teacher_assignments (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete restrict,
  teacher_id uuid not null,
  class_offering_id uuid not null,
  assignment_role text not null default 'co_teacher'
    check (assignment_role in ('primary', 'co_teacher', 'substitute', 'observer')),
  effective_from date not null default current_date,
  effective_to date null,
  is_active boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint teacher_assignments_dates_valid check (
    effective_to is null or effective_to >= effective_from
  ),
  constraint teacher_assignments_teacher_fk
    foreign key (school_id, teacher_id)
    references public.teacher_profiles(school_id, id)
    on delete restrict,
  constraint teacher_assignments_offering_fk
    foreign key (school_id, class_offering_id)
    references public.class_offerings(school_id, id)
    on delete restrict
);

create unique index if not exists idx_teacher_assignments_one_active
  on public.teacher_assignments (school_id, teacher_id, class_offering_id, assignment_role)
  where is_active = true;

create index if not exists idx_teacher_assignments_lookup
  on public.teacher_assignments (school_id, teacher_id, class_offering_id)
  where is_active = true;

drop trigger if exists trg_teacher_assignments_updated_at on public.teacher_assignments;
create trigger trg_teacher_assignments_updated_at
  before update on public.teacher_assignments
  for each row execute function private.set_updated_at();

drop trigger if exists trg_teacher_assignments_lock_school on public.teacher_assignments;
create trigger trg_teacher_assignments_lock_school
  before update on public.teacher_assignments
  for each row execute function private.prevent_school_id_change();

-- ---------------------------------------------------------------------------
-- 7. Student Section Enrollments (homeroom/advisory timeline per school year)
-- ---------------------------------------------------------------------------
create table if not exists public.student_section_enrollments (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete restrict,
  student_id uuid not null,
  school_year_id uuid not null,
  section_id uuid not null,
  enrollment_status text not null default 'active'
    check (enrollment_status in ('active', 'transferred_section', 'transferred_out', 'withdrawn', 'completed')),
  effective_from date not null default current_date,
  effective_to date null,
  notes text not null default '',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint student_section_enrollments_dates_valid check (
    effective_to is null or effective_to >= effective_from
  ),
  constraint student_section_enrollments_student_fk
    foreign key (school_id, student_id)
    references public.student_profiles(school_id, id)
    on delete restrict,
  constraint student_section_enrollments_sy_fk
    foreign key (school_id, school_year_id)
    references public.school_years(school_id, id)
    on delete restrict,
  constraint student_section_enrollments_section_fk
    foreign key (school_id, section_id)
    references public.sections(school_id, id)
    on delete restrict
);

-- At most one active homeroom/advisory section per student per school year.
-- Prior closed/transferred rows remain intact for full academic history.
create unique index if not exists idx_student_section_one_active
  on public.student_section_enrollments (school_id, student_id, school_year_id)
  where enrollment_status = 'active';

create index if not exists idx_student_section_roster
  on public.student_section_enrollments (school_id, section_id, enrollment_status);

create or replace function private.validate_section_enrollment_year()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_section_sy uuid;
begin
  select school_year_id into v_section_sy
  from public.sections
  where school_id = new.school_id and id = new.section_id;

  if v_section_sy is distinct from new.school_year_id then
    raise exception 'Section enrollment mismatch: section does not belong to the specified school year.'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_student_section_same_year on public.student_section_enrollments;
create trigger trg_student_section_same_year
  before insert or update on public.student_section_enrollments
  for each row execute function private.validate_section_enrollment_year();

drop trigger if exists trg_student_section_updated_at on public.student_section_enrollments;
create trigger trg_student_section_updated_at
  before update on public.student_section_enrollments
  for each row execute function private.set_updated_at();

drop trigger if exists trg_student_section_lock_school on public.student_section_enrollments;
create trigger trg_student_section_lock_school
  before update on public.student_section_enrollments
  for each row execute function private.prevent_school_id_change();

-- ---------------------------------------------------------------------------
-- 8. Student Subject Enrollments (supports regular + irregular/SHS cross-section)
-- ---------------------------------------------------------------------------
create table if not exists public.student_subject_enrollments (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete restrict,
  student_id uuid not null,
  class_offering_id uuid not null,
  enrollment_type text not null default 'regular'
    check (enrollment_type in ('regular', 'irregular', 'back_subject', 'remedial', 'audit')),
  enrollment_status text not null default 'enrolled'
    check (enrollment_status in ('enrolled', 'dropped', 'transferred', 'completed')),
  effective_from date not null default current_date,
  effective_to date null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint student_subject_enrollments_school_id_id_unique unique (school_id, id),
  constraint student_subject_enrollments_dates_valid check (
    effective_to is null or effective_to >= effective_from
  ),
  constraint student_subject_enrollments_student_fk
    foreign key (school_id, student_id)
    references public.student_profiles(school_id, id)
    on delete restrict,
  constraint student_subject_enrollments_offering_fk
    foreign key (school_id, class_offering_id)
    references public.class_offerings(school_id, id)
    on delete restrict
);

-- Prevent duplicate active enrollment in the exact same offering while allowing
-- irregular/SHS learners to take offerings across different sections.
create unique index if not exists idx_student_subject_one_active
  on public.student_subject_enrollments (school_id, student_id, class_offering_id)
  where enrollment_status = 'enrolled';

create index if not exists idx_student_subject_roster
  on public.student_subject_enrollments (school_id, class_offering_id, enrollment_status);

create index if not exists idx_student_subject_student
  on public.student_subject_enrollments (school_id, student_id, enrollment_status);

drop trigger if exists trg_student_subject_updated_at on public.student_subject_enrollments;
create trigger trg_student_subject_updated_at
  before update on public.student_subject_enrollments
  for each row execute function private.set_updated_at();

drop trigger if exists trg_student_subject_lock_school on public.student_subject_enrollments;
create trigger trg_student_subject_lock_school
  before update on public.student_subject_enrollments
  for each row execute function private.prevent_school_id_change();

commit;
