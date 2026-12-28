-- Migration 0036 structural regression checks.
-- Run only after migrations 0001-0036 in a disposable non-production database.

begin;

do $$
declare
  v_bucket record;
  v_definition text;
begin
  select id, public, file_size_limit, allowed_mime_types
    into v_bucket
  from storage.buckets
  where id = 'ecr-documents';

  if not found then
    raise exception 'The private ecr-documents storage bucket must exist.';
  end if;
  if v_bucket.public is distinct from false then
    raise exception 'ECR document storage must remain private.';
  end if;
  if v_bucket.file_size_limit is distinct from 20971520 then
    raise exception 'ECR document storage must enforce the 20 MB file limit.';
  end if;
  if not ('application/pdf' = any(v_bucket.allowed_mime_types)) then
    raise exception 'ECR document storage must allow PDF files.';
  end if;

  if to_regprocedure('public.assert_ecr_upload_access(uuid,uuid)') is null then
    raise exception 'The ECR upload authorization RPC is required.';
  end if;

  v_definition := pg_get_functiondef(
    to_regprocedure('public.assert_ecr_upload_access(uuid,uuid)')
  );
  if v_definition not ilike '%is_ecr_subject_editor%'
     or v_definition not ilike '%results.revise%'
     or v_definition not ilike '%status = %active%' then
    raise exception 'ECR upload authorization must require an assigned subject editor or authorized administrator for an active offering.';
  end if;

  if has_function_privilege('anon', 'public.assert_ecr_upload_access(uuid,uuid)', 'EXECUTE') then
    raise exception 'Anonymous clients must not execute the ECR upload authorization RPC.';
  end if;
end;
$$;

rollback;
