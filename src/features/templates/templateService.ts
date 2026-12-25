import { supabase } from '../../lib/supabase';
import type {
  AssessmentApproach,
  SavedTemplateRecord,
  SavedTemplateVersionRecord,
  TemplateInspectionReport,
} from './templateTypes';

interface ServiceResult<T = void> {
  ok: boolean;
  data?: T;
  error?: string;
}

export async function inspectWorkbookFile(
  file: File,
  schoolId?: string,
): Promise<ServiceResult<TemplateInspectionReport>> {
  if (!file.name.toLowerCase().endsWith('.xlsx')) {
    return {
      ok: false,
      error: 'Only macro-free .xlsx Excel workbooks are accepted. Legacy .xls, .xlsm, and .xlsb files are blocked.',
    };
  }

  if (file.size === 0) {
    return { ok: false, error: 'Selected file is empty.' };
  }

  if (file.size > 10 * 1024 * 1024) {
    return { ok: false, error: 'File exceeds the 10 MB upload limit.' };
  }

  const formData = new FormData();
  formData.append('file', file);

  try {
    const headers: Record<string, string> = { 'X-Requested-With': 'EduCore' };
    if (schoolId && supabase) {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      const accessToken = sessionData.session?.access_token;
      if (sessionError || !accessToken) {
        return { ok: false, error: 'Sign in with an active school account before inspecting a workbook.' };
      }
      headers.Authorization = `Bearer ${accessToken}`;
      headers['X-EduCore-School-Id'] = schoolId;
    }

    const response = await fetch('/api/templates/inspect', {
      method: 'POST',
      headers,
      body: formData,
    });

    const payload = (await response.json().catch(() => null)) as
      | (TemplateInspectionReport & { error?: string })
      | { error?: string }
      | null;

    if (!payload) {
      return { ok: false, error: 'Inspection service returned an empty response.' };
    }

    // Rejected macro workbooks return 422 with a full report so UI can display findings.
    if ('inspection_status' in payload) {
      return { ok: true, data: payload };
    }

    if (!response.ok) {
      return {
        ok: false,
        error: payload.error ?? 'Could not inspect the uploaded .xlsx workbook.',
      };
    }

    return { ok: false, error: 'Unexpected response from inspection server.' };
  } catch {
    return {
      ok: false,
      error: 'Could not reach the inspection server endpoint (/api/templates/inspect).',
    };
  }
}

export async function fetchSchoolTemplates(schoolId: string): Promise<
  ServiceResult<{
    templates: SavedTemplateRecord[];
    versions: SavedTemplateVersionRecord[];
  }>
> {
  if (!supabase) {
    return { ok: false, error: 'Supabase is not configured.' };
  }

  const [tplRes, verRes] = await Promise.all([
    supabase
      .from('excel_templates')
      .select('id, school_id, template_code, title, description, assessment_approach, status, created_at')
      .eq('school_id', schoolId)
      .order('created_at', { ascending: false }),
    supabase
      .from('excel_template_versions')
      .select(
        'id, school_id, template_id, version_number, original_filename, storage_path, file_size_bytes, sha256_checksum, inspection_status, macro_detected, external_links_detected, sheet_count, formula_count, warning_count, created_at',
      )
      .eq('school_id', schoolId)
      .order('created_at', { ascending: false }),
  ]);

  if (tplRes.error || verRes.error) {
    return {
      ok: false,
      error: 'Could not load template records. Confirm Migration 0007 is applied and your role has access.',
    };
  }

  return {
    ok: true,
    data: {
      templates: (tplRes.data ?? []) as SavedTemplateRecord[],
      versions: (verRes.data ?? []) as SavedTemplateVersionRecord[],
    },
  };
}

export async function saveTemplateToSupabase(params: {
  schoolId: string;
  userId: string;
  metadata: {
    template_code: string;
    title: string;
    description: string;
    assessment_approach: AssessmentApproach;
  };
  file: File;
  report: TemplateInspectionReport;
}): Promise<ServiceResult<{ versionId: string }>> {
  if (!supabase) {
    return { ok: false, error: 'Supabase is not configured.' };
  }

  if (params.report.inspection_status === 'rejected' || params.report.macro_detected) {
    return { ok: false, error: 'Rejected workbooks containing macros cannot be stored.' };
  }

  // Find or create the parent template record by template_code within the active school.
  const { data: existingTpl } = await supabase
    .from('excel_templates')
    .select('id')
    .eq('school_id', params.schoolId)
    .eq('template_code', params.metadata.template_code)
    .maybeSingle();

  let templateId = existingTpl?.id as string | undefined;

  if (!templateId) {
    const { data: insertedTpl, error: tplErr } = await supabase
      .from('excel_templates')
      .insert({
        school_id: params.schoolId,
        template_code: params.metadata.template_code,
        title: params.metadata.title,
        description: params.metadata.description,
        assessment_approach: params.metadata.assessment_approach,
        created_by: params.userId,
      })
      .select('id')
      .single();

    if (tplErr || !insertedTpl) {
      return { ok: false, error: tplErr?.message ?? 'Could not create template record.' };
    }
    templateId = insertedTpl.id as string;
  }

  const { data: lastVersion } = await supabase
    .from('excel_template_versions')
    .select('version_number')
    .eq('school_id', params.schoolId)
    .eq('template_id', templateId)
    .order('version_number', { ascending: false })
    .limit(1)
    .maybeSingle();

  const nextVersionNumber = ((lastVersion?.version_number as number | undefined) ?? 0) + 1;
  const versionId = crypto.randomUUID();
  const storagePath = `${params.schoolId}/${templateId}/${versionId}/${params.report.sanitized_filename}`;

  const { error: uploadErr } = await supabase.storage
    .from('educore-templates')
    .upload(storagePath, params.file, {
      contentType: params.report.mime_type,
      upsert: false,
    });

  if (uploadErr) {
    return {
      ok: false,
      error: `Private storage upload failed: ${uploadErr.message}`,
    };
  }

  const { error: verErr } = await supabase.from('excel_template_versions').insert({
    id: versionId,
    school_id: params.schoolId,
    template_id: templateId,
    version_number: nextVersionNumber,
    original_filename: params.report.original_filename,
    storage_bucket: 'educore-templates',
    storage_path: storagePath,
    mime_type: params.report.mime_type,
    file_size_bytes: params.report.file_size_bytes,
    sha256_checksum: params.report.sha256_checksum,
    inspection_status: 'inspected',
    macro_detected: params.report.macro_detected,
    external_links_detected: params.report.external_links_detected,
    sheet_count: params.report.sheet_count,
    formula_count: params.report.formula_count,
    warning_count: params.report.warning_count,
    uploaded_by: params.userId,
  });

  if (verErr) {
    return { ok: false, error: `Version record failed: ${verErr.message}` };
  }

  const sheetRows = params.report.sheets.map((s) => ({
    school_id: params.schoolId,
    template_version_id: versionId,
    sheet_index: s.sheet_index,
    sheet_name: s.sheet_name,
    visibility: s.visibility,
    row_count: s.row_count,
    column_count: s.column_count,
    merged_cell_count: s.merged_cell_count,
    formula_cell_count: s.formula_cell_count,
    header_candidates: s.header_candidates,
    formula_samples: s.formula_samples,
  }));

  let insertedSheets: Array<{ id: string; sheet_name: string }> = [];
  if (sheetRows.length > 0) {
    const { data: sData, error: sErr } = await supabase
      .from('excel_template_sheets')
      .insert(sheetRows)
      .select('id, sheet_name');

    if (sErr) {
      return { ok: false, error: `Sheet inspection save failed: ${sErr.message}` };
    }
    insertedSheets = (sData ?? []) as Array<{ id: string; sheet_name: string }>;
  }

  if (params.report.findings.length > 0) {
    const findingRows = params.report.findings.map((f) => ({
      school_id: params.schoolId,
      template_version_id: versionId,
      sheet_id: f.sheet_name
        ? (insertedSheets.find((s) => s.sheet_name === f.sheet_name)?.id ?? null)
        : null,
      severity: f.severity,
      code: f.code,
      message: f.message,
      cell_ref: f.cell_ref ?? null,
    }));

    const { error: fErr } = await supabase.from('excel_template_findings').insert(findingRows);
    if (fErr) {
      return { ok: false, error: `Inspection findings save failed: ${fErr.message}` };
    }
  }

  return { ok: true, data: { versionId } };
}

export async function saveTemplateMappings(params: {
  schoolId: string;
  versionId: string;
  userId: string;
  mappings: Array<{
    sheet_name: string;
    row_number: number;
    column_letter: string;
    detected_header: string;
    mapped_field: string;
    confidence_score: number;
    is_manual_override: boolean;
    component_label: string;
    max_score: string;
    weight_percent: string;
    warning_note: string | null;
  }>;
}): Promise<ServiceResult> {
  if (!supabase) return { ok: false, error: 'Supabase is not configured.' };
  const rows = params.mappings.map((mapping) => ({
    school_id: params.schoolId,
    template_version_id: params.versionId,
    sheet_name: mapping.sheet_name,
    row_number: mapping.row_number,
    column_letter: mapping.column_letter,
    detected_header: mapping.detected_header,
    mapped_field: mapping.mapped_field,
    confidence_score: mapping.confidence_score,
    is_manual_override: mapping.is_manual_override,
    component_label: mapping.component_label,
    max_score: mapping.max_score.trim() ? Number(mapping.max_score) : null,
    weight_percent: mapping.weight_percent.trim() ? Number(mapping.weight_percent) : null,
    warning_note: mapping.warning_note,
    reviewed_by: params.userId,
  }));
  if (rows.some((row) => (row.max_score !== null && (!Number.isFinite(row.max_score) || row.max_score <= 0)) || (row.weight_percent !== null && (!Number.isFinite(row.weight_percent) || row.weight_percent < 0 || row.weight_percent > 100)))) {
    return { ok: false, error: 'Mapping scores must be positive numbers and weights must be between 0 and 100.' };
  }
  if (rows.length === 0) return { ok: true };
  const { error: insertError } = await supabase
    .from('template_interpretation_mappings')
    .upsert(rows, {
      onConflict: 'school_id,template_version_id,sheet_name,row_number,column_letter',
    });
  if (insertError) return { ok: false, error: 'Could not save reviewed mappings. Check that Migration 0017 is applied and your role has templates.manage permission.' };
  return { ok: true };
}


export interface SavedTemplateMapping {
  id: string;
  sheet_name: string;
  row_number: number;
  column_letter: string;
  detected_header: string;
  mapped_field: string;
  confidence_score: number;
  is_manual_override: boolean;
  component_label: string | null;
  max_score: number | null;
  weight_percent: number | null;
  warning_note: string | null;
}

export async function fetchTemplateMappings(
  schoolId: string,
  versionId: string,
): Promise<ServiceResult<SavedTemplateMapping[]>> {
  if (!supabase) return { ok: false, error: 'Supabase is not configured.' };
  const { data, error } = await supabase
    .from('template_interpretation_mappings')
    .select('id, sheet_name, row_number, column_letter, detected_header, mapped_field, confidence_score, is_manual_override, component_label, max_score, weight_percent, warning_note')
    .eq('school_id', schoolId)
    .eq('template_version_id', versionId)
    .order('sheet_name', { ascending: true })
    .order('row_number', { ascending: true })
    .order('column_letter', { ascending: true });
  if (error) {
    return { ok: false, error: 'Could not load reviewed mappings. Confirm Migration 0008 and your template access.' };
  }
  return { ok: true, data: (data ?? []) as SavedTemplateMapping[] };
}
