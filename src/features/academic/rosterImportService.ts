import { supabase } from '../../lib/supabase';
import { ROSTER_PARSER_VERSION, type ParsedRosterRow, type RosterNameFormat } from './rosterParser';

const BUCKET = 'educore-rosters';

export type RosterBatchStatus = 'draft' | 'submitted' | 'approved' | 'cancelled';
export type RosterResolution = 'pending' | 'create_new' | 'use_existing' | 'skip';

export interface RosterBatch {
  id: string;
  section_id: string;
  source_kind: 'paste' | 'pdf';
  status: RosterBatchStatus;
  created_at: string;
}

export interface RosterDraftRow {
  id: string;
  line_number: number;
  source_line: string;
  first_name: string;
  middle_name: string;
  last_name: string;
  suffix: string;
  student_number: string | null;
  warnings: string[];
  name_confirmed: boolean;
  resolution: RosterResolution;
  existing_student_id: string | null;
  match_override_reason: string | null;
  version: number;
}

export interface RosterMatch {
  row_id: string;
  match_kind: 'school_record' | 'within_draft';
  student_id: string | null;
  student_number: string | null;
  display_name: string | null;
}

export interface RosterEvent {
  id: number;
  row_id: string | null;
  action: string;
  reason: string | null;
  created_at: string;
}

export type RosterResult<T> = { ok: true; data: T } | { ok: false; error: string };

const NOT_CONFIGURED = 'Supabase is not configured.';
export const ROSTER_NOT_INSTALLED =
  'Saving roster drafts is not available yet: database migration 0042 has not been applied. Manual enrollment still works.';

type DbError = { message: string; code?: string };

function failure(error: DbError): { ok: false; error: string } {
  // PostgREST / PostgreSQL codes for a missing function or table.
  const missing = ['PGRST202', 'PGRST205', '42883', '42P01'].includes(error.code ?? '');
  return { ok: false, error: missing ? ROSTER_NOT_INSTALLED : error.message };
}

async function rpc<T>(name: string, args: Record<string, unknown>): Promise<RosterResult<T>> {
  if (!supabase) return { ok: false, error: NOT_CONFIGURED };
  const { data, error } = await supabase.rpc(name, args);
  return error ? failure(error) : { ok: true, data: data as T };
}

export const fetchEditableSections = (schoolId: string) =>
  rpc<string[]>('my_roster_sections', { p_school_id: schoolId });

export const setSectionRosterEditor = (schoolId: string, sectionId: string, allowed: boolean) =>
  rpc<null>('set_section_roster_editor', { p_school_id: schoolId, p_section_id: sectionId, p_allowed: allowed });

export async function fetchSectionEditorGranted(sectionId: string, adviserTeacherId: string): Promise<RosterResult<boolean>> {
  if (!supabase) return { ok: false, error: NOT_CONFIGURED };
  const { data, error } = await supabase.from('section_roster_editors').select('teacher_id').eq('section_id', sectionId).eq('teacher_id', adviserTeacherId);
  return error ? failure(error) : { ok: true, data: (data ?? []).length > 0 };
}

export interface NewRosterDraft {
  schoolId: string;
  schoolYearId: string;
  gradeLevelId: string;
  sectionId: string;
  format: RosterNameFormat;
  sourceText: string;
  rows: ParsedRosterRow[];
  pdf: { name: string; data: ArrayBuffer; sha256: string } | null;
}

export function toDraftRow(row: ParsedRosterRow) {
  return {
    line_number: row.lineNumber,
    source_line: row.sourceLine,
    first_name: row.firstName,
    middle_name: row.middleName,
    last_name: row.lastName,
    suffix: row.suffix,
    warnings: row.warnings,
  };
}

export async function saveRosterDraft(draft: NewRosterDraft): Promise<RosterResult<{ id: string; fileError?: string }>> {
  const created = await rpc<string>('create_roster_import', {
    p_school_id: draft.schoolId,
    p_school_year_id: draft.schoolYearId,
    p_grade_level_id: draft.gradeLevelId,
    p_section_id: draft.sectionId,
    p_source_kind: draft.pdf ? 'pdf' : 'paste',
    p_name_format: draft.format,
    p_parser_version: ROSTER_PARSER_VERSION,
    p_source_text: draft.sourceText,
    p_rows: draft.rows.map(toDraftRow),
  });
  if (!created.ok) return created;
  const id = created.data;
  if (!draft.pdf || !supabase) return { ok: true, data: { id } };

  // The draft exists first because storage access is checked against it.
  const path = `${draft.schoolId}/${id}/${draft.pdf.sha256}.pdf`;
  const upload = await supabase.storage.from(BUCKET)
    .upload(path, new Blob([draft.pdf.data], { type: 'application/pdf' }), { contentType: 'application/pdf', upsert: false });
  if (upload.error) return { ok: true, data: { id, fileError: upload.error.message } };
  const attached = await rpc<string>('attach_roster_import_file', {
    p_batch_id: id,
    p_storage_path: path,
    p_original_filename: draft.pdf.name.slice(-180),
    p_file_size_bytes: draft.pdf.data.byteLength,
    p_client_sha256: draft.pdf.sha256,
  });
  return { ok: true, data: { id, fileError: attached.ok === false ? attached.error : undefined } };
}

export async function fetchRosterBatches(schoolId: string): Promise<RosterResult<RosterBatch[]>> {
  if (!supabase) return { ok: false, error: NOT_CONFIGURED };
  const { data, error } = await supabase.from('roster_import_batches')
    .select('id, section_id, source_kind, status, created_at')
    .eq('school_id', schoolId).order('created_at', { ascending: false }).limit(50);
  return error ? failure(error) : { ok: true, data: (data ?? []) as RosterBatch[] };
}

export const fetchRosterRows = (batchId: string) =>
  rpc<RosterDraftRow[]>('get_roster_import_rows', { p_batch_id: batchId });

export async function fetchRosterDraft(batchId: string): Promise<RosterResult<{
  rows: RosterDraftRow[];
  matches: RosterMatch[];
  events: RosterEvent[];
  file: { storage_path: string; original_filename: string } | null;
}>> {
  if (!supabase) return { ok: false, error: NOT_CONFIGURED };
  const [rows, matches, events, files] = await Promise.all([
    // Identity columns are redacted by PostgreSQL for advisers. Never select
    // roster_import_rows directly from the client.
    fetchRosterRows(batchId),
    supabase.rpc('roster_import_matches', { p_batch_id: batchId }),
    supabase.from('roster_import_events').select('id, row_id, action, reason, created_at').eq('batch_id', batchId).order('id'),
    supabase.from('roster_import_files').select('storage_path, original_filename').eq('batch_id', batchId).limit(1),
  ]);
  const error = rows.ok === false ? { message: rows.error } : matches.error ?? events.error ?? files.error;
  if (error) return failure(error as DbError);
  return {
    ok: true,
    data: {
      rows: rows.ok ? rows.data : [],
      matches: (matches.data ?? []) as RosterMatch[],
      events: (events.data ?? []) as RosterEvent[],
      file: files.data?.[0] ?? null,
    },
  };
}

export async function createRosterFileUrl(path: string): Promise<RosterResult<string>> {
  if (!supabase) return { ok: false, error: NOT_CONFIGURED };
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, 60);
  return error ? failure(error) : { ok: true, data: data.signedUrl };
}

export const updateRosterRow = (row: RosterDraftRow) =>
  rpc<null>('update_roster_import_row', {
    p_row_id: row.id,
    p_expected_version: row.version,
    p_first_name: row.first_name,
    p_middle_name: row.middle_name,
    p_last_name: row.last_name,
    p_suffix: row.suffix,
    p_name_confirmed: row.name_confirmed,
    p_resolution: row.resolution,
    p_student_number: row.student_number || null,
    p_existing_student_id: row.existing_student_id,
    p_match_override_reason: row.match_override_reason || null,
  });

export const submitRosterImport = (batchId: string) => rpc<null>('submit_roster_import', { p_batch_id: batchId });
export const approveRosterImport = (batchId: string) => rpc<number>('approve_roster_import', { p_batch_id: batchId });
export const cancelRosterImport = (batchId: string, reason: string) =>
  rpc<null>('cancel_roster_import', { p_batch_id: batchId, p_reason: reason });
