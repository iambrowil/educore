export type AssessmentApproach =
  | 'numerical'
  | 'descriptive'
  | 'rubric'
  | 'competency'
  | 'hybrid';

export type RoundingMode = 'none' | 'half_up' | 'half_even' | 'floor' | 'ceil';

export type MissingScorePolicy = 'zero' | 'exclude' | 'incomplete';

export type ScoreStatus = 'recorded' | 'missing' | 'excused' | 'exempt';

export type CompetencyRating =
  | 'beginning'
  | 'developing'
  | 'proficient'
  | 'advanced'
  | 'not_observed';

export interface ConversionScaleBand {
  min_raw: number;
  max_raw: number;
  converted_value: number;
  descriptor?: string;
}

export interface RubricLevelDefinition {
  level_key: string;
  label: string;
  points: number;
  description?: string;
}

export interface GradingComponentDefinition {
  key: string;
  label: string;
  assessment_mode: 'numerical' | 'descriptive' | 'rubric' | 'competency';
  weight_percent: number; // Used for numerical / rubric weighting; 0 for qualitative-only
  max_score?: number;
  rubric_levels?: RubricLevelDefinition[];
  competency_codes?: string[];
}

export interface CalculationProfileReference {
  id: string;
  version: number;
}

export interface GradingConfigDefinition {
  config_id: string;
  config_version: number;
  title: string;
  assessment_approach: AssessmentApproach;
  is_synthetic_preset: boolean;
  missing_score_policy: MissingScorePolicy;
  rounding_mode: RoundingMode;
  rounding_decimals: number;
  passing_threshold: number | null;
  components: GradingComponentDefinition[];
  conversion_scale: ConversionScaleBand[]; // Empty array = no conversion (raw weighted score)
  /** Optional, immutable calculation profile selected on a published config version. */
  calculation_profile?: CalculationProfileReference;
}

export interface AssessmentItemInput {
  item_id: string;
  component_key: string;
  title: string;
  assessment_mode: 'numerical' | 'descriptive' | 'rubric' | 'competency';
  max_score?: number;
}

export interface LearnerScoreInput {
  item_id: string;
  status: ScoreStatus;
  numeric_score?: number | null;
  descriptive_value?: string | null;
  rubric_level_key?: string | null;
  competency_rating?: CompetencyRating | null;
}

export interface ComponentComputationDetail {
  component_key: string;
  label: string;
  assessment_mode: 'numerical' | 'descriptive' | 'rubric' | 'competency';
  raw_total: number | null;
  max_total: number | null;
  percentage: number | null;
  weighted_contribution: number | null;
  weight_percent: number;
  missing_count: number;
  excused_count: number;
  exempt_count: number;
  descriptive_notes: string[];
  competency_counts: Record<CompetencyRating, number>;
}

export interface ComputedLearnerResult {
  engine_version: string;
  config_id: string;
  config_version: number;
  status: 'complete' | 'incomplete' | 'invalid';
  raw_weighted_score: number | null;
  converted_score: number | null;
  final_numeric_grade: number | null;
  final_descriptor: string | null;
  passed: boolean | null;
  validation_errors: string[];
  warnings: string[];
  component_details: ComponentComputationDetail[];
  input_snapshot: ReproducibleGradeSnapshot;
  snapshot_fingerprint: string;
}

export interface ReproducibleGradeSnapshot {
  engine_version: string;
  config: GradingConfigDefinition;
  items: AssessmentItemInput[];
  scores: LearnerScoreInput[];
}
