-- EduCore Migration 0032: PDF ECR intake and verified subject-grade records
-- Adds a PDF-first source path alongside the existing assessment/calculation workflow.
-- Teacher-computed grades are imported as source records; this migration does not
-- calculate, transmute, or overwrite grades. Apply only to a disposable test project
-- after reviewing the full migration chain.

begin;

create table if not exists public.ecr_submissions (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete restrict,
  class_offering_id uuid not null,
  uploaded_by uuid not null references public.profiles(id) on delete restrict,
  storage_bucket text not null default 'ecr-documents',
  storage_path text not null,
  original_file_name text not null check (char_length(btrim(original_file_name)) between 1 and 255),
  file_sha256 text not null check (file_sha256 ~ '^[0-9a-f]{64}$'),
  file_size_bytes bigint not null check (file_size_bytes > 0),
  extraction_status text not null default 'queued'
    check (extraction_status in ('queued', 'processing', 'extracted', 'failed')),
  review_status text not null default 'processing'
    check (review_status in ('processing', 'needs_review', 'verified', 'returned', 'superseded')),
  extraction_summary jsonb not null default '{}'::jsonb
    check (jsonb_typeof(extraction_summary) = 'object'),
  teacher_note text not null default '',
  verified_by uuid references public.profiles(id) on delete restrict,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (school_id, id),
  unique (school_id, class_offering_id, file_sha256),
  unique (storage_bucket, storage_path),
  foreign key (school_id, class_offering_id)
    references public.class_offerings(school_id, id) on delete restrict,
  check (
    (review_status = 'verified' and verified_by is not null and verified_at is not null)
    or review_status <> 'verified'
  )
);

create index if not exists idx_ecr_submissions_offering
  on public.ecr_submissions (school_id, class_offering_id, created_at desc);
create index if not exists idx_ecr_submissions_queue
  on public.ecr_submissions (school_id, review_status, extraction_status, created_at);

create table if not exists public.ecr_extracted_rows (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete restrict,
  submission_id uuid not null,
  source_page integer not null check (source_page > 0),
  source_row_number integer not null check (source_row_number > 0),
  extracted_student_name text not null check (char_length(btrim(extracted_student_name)) > 0),
  extracted_student_number text,
  extracted_lrn text,
  matched_student_id uuid,
  match_status text not null default 'unmatched'
    check (match_status in ('matched', 'possible_match', 'unmatched', 'duplicate', 'manually_matched')),
  match_candidates jsonb not null default '[]'::jsonb
    check (jsonb_typeof(match_candidates) = 'array'),
  quarterly_grades jsonb not null default '{}'::jsonb
    check (jsonb_typeof(quarterly_grades) = 'object'),
  final_grade jsonb,
  remark text,
  confidence numeric(5,4) check (confidence is null or confidence between 0 and 1),
  source_evidence jsonb not null default '{}'::jsonb
    check (jsonb_typeof(source_evidence) = 'object'),
  extraction_payload jsonb not null default '{}'::jsonb
    check (jsonb_typeof(extraction_payload) = 'object'),
  reviewed_by uuid references public.profiles(id) on delete restrict,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (school_id, id),
  unique (school_id, submission_id, source_page, source_row_number),
  foreign key (school_id, submission_id)
    references public.ecr_submissions(school_id, id) on delete restrict,
  foreign key (school_id, matched_student_id)
    references public.student_profiles(school_id, id) on delete restrict
);

create index if not exists idx_ecr_rows_submission
  on public.ecr_extracted_rows (school_id, submission_id, source_page, source_row_number);
create index if not exists idx_ecr_rows_student
  on public.ecr_extracted_rows (school_id, matched_student_id)
  where matched_student_id is not null;
create index if not exists idx_ecr_rows_match_status
  on public.ecr_extracted_rows (school_id, submission_id, match_status);

-- Canonical PDF-imported grades. These values are teacher-computed source values,
-- not EduCore-calculated grades. One active source record per student/offering.
create table if not exists public.ecr_subject_grade_records (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete restrict,
  class_offering_id uuid not null,
  student_id uuid not null,
  submission_id uuid not null,
  extracted_row_id uuid not null,
  quarterly_grades jsonb not null default '{}'::jsonb
    check (jsonb_typeof(quarterly_grades) = 'object'),
  final_grade jsonb,
  remark text,
  record_status text not null default 'verified'
    check (record_status in ('verified', 'corrected', 'superseded')),
  source_kind text not null default 'pdf_ecr'
    check (source_kind in ('pdf_ecr', 'manual_entry')),
  verified_by uuid not null references public.profiles(id) on delete restrict,
  verified_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (school_id, id),
  unique (school_id, class_offering_id, student_id, submission_id),
  foreign key (school_id, class_offering_id)
    references public.class_offerings(school_id, id) on delete restrict,
  foreign key (school_id, student_id)
    references public.student_profiles(school_id, id) on delete restrict,
  foreign key (school_id, submission_id)
    references public.ecr_submissions(school_id, id) on delete restrict,
  foreign key (school_id, extracted_row_id)
    references public.ecr_extracted_rows(school_id, id) on delete restrict
);

create index if not exists idx_ecr_grade_records_conso
  on public.ecr_subject_grade_records (school_id, class_offering_id, student_id, record_status);

create table if not exists public.ecr_grade_correction_requests (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete restrict,
  grade_record_id uuid not null,
  requested_by uuid not null references public.profiles(id) on delete restrict,
  assigned_to uuid references public.profiles(id) on delete restrict,
  reason text not null check (char_length(btrim(reason)) between 5 and 1000),
  request_status text not null default 'open'
    check (request_status in ('open', 'in_review', 'resolved', 'rejected')),
  resolution_note text not null default '',
  resolved_by uuid references public.profiles(id) on delete restrict,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (school_id, id),
  foreign key (school_id, grade_record_id)
    references public.ecr_subject_grade_records(school_id, id) on delete restrict
);

create index if not exists idx_ecr_correction_requests_queue
  on public.ecr_grade_correction_requests (school_id, request_status, created_at desc);

create table if not exists public.ecr_grade_record_revisions (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete restrict,
  grade_record_id uuid not null,
  previous_values jsonb not null check (jsonb_typeof(previous_values) = 'object'),
  new_values jsonb not null check (jsonb_typeof(new_values) = 'object'),
  reason text not null check (char_length(btrim(reason)) between 5 and 1000),
  actor_profile_id uuid not null references public.profiles(id) on delete restrict,
  actor_role text not null check (actor_role in ('subject_teacher', 'administrator')),
  created_at timestamptz not null default now(),
  foreign key (school_id, grade_record_id)
    references public.ecr_subject_grade_records(school_id, id) on delete restrict
);

create trigger trg_ecr_submissions_updated_at
  before update on public.ecr_submissions
  for each row execute function private.set_updated_at();
create trigger trg_ecr_grade_records_updated_at
  before update on public.ecr_subject_grade_records
  for each row execute function private.set_updated_at();
create trigger trg_ecr_correction_requests_updated_at
  before update on public.ecr_grade_correction_requests
  for each row execute function private.set_updated_at();

create trigger trg_ecr_grade_revisions_immutable
  before update or delete on public.ecr_grade_record_revisions
  for each row execute function private.prevent_mutation();

alter table public.ecr_submissions enable row level security;
alter table public.ecr_extracted_rows enable row level security;
alter table public.ecr_subject_grade_records enable row level security;
alter table public.ecr_grade_correction_requests enable row level security;
alter table public.ecr_grade_record_revisions enable row level security;

-- Uploaded PDFs and extraction data are visible to assigned teachers, administrators,
-- and the adviser of the offering's section. Adviser policies below are read-only.
create policy ecr_submissions_select_scoped
  on public.ecr_submissions for select to authenticated
  using (
    private.has_permission(school_id, 'results.read_school')
    or private.has_permission(school_id, 'results.finalize')
    or private.is_assigned_teacher(school_id, class_offering_id)
    or (
      private.has_permission(school_id, 'results.read_advisory')
      and exists (
        select 1 from public.class_offerings co
        where co.school_id = ecr_submissions.school_id
          and co.id = ecr_submissions.class_offering_id
          and private.is_section_adviser(co.school_id, co.section_id)
      )
    )
  );

create policy ecr_submissions_insert_assigned
  on public.ecr_submissions for insert to authenticated
  with check (
    uploaded_by = auth.uid()
    and private.is_assigned_teacher(school_id, class_offering_id)
  );

create policy ecr_extracted_rows_select_scoped
  on public.ecr_extracted_rows for select to authenticated
  using (
    private.has_permission(school_id, 'results.read_school')
    or private.has_permission(school_id, 'results.finalize')
    or exists (
      select 1 from public.ecr_submissions s
      where s.school_id = ecr_extracted_rows.school_id
        and s.id = ecr_extracted_rows.submission_id
        and (
          private.is_assigned_teacher(s.school_id, s.class_offering_id)
          or (
            private.has_permission(s.school_id, 'results.read_advisory')
            and exists (
              select 1 from public.class_offerings co
              where co.school_id = s.school_id and co.id = s.class_offering_id
                and private.is_section_adviser(co.school_id, co.section_id)
            )
          )
        )
    )
  );

create policy ecr_subject_grade_records_select_scoped
  on public.ecr_subject_grade_records for select to authenticated
  using (
    private.has_permission(school_id, 'results.read_school')
    or private.has_permission(school_id, 'results.finalize')
    or private.is_assigned_teacher(school_id, class_offering_id)
    or (
      private.has_permission(school_id, 'results.read_advisory')
      and exists (
        select 1 from public.class_offerings co
        where co.school_id = ecr_subject_grade_records.school_id
          and co.id = ecr_subject_grade_records.class_offering_id
          and private.is_section_adviser(co.school_id, co.section_id)
      )
    )
  );

-- Grade rows are immutable to advisers. Authorized teacher/admin writes are expected
-- to occur through audited SECURITY DEFINER functions added in the next implementation step.
revoke insert, update, delete on public.ecr_subject_grade_records from anon, authenticated;
revoke update, delete on public.ecr_submissions from anon, authenticated;
revoke insert, update, delete on public.ecr_extracted_rows from anon, authenticated;
revoke insert, update, delete on public.ecr_grade_correction_requests from anon, authenticated;
revoke insert, update, delete on public.ecr_grade_record_revisions from anon, authenticated;

create policy ecr_correction_requests_select_scoped
  on public.ecr_grade_correction_requests for select to authenticated
  using (
    private.has_permission(school_id, 'results.read_school')
    or private.has_permission(school_id, 'results.finalize')
    or requested_by = auth.uid()
    or exists (
      select 1 from public.ecr_subject_grade_records gr
      where gr.school_id = ecr_grade_correction_requests.school_id
        and gr.id = ecr_grade_correction_requests.grade_record_id
        and private.is_assigned_teacher(gr.school_id, gr.class_offering_id)
    )
  );

create policy ecr_grade_record_revisions_select_scoped
  on public.ecr_grade_record_revisions for select to authenticated
  using (
    private.has_permission(school_id, 'results.read_school')
    or private.has_permission(school_id, 'results.finalize')
    or exists (
      select 1 from public.ecr_subject_grade_records gr
      where gr.school_id = ecr_grade_record_revisions.school_id
        and gr.id = ecr_grade_record_revisions.grade_record_id
        and private.is_assigned_teacher(gr.school_id, gr.class_offering_id)
    )
  );


-- Adviser requests are appendable workflow records; advisers never write grade values.
create or replace function public.request_ecr_grade_correction(
  p_grade_record_id uuid,
  p_reason text
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_actor uuid := auth.uid();
  v_grade public.ecr_subject_grade_records%rowtype;
  v_offering public.class_offerings%rowtype;
  v_request_id uuid;
begin
  if v_actor is null then
    raise exception 'Authentication is required.' using errcode = '42501';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) not between 5 and 1000 then
    raise exception 'Provide a correction reason between 5 and 1000 characters.' using errcode = '22023';
  end if;

  select * into v_grade
  from public.ecr_subject_grade_records
  where id = p_grade_record_id
  for share;
  if not found then
    raise exception 'Grade record was not found.' using errcode = 'P0002';
  end if;

  select * into v_offering
  from public.class_offerings
  where school_id = v_grade.school_id and id = v_grade.class_offering_id;
  if not found then
    raise exception 'Class offering was not found.' using errcode = 'P0002';
  end if;

  if not (
    private.has_permission(v_grade.school_id, 'results.read_school')
    or private.has_permission(v_grade.school_id, 'results.finalize')
    or private.is_assigned_teacher(v_grade.school_id, v_grade.class_offering_id)
    or (
      private.has_permission(v_grade.school_id, 'results.read_advisory')
      and private.is_section_adviser(v_grade.school_id, v_offering.section_id)
    )
  ) then
    raise exception 'You cannot request a correction for this grade record.' using errcode = '42501';
  end if;

  insert into public.ecr_grade_correction_requests (
    school_id, grade_record_id, requested_by, reason
  ) values (
    v_grade.school_id, v_grade.id, v_actor, btrim(p_reason)
  ) returning id into v_request_id;

  return v_request_id;
end;
$fn$;

revoke all on function public.request_ecr_grade_correction(uuid, text) from public, anon;
grant execute on function public.request_ecr_grade_correction(uuid, text) to authenticated;

-- Only the responsible subject teacher or an administrator with results.revise
-- may change imported subject-grade values. The immutable revision row is written
-- in the same transaction as the canonical record update.
create or replace function public.revise_ecr_subject_grade_record(
  p_grade_record_id uuid,
  p_quarterly_grades jsonb,
  p_final_grade jsonb,
  p_remark text,
  p_reason text
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_actor uuid := auth.uid();
  v_grade public.ecr_subject_grade_records%rowtype;
  v_actor_role text;
  v_revision_id uuid;
  v_previous jsonb;
  v_next jsonb;
begin
  if v_actor is null then
    raise exception 'Authentication is required.' using errcode = '42501';
  end if;
  if jsonb_typeof(coalesce(p_quarterly_grades, '{}'::jsonb)) <> 'object' then
    raise exception 'Quarterly grades must be a JSON object.' using errcode = '22023';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) not between 5 and 1000 then
    raise exception 'Provide a revision reason between 5 and 1000 characters.' using errcode = '22023';
  end if;

  select * into v_grade
  from public.ecr_subject_grade_records
  where id = p_grade_record_id
  for update;
  if not found then
    raise exception 'Grade record was not found.' using errcode = 'P0002';
  end if;

  if private.has_permission(v_grade.school_id, 'results.revise') then
    v_actor_role := 'administrator';
  elsif private.is_assigned_teacher(v_grade.school_id, v_grade.class_offering_id) then
    v_actor_role := 'subject_teacher';
  else
    raise exception 'Only the assigned subject teacher or an authorized administrator may revise this grade.' using errcode = '42501';
  end if;

  v_previous := jsonb_build_object(
    'quarterly_grades', v_grade.quarterly_grades,
    'final_grade', v_grade.final_grade,
    'remark', v_grade.remark,
    'record_status', v_grade.record_status
  );
  v_next := jsonb_build_object(
    'quarterly_grades', coalesce(p_quarterly_grades, '{}'::jsonb),
    'final_grade', p_final_grade,
    'remark', p_remark,
    'record_status', 'corrected'
  );

  update public.ecr_subject_grade_records
  set quarterly_grades = coalesce(p_quarterly_grades, '{}'::jsonb),
      final_grade = p_final_grade,
      remark = p_remark,
      record_status = 'corrected',
      verified_by = v_actor,
      verified_at = now()
  where id = v_grade.id;

  insert into public.ecr_grade_record_revisions (
    school_id, grade_record_id, previous_values, new_values, reason, actor_profile_id, actor_role
  ) values (
    v_grade.school_id, v_grade.id, v_previous, v_next, btrim(p_reason), v_actor, v_actor_role
  ) returning id into v_revision_id;

  update public.ecr_grade_correction_requests
  set request_status = 'resolved',
      resolution_note = btrim(p_reason),
      resolved_by = v_actor,
      resolved_at = now()
  where school_id = v_grade.school_id
    and grade_record_id = v_grade.id
    and request_status in ('open', 'in_review');

  return v_revision_id;
end;
$fn$;

revoke all on function public.revise_ecr_subject_grade_record(uuid, jsonb, jsonb, text, text) from public, anon;
grant execute on function public.revise_ecr_subject_grade_record(uuid, jsonb, jsonb, text, text) to authenticated;


-- Permit manual subject-grade entry when no usable PDF row exists. Manual rows remain
-- distinct from PDF-backed rows and must still reference an enrolled learner/offering.
alter table public.ecr_subject_grade_records
  alter column submission_id drop not null,
  alter column extracted_row_id drop not null;

alter table public.ecr_subject_grade_records
  add constraint ecr_grade_source_link_consistency check (
    (source_kind = 'pdf_ecr' and submission_id is not null and extracted_row_id is not null)
    or (source_kind = 'manual_entry' and submission_id is null and extracted_row_id is null)
  );

create unique index if not exists idx_ecr_grade_records_one_current_student_offering
  on public.ecr_subject_grade_records (school_id, class_offering_id, student_id)
  where record_status in ('verified', 'corrected');

create or replace function public.create_manual_ecr_grade_record(
  p_class_offering_id uuid,
  p_student_id uuid,
  p_quarterly_grades jsonb,
  p_final_grade jsonb,
  p_remark text,
  p_reason text
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_actor uuid := auth.uid();
  v_offering public.class_offerings%rowtype;
  v_record_id uuid;
begin
  if v_actor is null then
    raise exception 'Authentication is required.' using errcode = '42501';
  end if;
  if jsonb_typeof(coalesce(p_quarterly_grades, '{}'::jsonb)) <> 'object' then
    raise exception 'Quarterly grades must be a JSON object.' using errcode = '22023';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) not between 5 and 1000 then
    raise exception 'A reason of 5 to 1000 characters is required for manual grade entry.' using errcode = '22023';
  end if;

  select * into v_offering
  from public.class_offerings
  where id = p_class_offering_id
  for share;
  if not found then
    raise exception 'Class offering was not found.' using errcode = 'P0002';
  end if;

  if not (
    private.has_permission(v_offering.school_id, 'results.revise')
    or private.is_assigned_teacher(v_offering.school_id, v_offering.id)
  ) then
    raise exception 'Only the assigned subject teacher or an authorized administrator may enter a subject grade.' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.student_subject_enrollments se
    where se.school_id = v_offering.school_id
      and se.class_offering_id = v_offering.id
      and se.student_id = p_student_id
      and se.enrollment_status = 'enrolled'
  ) then
    raise exception 'The learner is not actively enrolled in this subject offering.' using errcode = '23514';
  end if;

  insert into public.ecr_subject_grade_records (
    school_id, class_offering_id, student_id, submission_id, extracted_row_id,
    quarterly_grades, final_grade, remark, record_status, source_kind, verified_by, verified_at
  ) values (
    v_offering.school_id, v_offering.id, p_student_id, null, null,
    coalesce(p_quarterly_grades, '{}'::jsonb), p_final_grade, p_remark,
    'verified', 'manual_entry', v_actor, now()
  ) returning id into v_record_id;

  insert into public.ecr_grade_record_revisions (
    school_id, grade_record_id, previous_values, new_values, reason, actor_profile_id, actor_role
  ) values (
    v_offering.school_id, v_record_id, '{}'::jsonb,
    jsonb_build_object(
      'quarterly_grades', coalesce(p_quarterly_grades, '{}'::jsonb),
      'final_grade', p_final_grade,
      'remark', p_remark,
      'source_kind', 'manual_entry'
    ),
    btrim(p_reason), v_actor,
    case when private.has_permission(v_offering.school_id, 'results.revise')
      then 'administrator' else 'subject_teacher' end
  );

  return v_record_id;
end;
$fn$;

revoke all on function public.create_manual_ecr_grade_record(uuid, uuid, jsonb, jsonb, text, text) from public, anon;
grant execute on function public.create_manual_ecr_grade_record(uuid, uuid, jsonb, jsonb, text, text) to authenticated;

commit;
