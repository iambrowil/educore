import type { ComputedLearnerResult } from '../grading/calculationTypes';

export const SNAPSHOTS_STORAGE_KEY = 'educore_sandbox_snapshots_v1';

/**
 * Shape used to render immutable published report snapshots.
 * Kept separate from the retired score-entry page so history remains readable.
 */
export interface StoredGradeSnapshot {
  id: string;
  offering_label: string;
  student_number: string;
  student_label: string;
  config_title: string;
  config_version: number;
  is_synthetic: boolean;
  result_status: 'draft' | 'finalized' | 'revised';
  saved_at: string;
  result: ComputedLearnerResult;
}
