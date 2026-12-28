-- EduCore Migration 0016: Enforce Grading Configuration Review Workflow
-- Requires a submitted draft, independent reviewer approval, and approval threshold
-- before a version can be published.

begin;

create or replace function private.enforce_grading_config_approval_separation()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_submitter uuid;
  v_status text;
begin
  select submitted_by, status
    into v_submitter, v_status
  from public.grading_configuration_versions
  where school_id = new.school_id
    and id = new.config_version_id;

  if not found then
    raise exception 'Grading configuration version does not exist.'
      using errcode = '23503';
  end if;

  if v_status not in ('in_review', 'approved') then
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

drop trigger if exists trg_grading_config_approval_separation on public.grading_config_approvals;
create trigger trg_grading_config_approval_separation
  before insert on public.grading_config_approvals
  for each row execute function private.enforce_grading_config_approval_separation();

create or replace function private.protect_grading_config_version()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_require_dual boolean;
  v_approvals integer;
begin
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

  if new.status = 'published' and old.status <> 'published' then
    if old.status <> 'approved' then
      raise exception 'A grading configuration must reach approved status before it can be published.'
        using errcode = '22000';
    end if;

    if new.published_by is distinct from auth.uid() then
      raise exception 'The authenticated publisher must be recorded in published_by.'
        using errcode = '42501';
    end if;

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

commit;
