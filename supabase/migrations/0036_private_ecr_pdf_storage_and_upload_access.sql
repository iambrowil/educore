-- EduCore Migration 0036: private ECR PDF storage and upload authorization
-- Creates a private bucket. Uploads are performed by the trusted API only after
-- a caller-JWT authorization RPC confirms assigned subject-editor/admin access.

begin;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('ecr-documents', 'ecr-documents', false, 20971520, array['application/pdf'])
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create or replace function public.assert_ecr_upload_access(
  p_school_id uuid,
  p_class_offering_id uuid
)
returns boolean
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_offering public.class_offerings%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Authentication is required.' using errcode = '42501';
  end if;

  select * into v_offering
  from public.class_offerings
  where school_id = p_school_id
    and id = p_class_offering_id
    and (
      status = 'active'
      or (status = 'locked' and private.has_permission(p_school_id, 'results.revise'))
    );

  if not found then
    raise exception 'The selected subject offering is not active in this school.' using errcode = 'P0002';
  end if;

  if not (
    private.is_ecr_subject_editor(p_school_id, p_class_offering_id)
    or private.has_permission(p_school_id, 'results.revise')
  ) then
    raise exception 'Only the assigned subject teacher or an authorized administrator may upload this ECR.' using errcode = '42501';
  end if;

  return true;
end;
$fn$;

revoke all on function public.assert_ecr_upload_access(uuid, uuid) from public, anon;
grant execute on function public.assert_ecr_upload_access(uuid, uuid) to authenticated;

commit;
