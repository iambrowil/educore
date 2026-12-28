-- EduCore Migration 0019: Lock Grading Configuration Provenance After Submission
-- Prevent post-submission edits from bypassing independent review or changing approved rules.

begin;

create or replace function private.enforce_grading_config_submission_integrity()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_required_approvals integer;
  v_approved_count integer;
begin
  if old.status = 'draft' and new.status = 'in_review' then
    if auth.uid() is null
       or new.submitted_by is distinct from auth.uid()
       or not private.has_permission(new.school_id, 'grading.draft') then
      raise exception 'The authenticated grading drafter must submit the configuration for review.'
        using errcode = '42501';
    end if;
    if new.definition_json is distinct from old.definition_json
       or new.configuration_id is distinct from old.configuration_id
       or new.version_number is distinct from old.version_number then
      raise exception 'A grading definition cannot be changed in the same action that submits it for review.'
        using errcode = '22000';
    end if;
    if new.submitted_at is null then
      raise exception 'Submission timestamp is required.'
        using errcode = '22000';
    end if;
    return new;
  end if;

  if old.status = 'in_review' and new.status in ('approved', 'rejected') then
    if not private.has_permission(new.school_id, 'grading.approve') then
      raise exception 'The grading.approve permission is required to decide a submitted configuration.'
        using errcode = '42501';
    end if;
    if new.definition_json is distinct from old.definition_json
       or new.configuration_id is distinct from old.configuration_id
       or new.version_number is distinct from old.version_number
       or new.submitted_by is distinct from old.submitted_by
       or new.submitted_at is distinct from old.submitted_at then
      raise exception 'Submitted grading configuration content and provenance are immutable during review.'
        using errcode = '22000';
    end if;

    if new.status = 'approved' then
      if not exists (
        select 1 from public.grading_config_approvals
        where school_id = new.school_id
          and config_version_id = new.id
          and approver_profile_id = auth.uid()
          and decision = 'approved'
      ) then
        raise exception 'The authenticated reviewer must record an approval decision before marking the version approved.'
          using errcode = '42501';
      end if;
      select case when require_dual_approval then 2 else 1 end
        into v_required_approvals
      from public.schools
      where id = new.school_id;
      select count(distinct approver_profile_id)
        into v_approved_count
      from public.grading_config_approvals
      where school_id = new.school_id
        and config_version_id = new.id
        and decision = 'approved';
      if coalesce(v_approved_count, 0) < coalesce(v_required_approvals, 1) then
        raise exception 'The required number of independent approvals has not been recorded.'
          using errcode = '22000';
      end if;
    elsif new.status = 'rejected' and not exists (
      select 1 from public.grading_config_approvals
      where school_id = new.school_id
        and config_version_id = new.id
        and approver_profile_id = auth.uid()
        and decision = 'rejected'
    ) then
      raise exception 'The authenticated reviewer must record a rejection decision before rejecting the version.'
        using errcode = '42501';
    end if;
    return new;
  end if;

  if old.status = 'approved' and new.status = 'published' then
    if not private.has_permission(new.school_id, 'grading.approve') then
      raise exception 'The grading.approve permission is required to publish a configuration.'
        using errcode = '42501';
    end if;
    if new.definition_json is distinct from old.definition_json
       or new.configuration_id is distinct from old.configuration_id
       or new.version_number is distinct from old.version_number
       or new.submitted_by is distinct from old.submitted_by
       or new.submitted_at is distinct from old.submitted_at then
      raise exception 'Approved grading configuration content and provenance cannot be changed during publication.'
        using errcode = '22000';
    end if;
    return new;
  end if;

  if old.status = 'published' and new.status = 'superseded'
     and new.definition_json is not distinct from old.definition_json
     and new.configuration_id = old.configuration_id
     and new.version_number = old.version_number
     and new.submitted_by is not distinct from old.submitted_by
     and new.submitted_at is not distinct from old.submitted_at
     and new.published_by is not distinct from old.published_by
     and new.published_at is not distinct from old.published_at then
    if not private.has_permission(new.school_id, 'grading.approve') then
      raise exception 'The grading.approve permission is required to supersede a published configuration.'
        using errcode = '42501';
    end if;
    return new;
  end if;

  if old.status = 'draft' and new.status = 'draft' then
    if not private.has_permission(new.school_id, 'grading.draft') then
      raise exception 'The grading.draft permission is required to edit a draft.'
        using errcode = '42501';
    end if;
    if new.configuration_id is distinct from old.configuration_id
       or new.version_number is distinct from old.version_number then
      raise exception 'A draft cannot be moved to another configuration series or version number.'
        using errcode = '22000';
    end if;
    return new;
  end if;

  if old.status = new.status and old.status in ('in_review', 'approved', 'rejected') then
    if new.definition_json is distinct from old.definition_json
       or new.configuration_id is distinct from old.configuration_id
       or new.version_number is distinct from old.version_number
       or new.submitted_by is distinct from old.submitted_by
       or new.submitted_at is distinct from old.submitted_at
       or new.published_by is distinct from old.published_by
       or new.published_at is distinct from old.published_at then
      raise exception 'Submitted grading configuration content and provenance are locked.'
        using errcode = '22000';
    end if;
    if not private.has_permission(new.school_id, 'grading.approve') then
      raise exception 'Only an authorized reviewer may update submitted configuration review notes.'
        using errcode = '42501';
    end if;
    return new;
  end if;

  raise exception 'Invalid grading configuration lifecycle transition from % to %.', old.status, new.status
    using errcode = '22000';
end;
$$;

drop trigger if exists trg_grading_config_versions_submission_integrity
  on public.grading_configuration_versions;
create trigger trg_grading_config_versions_submission_integrity
  before update on public.grading_configuration_versions
  for each row execute function private.enforce_grading_config_submission_integrity();

create or replace function private.enforce_grading_config_approval_separation()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_submitter uuid;
  v_status text;
begin
  if auth.uid() is null or new.approver_profile_id is distinct from auth.uid() then
    raise exception 'Approval actor must match the authenticated user.'
      using errcode = '42501';
  end if;
  if not private.has_permission(new.school_id, 'grading.approve') then
    raise exception 'The grading.approve permission is required.'
      using errcode = '42501';
  end if;

  select submitted_by, status
    into v_submitter, v_status
  from public.grading_configuration_versions
  where school_id = new.school_id
    and id = new.config_version_id;

  if not found then
    raise exception 'Grading configuration version does not exist.'
      using errcode = '23503';
  end if;
  if v_status <> 'in_review' then
    raise exception 'Only a submitted version under review may receive an approval decision.'
      using errcode = '22000';
  end if;
  if v_submitter is not null and new.approver_profile_id = v_submitter then
    raise exception 'The person who submitted a grading configuration cannot approve their own submission.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

commit;
