export type AssessmentApproach =
  | 'numerical'
  | 'descriptive'
  | 'rubric'
  | 'competency'
  | 'hybrid';

export interface HeaderCandidateRow {
  row_number: number;
  cells: Array<{ col: string; value: string }>;
}

export interface FormulaSample {
  cell_ref: string;
  formula: string;
}

export interface InspectedSheet {
  sheet_index: number;
  sheet_name: string;
  visibility: 'visible' | 'hidden' | 'veryHidden';
  row_count: number;
  column_count: number;
  merged_cell_count: number;
  formula_cell_count: number;
  header_candidates: HeaderCandidateRow[];
  formula_samples: FormulaSample[];
}

export interface TemplateFinding {
  severity: 'info' | 'warning' | 'blocker';
  code: string;
  message: string;
  sheet_name?: string;
  cell_ref?: string;
}

export interface TemplateInspectionReport {
  original_filename: string;
  sanitized_filename: string;
  mime_type: string;
  file_size_bytes: number;
  sha256_checksum: string;
  inspection_status: 'inspected' | 'rejected';
  macro_detected: boolean;
  external_links_detected: boolean;
  sheet_count: number;
  formula_count: number;
  warning_count: number;
  sheets: InspectedSheet[];
  findings: TemplateFinding[];
}

export interface SavedTemplateRecord {
  id: string;
  school_id: string;
  template_code: string;
  title: string;
  description: string;
  assessment_approach: AssessmentApproach;
  status: 'active' | 'archived';
  created_at: string;
}

export interface SavedTemplateVersionRecord {
  id: string;
  school_id: string;
  template_id: string;
  version_number: number;
  original_filename: string;
  storage_path: string;
  file_size_bytes: number;
  sha256_checksum: string;
  inspection_status: 'pending' | 'inspected' | 'rejected' | 'failed';
  macro_detected: boolean;
  external_links_detected: boolean;
  sheet_count: number;
  formula_count: number;
  warning_count: number;
  created_at: string;
}
