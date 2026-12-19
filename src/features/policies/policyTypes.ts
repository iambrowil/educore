import type { GradingConfigDefinition } from '../grading/calculationTypes';

export type AuthorityTier =
  | 'deped_issuance'
  | 'regional_memo'
  | 'division_memo'
  | 'school_policy'
  | 'teacher_interpretation';

export interface PolicyRegistryRecord {
  id: string;
  school_id: string | null;
  policy_code: string;
  title: string;
  authority_tier: AuthorityTier;
  reference_number: string;
  issuing_body: string;
  effective_date: string;
  status: 'draft' | 'active' | 'superseded' | 'archived';
  notes: string;
}

export type ConfigVersionStatus =
  | 'draft'
  | 'in_review'
  | 'approved'
  | 'published'
  | 'rejected'
  | 'superseded';

export interface ConfigApprovalEntry {
  approver_label: string;
  decision: 'approved' | 'rejected';
  remarks: string;
  decided_at: string;
}

export interface ManagedConfigVersion {
  id: string;
  config_code: string;
  version_number: number;
  status: ConfigVersionStatus;
  policy_id: string | null;
  require_dual_approval: boolean;
  approvals: ConfigApprovalEntry[];
  review_notes: string;
  published_at: string | null;
  definition: GradingConfigDefinition;
}

export interface OfferingConfigAssignment {
  id: string;
  offering_label: string;
  config_version_id: string;
  config_title: string;
  version_number: number;
  assigned_at: string;
}
