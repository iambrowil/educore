-- EduCore Migration 0002: Schools, Identity & Flexible RBAC Core
-- Phase 1B — Multi-tenant root, user profiles, school memberships, permissions,
-- hybrid global/school-scoped roles, and baseline seeds.
--
-- Note: Staff-only authentication is active in Phase 1.
-- Student and Parent/Guardian roles are seeded as login-ready placeholders
-- for future activation without destructive schema changes.

-- ---------------------------------------------------------------------------
-- 1. Schools (tenant root)
-- ---------------------------------------------------------------------------
create table if not exists public.schools (
  id uuid primary key default gen_random_uuid(),
  code text not null,
  name text not null,
  school_type text not null default 'public'
    check (school_type in ('public', 'private', 'suc_lab')),
  status text not null default 'active'
    check (status in ('active', 'inactive', 'archived')),
  -- Per-school governance setting: when true, config approval requires a different reviewer than creator.
  require_dual_approval boolean not null default true,
  timezone text not null default 'Asia/Manila',
  archived_at timestamptz null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint schools_code_unique unique (code),
  constraint schools_code_format check (code ~ '^[A-Z0-9][A-Z0-9_-]{1,31}$'),
  constraint schools_archived_consistency check (
    (status = 'archived' and archived_at is not null)
    or (status <> 'archived' and archived_at is null)
  )
);

create trigger trg_schools_updated_at
  before update on public.schools
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------
-- 2. User Profiles (linked 1:1 to Supabase Auth users)
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete restrict,
  email text not null,
  display_name text not null check (char_length(trim(display_name)) > 0),
  is_active boolean not null default true,
  deactivated_at timestamptz null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint profiles_email_lowercase check (email = lower(email)),
  constraint profiles_active_consistency check (
    (is_active = false and deactivated_at is not null)
    or (is_active = true and deactivated_at is null)
  )
);

create unique index if not exists idx_profiles_email_unique
  on public.profiles (email);

create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------
-- 3. School Memberships (connects users to schools with effective timelines)
-- ---------------------------------------------------------------------------
create table if not exists public.school_memberships (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete restrict,
  profile_id uuid not null references public.profiles(id) on delete restrict,
  status text not null default 'active'
    check (status in ('active', 'suspended', 'ended')),
  effective_from date not null default current_date,
  effective_to date null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  -- Composite unique key enabling strict tenant-scoped foreign keys from child tables.
  constraint school_memberships_school_id_id_unique unique (school_id, id),
  constraint school_memberships_dates_valid check (
    effective_to is null or effective_to >= effective_from
  )
);

-- At most one active membership per user per school at any time.
create unique index if not exists idx_school_memberships_one_active
  on public.school_memberships (school_id, profile_id)
  where status = 'active';

create index if not exists idx_school_memberships_lookup
  on public.school_memberships (school_id, profile_id, status);

create index if not exists idx_school_memberships_profile
  on public.school_memberships (profile_id, status);

create trigger trg_school_memberships_updated_at
  before update on public.school_memberships
  for each row execute function private.set_updated_at();

create trigger trg_school_memberships_lock_school
  before update on public.school_memberships
  for each row execute function private.prevent_school_id_change();

-- ---------------------------------------------------------------------------
-- 4. Permissions Catalog (atomic capability codes)
-- ---------------------------------------------------------------------------
create table if not exists public.permissions (
  code text primary key check (code ~ '^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$'),
  module text not null,
  description text not null,
  -- Platform-only permissions cannot be attached to custom school-scoped roles.
  is_platform_only boolean not null default false,
  created_at timestamptz not null default timezone('utc', now())
);

-- ---------------------------------------------------------------------------
-- 5. Role Definitions (supports global baselines with school_id IS NULL
--    AND school-specific custom roles with school_id NOT NULL)
-- ---------------------------------------------------------------------------
create table if not exists public.role_definitions (
  id uuid primary key default gen_random_uuid(),
  school_id uuid null references public.schools(id) on delete restrict,
  role_key text not null check (role_key ~ '^[a-z][a-z0-9_]{1,48}$'),
  label text not null check (char_length(trim(label)) > 0),
  description text not null default '',
  is_system_role boolean not null default false,
  -- Platform roles (e.g., super_admin) cannot be assigned by school administrators.
  is_platform_role boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint role_definitions_platform_requires_global check (
    not is_platform_role or school_id is null
  )
);

-- Compatible across PostgreSQL 12+ (avoids relying on NULLS NOT DISTINCT syntax).
create unique index if not exists idx_role_definitions_global_key
  on public.role_definitions (role_key)
  where school_id is null;

create unique index if not exists idx_role_definitions_school_key
  on public.role_definitions (school_id, role_key)
  where school_id is not null;

create trigger trg_role_definitions_updated_at
  before update on public.role_definitions
  for each row execute function private.set_updated_at();

create trigger trg_role_definitions_lock_school
  before update on public.role_definitions
  for each row execute function private.prevent_school_id_change();

-- ---------------------------------------------------------------------------
-- 6. Role Permissions Mapping
-- ---------------------------------------------------------------------------
create table if not exists public.role_permissions (
  role_id uuid not null references public.role_definitions(id) on delete restrict,
  permission_code text not null references public.permissions(code) on delete restrict,
  created_at timestamptz not null default timezone('utc', now()),
  primary key (role_id, permission_code)
);

-- Prevent attaching platform-only permissions to any school-scoped custom role.
create or replace function private.enforce_role_permission_scope()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_role_school_id uuid;
  v_is_platform_only boolean;
begin
  select school_id into v_role_school_id
  from public.role_definitions
  where id = new.role_id;

  select is_platform_only into v_is_platform_only
  from public.permissions
  where code = new.permission_code;

  if v_is_platform_only and v_role_school_id is not null then
    raise exception 'Platform-only permission % cannot be granted to a school-scoped role.',
      new.permission_code
      using errcode = '23514';
  end if;

  return new;
end;
$$;

create trigger trg_role_permissions_scope
  before insert or update on public.role_permissions
  for each row execute function private.enforce_role_permission_scope();

-- ---------------------------------------------------------------------------
-- 7. Membership Roles (assigns roles to a user's school membership)
-- ---------------------------------------------------------------------------
create table if not exists public.membership_roles (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete restrict,
  membership_id uuid not null,
  role_id uuid not null references public.role_definitions(id) on delete restrict,
  effective_from date not null default current_date,
  effective_to date null,
  is_active boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint membership_roles_dates_valid check (
    effective_to is null or effective_to >= effective_from
  ),
  -- Composite FK guarantees membership belongs to the exact same school_id.
  constraint membership_roles_membership_fk
    foreign key (school_id, membership_id)
    references public.school_memberships(school_id, id)
    on delete restrict
);

create unique index if not exists idx_membership_roles_one_active
  on public.membership_roles (school_id, membership_id, role_id)
  where is_active = true;

create index if not exists idx_membership_roles_lookup
  on public.membership_roles (school_id, membership_id, is_active);

-- Explicit static-SQL guard closing PostgreSQL's MATCH SIMPLE NULL loophole
-- when role_definitions allows global rows (school_id IS NULL).
create or replace function private.enforce_membership_role_scope()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_role_school_id uuid;
begin
  select school_id into v_role_school_id
  from public.role_definitions
  where id = new.role_id;

  if not found then
    raise exception 'Referenced role_id % does not exist.', new.role_id
      using errcode = '23503';
  end if;

  if v_role_school_id is not null and v_role_school_id <> new.school_id then
    raise exception 'Cross-tenant role assignment blocked: role belongs to a different school.'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

create trigger trg_membership_roles_scope
  before insert or update on public.membership_roles
  for each row execute function private.enforce_membership_role_scope();

create trigger trg_membership_roles_updated_at
  before update on public.membership_roles
  for each row execute function private.set_updated_at();

create trigger trg_membership_roles_lock_school
  before update on public.membership_roles
  for each row execute function private.prevent_school_id_change();

-- ---------------------------------------------------------------------------
-- 8. Seed Baseline Permissions & 7 Global System Roles (Idempotent)
-- ---------------------------------------------------------------------------
insert into public.permissions (code, module, description, is_platform_only) values
  ('platform.manage',           'platform',   'Manage global schools, platform roles, and global baseline catalogs', true),
  ('school.manage',             'identity',   'Update school profile and school-level governance settings', false),
  ('memberships.manage',        'identity',   'Manage staff memberships and role assignments within the school', false),
  ('roles.manage',              'identity',   'Create and edit school-scoped custom roles', false),
  ('academics.read',            'academic',   'View school years, periods, curricula, sections, and offerings', false),
  ('academics.manage',          'academic',   'Manage academic calendars, sections, enrollments, and assignments', false),
  ('templates.manage',          'templates',  'Upload and inspect Excel grading templates in private storage', false),
  ('policies.read',             'policy',     'View official policy registry records and source documents', false),
  ('policies.manage',           'policy',     'Create and update school-scoped policy registry adaptations', false),
  ('grading.draft',             'grading',    'Create, map, and edit draft grading configurations', false),
  ('grading.approve',           'grading',    'Review, approve, reject, and publish grading configurations', false),
  ('grading.read_assigned',     'grading',    'Read published grading configurations assigned to own classes', false),
  ('assessments.manage_assigned','assessment','Manage activities, scores, rubrics, and evidence for assigned classes', false),
  ('assessments.read_school',   'assessment', 'Read assessments and learner evidence across the school', false),
  ('results.read_assigned',     'results',    'Read computed grades for assigned classes', false),
  ('results.read_advisory',     'results',    'Read period summaries for advisory sections', false),
  ('results.read_school',       'results',    'Read academic results and reports across the school', false),
  ('results.finalize',          'results',    'Finalize period grade results for assigned classes', false),
  ('results.revise',            'results',    'Authorize post-finalization grade revisions with audit reason', false),
  ('records.read_own',          'records',    'Read own finalized student records and feedback (future portal)', false),
  ('audit.read',                'audit',      'Read append-only audit logs within the school', false)
on conflict (code) do nothing;

insert into public.role_definitions (school_id, role_key, label, description, is_system_role, is_platform_role) values
  (null, 'super_admin',     'Super Administrator',  'Platform-level administrator across all schools and global catalogs.', true, true),
  (null, 'school_admin',    'School Administrator', 'Manages school memberships, academics, templates, and draft configs.', true, false),
  (null, 'principal',       'Principal',            'Reviews academic records, approves grading configs, and authorizes revisions.', true, false),
  (null, 'teacher',         'Teacher',              'Manages assessments and gradebooks strictly for assigned class offerings.', true, false),
  (null, 'class_adviser',   'Class Adviser',        'Reviews homeroom/advisory section summaries and learner progress reports.', true, false),
  (null, 'student',         'Student',              'Login-ready future role for viewing own published records only.', true, false),
  (null, 'parent_guardian', 'Parent / Guardian',    'Login-ready future role for viewing linked children records only.', true, false)
on conflict (role_key) where school_id is null do nothing;

-- Map baseline permissions to global system roles (idempotent).
with role_perm_map(role_key, perm_code) as (
  values
    -- Super Administrator
    ('super_admin', 'platform.manage'),
    ('super_admin', 'school.manage'),
    ('super_admin', 'memberships.manage'),
    ('super_admin', 'roles.manage'),
    ('super_admin', 'academics.read'),
    ('super_admin', 'academics.manage'),
    ('super_admin', 'templates.manage'),
    ('super_admin', 'policies.read'),
    ('super_admin', 'policies.manage'),
    ('super_admin', 'grading.draft'),
    ('super_admin', 'grading.approve'),
    ('super_admin', 'grading.read_assigned'),
    ('super_admin', 'assessments.read_school'),
    ('super_admin', 'results.read_school'),
    ('super_admin', 'results.revise'),
    ('super_admin', 'audit.read'),
    -- School Administrator
    ('school_admin', 'school.manage'),
    ('school_admin', 'memberships.manage'),
    ('school_admin', 'roles.manage'),
    ('school_admin', 'academics.read'),
    ('school_admin', 'academics.manage'),
    ('school_admin', 'templates.manage'),
    ('school_admin', 'policies.read'),
    ('school_admin', 'policies.manage'),
    ('school_admin', 'grading.draft'),
    ('school_admin', 'assessments.read_school'),
    ('school_admin', 'results.read_school'),
    ('school_admin', 'audit.read'),
    -- Principal
    ('principal', 'academics.read'),
    ('principal', 'policies.read'),
    ('principal', 'grading.approve'),
    ('principal', 'grading.read_assigned'),
    ('principal', 'assessments.read_school'),
    ('principal', 'results.read_school'),
    ('principal', 'results.revise'),
    ('principal', 'audit.read'),
    -- Teacher
    ('teacher', 'academics.read'),
    ('teacher', 'policies.read'),
    ('teacher', 'grading.read_assigned'),
    ('teacher', 'assessments.manage_assigned'),
    ('teacher', 'results.read_assigned'),
    ('teacher', 'results.finalize'),
    -- Class Adviser
    ('class_adviser', 'academics.read'),
    ('class_adviser', 'policies.read'),
    ('class_adviser', 'grading.read_assigned'),
    ('class_adviser', 'results.read_advisory'),
    -- Student & Parent/Guardian (login-ready future roles)
    ('student', 'records.read_own'),
    ('parent_guardian', 'records.read_own')
)
insert into public.role_permissions (role_id, permission_code)
select rd.id, rpm.perm_code
from role_perm_map rpm
join public.role_definitions rd
  on rd.school_id is null
 and rd.role_key = rpm.role_key
on conflict (role_id, permission_code) do nothing;
