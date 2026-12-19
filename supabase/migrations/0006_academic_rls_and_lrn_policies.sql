-- EduCore Migration 0006: Academic RLS Helpers, LRN Isolation & Default-Deny Policies
-- Phase 1C — Enforces multi-tenant and role-scoped access across Migrations 0004–0005.
--
-- Depends on:
--   - 0001_extensions_and_private_security.sql
--   - 0002_identity_schools_and_rbac.sql
--   - 0003_rls_helpers_and_identity_policies.sql
--   - 0004_academic_calendar_and_curriculum.sql
--   - 0005_people_assignments_and_enrollments.sql
--
-- Security highlights:
--   - Deny-by-default RLS enabled on every table created in Migrations 0004–0005.
--   - LRN lives in public.student_identifiers and requires explicit students.read_lrn /
--     students.manage_lrn permission (granted only to super_admin, school_admin, principal
--     by default — NOT regular teachers or class advisers).
--   - Students and guardians have strict read-own / read-linked-child readiness policies
--     (active only if auth_user_id is populated and guardian link has can_view_records = true).

begin;

-- ---------------------------------------------------------------------------
-- 1. Add LRN-specific permissions (idempotent)
-- ---------------------------------------------------------------------------
insert into public.permissions (code, module, description, is_platform_only) values
  ('students.read_lrn',   'students', 'Read optional DepEd Learner Reference Numbers (LRN) within the school', false),
  ('students.manage_lrn', 'students', 'Create or update optional DepEd Learner Reference Numbers (LRN) within the school', false)
on conflict (code) do nothing;

with lrn_role_map(role_key, perm_code) as (
  values
    ('super_admin',  'students.read_lrn'),
    ('super_admin',  'students.manage_lrn'),
    ('school_admin', 'students.read_lrn'),
    ('school_admin', 'students.manage_lrn'),
    ('principal',    'students.read_lrn')
)
insert into public.role_permissions (role_id, permission_code)
select rd.id, lrm.perm_code
from lrn_role_map lrm
join public.role_definitions rd
  on rd.school_id is null
 and rd.role_key = lrm.role_key
on conflict (role_id, permission_code) do nothing;

-- ---------------------------------------------------------------------------
-- 2. Private Academic Authorization Helper Functions
-- ---------------------------------------------------------------------------
create or replace function private.is_assigned_teacher(p_school_id uuid, p_offering_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    private.is_super_admin()
    or exists (
      select 1
      from public.profiles p
      join public.school_memberships sm
        on sm.profile_id = p.id
      join public.teacher_profiles tp
        on tp.school_id = sm.school_id
       and tp.membership_id = sm.id
      join public.class_offerings co
        on co.school_id = tp.school_id
       and co.id = p_offering_id
      where p.id = auth.uid()
        and p.is_active = true
        and sm.school_id = p_school_id
        and sm.status = 'active'
        and sm.effective_from <= current_date
        and (sm.effective_to is null or sm.effective_to >= current_date)
        and tp.employment_status = 'active'
        and (
          co.primary_teacher_id = tp.id
          or exists (
            select 1
            from public.teacher_assignments ta
            where ta.school_id = p_school_id
              and ta.class_offering_id = p_offering_id
              and ta.teacher_id = tp.id
              and ta.is_active = true
              and ta.effective_from <= current_date
              and (ta.effective_to is null or ta.effective_to >= current_date)
          )
        )
    );
$$;

create or replace function private.is_section_adviser(p_school_id uuid, p_section_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    private.is_super_admin()
    or exists (
      select 1
      from public.profiles p
      join public.school_memberships sm
        on sm.profile_id = p.id
      join public.teacher_profiles tp
        on tp.school_id = sm.school_id
       and tp.membership_id = sm.id
      join public.sections s
        on s.school_id = tp.school_id
       and s.id = p_section_id
      where p.id = auth.uid()
        and p.is_active = true
        and sm.school_id = p_school_id
        and sm.status = 'active'
        and sm.effective_from <= current_date
        and (sm.effective_to is null or sm.effective_to >= current_date)
        and tp.employment_status = 'active'
        and s.adviser_teacher_id = tp.id
    );
$$;

-- Checks whether caller teaches or advises a specific student inside their school.
create or replace function private.is_staff_linked_to_student(p_school_id uuid, p_student_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    exists (
      select 1
      from public.student_subject_enrollments sse
      where sse.school_id = p_school_id
        and sse.student_id = p_student_id
        and sse.enrollment_status in ('enrolled', 'completed')
        and private.is_assigned_teacher(p_school_id, sse.class_offering_id)
    )
    or exists (
      select 1
      from public.student_section_enrollments ssce
      where ssce.school_id = p_school_id
        and ssce.student_id = p_student_id
        and ssce.enrollment_status in ('active', 'completed')
        and private.is_section_adviser(p_school_id, ssce.section_id)
    );
$$;

-- Future-ready helpers for Student and Parent/Guardian portal access.
create or replace function private.is_student_self(p_school_id uuid, p_student_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.profiles p
    join public.student_profiles sp
      on sp.auth_user_id = p.id
    where p.id = auth.uid()
      and p.is_active = true
      and sp.school_id = p_school_id
      and sp.id = p_student_id
      and sp.status = 'active'
  );
$$;

create or replace function private.is_authorized_guardian(p_school_id uuid, p_student_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.profiles p
    join public.guardian_profiles gp
      on gp.auth_user_id = p.id
    join public.student_guardians sg
      on sg.school_id = gp.school_id
     and sg.guardian_id = gp.id
    where p.id = auth.uid()
      and p.is_active = true
      and gp.school_id = p_school_id
      and gp.status = 'active'
      and sg.student_id = p_student_id
      and sg.is_active = true
      and sg.can_view_records = true
  );
$$;

revoke all on function private.is_assigned_teacher(uuid, uuid) from public;
revoke all on function private.is_section_adviser(uuid, uuid) from public;
revoke all on function private.is_staff_linked_to_student(uuid, uuid) from public;
revoke all on function private.is_student_self(uuid, uuid) from public;
revoke all on function private.is_authorized_guardian(uuid, uuid) from public;

grant execute on function private.is_assigned_teacher(uuid, uuid) to authenticated, service_role;
grant execute on function private.is_section_adviser(uuid, uuid) to authenticated, service_role;
grant execute on function private.is_staff_linked_to_student(uuid, uuid) to authenticated, service_role;
grant execute on function private.is_student_self(uuid, uuid) to authenticated, service_role;
grant execute on function private.is_authorized_guardian(uuid, uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. Enable Row Level Security (default posture: deny all)
-- ---------------------------------------------------------------------------
alter table public.school_years enable row level security;
alter table public.academic_periods enable row level security;
alter table public.grade_levels enable row level security;
alter table public.curricula enable row level security;
alter table public.curriculum_versions enable row level security;
alter table public.learning_areas enable row level security;
alter table public.sections enable row level security;
alter table public.teacher_profiles enable row level security;
alter table public.student_profiles enable row level security;
alter table public.student_identifiers enable row level security;
alter table public.guardian_profiles enable row level security;
alter table public.student_guardians enable row level security;
alter table public.class_offerings enable row level security;
alter table public.teacher_assignments enable row level security;
alter table public.student_section_enrollments enable row level security;
alter table public.student_subject_enrollments enable row level security;

-- ---------------------------------------------------------------------------
-- 4. Policies: Calendar & Grade Levels (school_years, academic_periods, grade_levels)
-- ---------------------------------------------------------------------------
drop policy if exists school_years_select_member on public.school_years;
create policy school_years_select_member
  on public.school_years for select to authenticated
  using (private.has_permission(school_id, 'academics.read'));

drop policy if exists school_years_manage_admin on public.school_years;
create policy school_years_manage_admin
  on public.school_years for all to authenticated
  using (private.has_permission(school_id, 'academics.manage'))
  with check (private.has_permission(school_id, 'academics.manage'));

drop policy if exists academic_periods_select_member on public.academic_periods;
create policy academic_periods_select_member
  on public.academic_periods for select to authenticated
  using (private.has_permission(school_id, 'academics.read'));

drop policy if exists academic_periods_manage_admin on public.academic_periods;
create policy academic_periods_manage_admin
  on public.academic_periods for all to authenticated
  using (private.has_permission(school_id, 'academics.manage'))
  with check (private.has_permission(school_id, 'academics.manage'));

drop policy if exists grade_levels_select_member on public.grade_levels;
create policy grade_levels_select_member
  on public.grade_levels for select to authenticated
  using (private.has_permission(school_id, 'academics.read'));

drop policy if exists grade_levels_manage_admin on public.grade_levels;
create policy grade_levels_manage_admin
  on public.grade_levels for all to authenticated
  using (private.has_permission(school_id, 'academics.manage'))
  with check (private.has_permission(school_id, 'academics.manage'));

-- ---------------------------------------------------------------------------
-- 5. Policies: Hybrid Global/School Curricula & Learning Areas
-- ---------------------------------------------------------------------------
drop policy if exists curricula_select_visible on public.curricula;
create policy curricula_select_visible
  on public.curricula for select to authenticated
  using (school_id is null or private.has_permission(school_id, 'academics.read'));

drop policy if exists curricula_insert_scoped on public.curricula;
create policy curricula_insert_scoped
  on public.curricula for insert to authenticated
  with check (
    private.is_super_admin()
    or (school_id is not null and private.has_permission(school_id, 'academics.manage'))
  );

drop policy if exists curricula_update_scoped on public.curricula;
create policy curricula_update_scoped
  on public.curricula for update to authenticated
  using (
    private.is_super_admin()
    or (school_id is not null and private.has_permission(school_id, 'academics.manage'))
  )
  with check (
    private.is_super_admin()
    or (school_id is not null and private.has_permission(school_id, 'academics.manage'))
  );

drop policy if exists curriculum_versions_select_visible on public.curriculum_versions;
create policy curriculum_versions_select_visible
  on public.curriculum_versions for select to authenticated
  using (school_id is null or private.has_permission(school_id, 'academics.read'));

drop policy if exists curriculum_versions_insert_scoped on public.curriculum_versions;
create policy curriculum_versions_insert_scoped
  on public.curriculum_versions for insert to authenticated
  with check (
    private.is_super_admin()
    or (school_id is not null and private.has_permission(school_id, 'academics.manage'))
  );

drop policy if exists curriculum_versions_update_scoped on public.curriculum_versions;
create policy curriculum_versions_update_scoped
  on public.curriculum_versions for update to authenticated
  using (
    private.is_super_admin()
    or (school_id is not null and private.has_permission(school_id, 'academics.manage'))
  )
  with check (
    private.is_super_admin()
    or (school_id is not null and private.has_permission(school_id, 'academics.manage'))
  );

drop policy if exists learning_areas_select_member on public.learning_areas;
create policy learning_areas_select_member
  on public.learning_areas for select to authenticated
  using (private.has_permission(school_id, 'academics.read'));

drop policy if exists learning_areas_manage_admin on public.learning_areas;
create policy learning_areas_manage_admin
  on public.learning_areas for all to authenticated
  using (private.has_permission(school_id, 'academics.manage'))
  with check (private.has_permission(school_id, 'academics.manage'));

-- ---------------------------------------------------------------------------
-- 6. Policies: Sections, Class Offerings & Teacher Assignments
-- ---------------------------------------------------------------------------
drop policy if exists sections_select_scoped on public.sections;
create policy sections_select_scoped
  on public.sections for select to authenticated
  using (
    private.has_permission(school_id, 'academics.manage')
    or private.has_permission(school_id, 'results.read_school')
    or private.is_section_adviser(school_id, id)
    or exists (
      select 1
      from public.class_offerings co
      where co.school_id = sections.school_id
        and co.section_id = sections.id
        and private.is_assigned_teacher(co.school_id, co.id)
    )
  );

drop policy if exists sections_manage_admin on public.sections;
create policy sections_manage_admin
  on public.sections for all to authenticated
  using (private.has_permission(school_id, 'academics.manage'))
  with check (private.has_permission(school_id, 'academics.manage'));

drop policy if exists class_offerings_select_scoped on public.class_offerings;
create policy class_offerings_select_scoped
  on public.class_offerings for select to authenticated
  using (
    private.has_permission(school_id, 'academics.manage')
    or private.has_permission(school_id, 'results.read_school')
    or private.is_assigned_teacher(school_id, id)
    or private.is_section_adviser(school_id, section_id)
    or exists (
      select 1
      from public.student_subject_enrollments sse
      where sse.school_id = class_offerings.school_id
        and sse.class_offering_id = class_offerings.id
        and (
          private.is_student_self(sse.school_id, sse.student_id)
          or private.is_authorized_guardian(sse.school_id, sse.student_id)
        )
    )
  );

drop policy if exists class_offerings_manage_admin on public.class_offerings;
create policy class_offerings_manage_admin
  on public.class_offerings for all to authenticated
  using (private.has_permission(school_id, 'academics.manage'))
  with check (private.has_permission(school_id, 'academics.manage'));

drop policy if exists teacher_profiles_select_scoped on public.teacher_profiles;
create policy teacher_profiles_select_scoped
  on public.teacher_profiles for select to authenticated
  using (
    private.has_permission(school_id, 'academics.manage')
    or private.has_permission(school_id, 'results.read_school')
    or exists (
      select 1
      from public.school_memberships sm
      where sm.school_id = teacher_profiles.school_id
        and sm.id = teacher_profiles.membership_id
        and sm.profile_id = auth.uid()
    )
  );

drop policy if exists teacher_profiles_manage_admin on public.teacher_profiles;
create policy teacher_profiles_manage_admin
  on public.teacher_profiles for all to authenticated
  using (private.has_permission(school_id, 'academics.manage'))
  with check (private.has_permission(school_id, 'academics.manage'));

drop policy if exists teacher_assignments_select_scoped on public.teacher_assignments;
create policy teacher_assignments_select_scoped
  on public.teacher_assignments for select to authenticated
  using (
    private.has_permission(school_id, 'academics.manage')
    or private.has_permission(school_id, 'results.read_school')
    or private.is_assigned_teacher(school_id, class_offering_id)
  );

drop policy if exists teacher_assignments_manage_admin on public.teacher_assignments;
create policy teacher_assignments_manage_admin
  on public.teacher_assignments for all to authenticated
  using (private.has_permission(school_id, 'academics.manage'))
  with check (private.has_permission(school_id, 'academics.manage'));

-- ---------------------------------------------------------------------------
-- 7. Policies: Students, Isolated DepEd LRN, Guardians & Enrollments
-- ---------------------------------------------------------------------------
drop policy if exists student_profiles_select_scoped on public.student_profiles;
create policy student_profiles_select_scoped
  on public.student_profiles for select to authenticated
  using (
    private.has_permission(school_id, 'academics.manage')
    or private.has_permission(school_id, 'results.read_school')
    or private.is_staff_linked_to_student(school_id, id)
    or private.is_student_self(school_id, id)
    or private.is_authorized_guardian(school_id, id)
  );

drop policy if exists student_profiles_manage_admin on public.student_profiles;
create policy student_profiles_manage_admin
  on public.student_profiles for all to authenticated
  using (private.has_permission(school_id, 'academics.manage'))
  with check (private.has_permission(school_id, 'academics.manage'));

-- STRICT LRN ISOLATION:
-- Only roles holding students.read_lrn (super_admin, school_admin, principal),
-- or the linked student / authorized guardian for their own record, may read LRN.
-- Regular teachers and class advisers are denied by default.
drop policy if exists student_identifiers_select_authorized on public.student_identifiers;
create policy student_identifiers_select_authorized
  on public.student_identifiers for select to authenticated
  using (
    private.has_permission(school_id, 'students.read_lrn')
    or private.is_student_self(school_id, student_id)
    or private.is_authorized_guardian(school_id, student_id)
  );

drop policy if exists student_identifiers_insert_authorized on public.student_identifiers;
create policy student_identifiers_insert_authorized
  on public.student_identifiers for insert to authenticated
  with check (private.has_permission(school_id, 'students.manage_lrn'));

drop policy if exists student_identifiers_update_authorized on public.student_identifiers;
create policy student_identifiers_update_authorized
  on public.student_identifiers for update to authenticated
  using (private.has_permission(school_id, 'students.manage_lrn'))
  with check (private.has_permission(school_id, 'students.manage_lrn'));

-- Safe view inheriting caller RLS (PostgreSQL 15+ / Supabase standard).
-- Unauthorized teachers querying this view receive NULL for deped_lrn fields.
create or replace view public.student_profiles_with_lrn
  with (security_invoker = true) as
select
  sp.id,
  sp.school_id,
  sp.student_number,
  sp.first_name,
  sp.middle_name,
  sp.last_name,
  sp.suffix,
  sp.sex,
  sp.birth_date,
  sp.status,
  si.deped_lrn,
  si.lrn_verification_status
from public.student_profiles sp
left join public.student_identifiers si
  on si.school_id = sp.school_id
 and si.student_id = sp.id;

revoke all on public.student_profiles_with_lrn from public;
grant select on public.student_profiles_with_lrn to authenticated, service_role;

drop policy if exists guardian_profiles_select_scoped on public.guardian_profiles;
create policy guardian_profiles_select_scoped
  on public.guardian_profiles for select to authenticated
  using (
    private.has_permission(school_id, 'academics.manage')
    or private.has_permission(school_id, 'results.read_school')
    or auth_user_id = auth.uid()
  );

drop policy if exists guardian_profiles_manage_admin on public.guardian_profiles;
create policy guardian_profiles_manage_admin
  on public.guardian_profiles for all to authenticated
  using (private.has_permission(school_id, 'academics.manage'))
  with check (private.has_permission(school_id, 'academics.manage'));

drop policy if exists student_guardians_select_scoped on public.student_guardians;
create policy student_guardians_select_scoped
  on public.student_guardians for select to authenticated
  using (
    private.has_permission(school_id, 'academics.manage')
    or private.has_permission(school_id, 'results.read_school')
    or private.is_student_self(school_id, student_id)
    or private.is_authorized_guardian(school_id, student_id)
  );

drop policy if exists student_guardians_manage_admin on public.student_guardians;
create policy student_guardians_manage_admin
  on public.student_guardians for all to authenticated
  using (private.has_permission(school_id, 'academics.manage'))
  with check (private.has_permission(school_id, 'academics.manage'));

drop policy if exists student_section_enrollments_select_scoped on public.student_section_enrollments;
create policy student_section_enrollments_select_scoped
  on public.student_section_enrollments for select to authenticated
  using (
    private.has_permission(school_id, 'academics.manage')
    or private.has_permission(school_id, 'results.read_school')
    or private.is_section_adviser(school_id, section_id)
    or private.is_student_self(school_id, student_id)
    or private.is_authorized_guardian(school_id, student_id)
  );

drop policy if exists student_section_enrollments_manage_admin on public.student_section_enrollments;
create policy student_section_enrollments_manage_admin
  on public.student_section_enrollments for all to authenticated
  using (private.has_permission(school_id, 'academics.manage'))
  with check (private.has_permission(school_id, 'academics.manage'));

drop policy if exists student_subject_enrollments_select_scoped on public.student_subject_enrollments;
create policy student_subject_enrollments_select_scoped
  on public.student_subject_enrollments for select to authenticated
  using (
    private.has_permission(school_id, 'academics.manage')
    or private.has_permission(school_id, 'results.read_school')
    or private.is_assigned_teacher(school_id, class_offering_id)
    or private.is_student_self(school_id, student_id)
    or private.is_authorized_guardian(school_id, student_id)
  );

drop policy if exists student_subject_enrollments_manage_admin on public.student_subject_enrollments;
create policy student_subject_enrollments_manage_admin
  on public.student_subject_enrollments for all to authenticated
  using (private.has_permission(school_id, 'academics.manage'))
  with check (private.has_permission(school_id, 'academics.manage'));

commit;
