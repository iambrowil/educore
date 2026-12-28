-- EduCore Migration 0015: Correct Grade Submission Reviewer Role
-- Grade finalization/review belongs to the principal role, not the teacher role.
-- This migration is additive and safe to apply after migrations 0001-0014.

begin;

-- Ensure the permission is available to principals who act as independent reviewers.
insert into public.role_permissions (role_id, permission_code)
select rd.id, 'results.finalize'
from public.role_definitions rd
where rd.school_id is null
  and rd.role_key = 'principal'
on conflict (role_id, permission_code) do nothing;

-- Teachers may prepare and submit grades, but must not receive the school-wide
-- review/finalization capability through the baseline role.
delete from public.role_permissions rp
using public.role_definitions rd
where rp.role_id = rd.id
  and rd.school_id is null
  and rd.role_key = 'teacher'
  and rp.permission_code = 'results.finalize';

commit;
