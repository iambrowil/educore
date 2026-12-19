import type {
  AssessmentItemInput,
  GradingConfigDefinition,
} from './calculationTypes';

/**
 * CLEARLY LABELED SYNTHETIC PRESETS FOR TESTING & LEARNING ONLY.
 * These are NOT official DepEd formulas or transmutation tables.
 * Schools must replace weights, bands, and rounding rules with their
 * approved policy configuration before live grading.
 */
export const SYNTHETIC_NUMERICAL_CONFIG: GradingConfigDefinition = {
  config_id: 'syn-cfg-numerical-v1',
  config_version: 1,
  title: 'Synthetic Example — Weighted Numerical (NON-OFFICIAL)',
  assessment_approach: 'numerical',
  is_synthetic_preset: true,
  missing_score_policy: 'zero',
  rounding_mode: 'half_up',
  rounding_decimals: 0,
  passing_threshold: 75,
  components: [
    { key: 'ww', label: 'Written Work (Sample)', assessment_mode: 'numerical', weight_percent: 30 },
    { key: 'pt', label: 'Performance Task (Sample)', assessment_mode: 'numerical', weight_percent: 50 },
    { key: 'qa', label: 'Period Exam (Sample)', assessment_mode: 'numerical', weight_percent: 20 },
  ],
  conversion_scale: [
    { min_raw: 0, max_raw: 59.999, converted_value: 68, descriptor: 'Sample: Below Threshold' },
    { min_raw: 60, max_raw: 74.999, converted_value: 74, descriptor: 'Sample: Needs Support' },
    { min_raw: 75, max_raw: 84.999, converted_value: 82, descriptor: 'Sample: Satisfactory' },
    { min_raw: 85, max_raw: 92.999, converted_value: 89, descriptor: 'Sample: Very Satisfactory' },
    { min_raw: 93, max_raw: 100, converted_value: 95, descriptor: 'Sample: Outstanding' },
  ],
};

export const SYNTHETIC_RUBRIC_CONFIG: GradingConfigDefinition = {
  config_id: 'syn-cfg-rubric-v1',
  config_version: 1,
  title: 'Synthetic Example — Rubric Project (NON-OFFICIAL)',
  assessment_approach: 'rubric',
  is_synthetic_preset: true,
  missing_score_policy: 'incomplete',
  rounding_mode: 'half_up',
  rounding_decimals: 1,
  passing_threshold: 75,
  components: [
    {
      key: 'research',
      label: 'Research & Inquiry',
      assessment_mode: 'rubric',
      weight_percent: 40,
      rubric_levels: [
        { level_key: 'lvl1', label: 'Emerging', points: 1 },
        { level_key: 'lvl2', label: 'Developing', points: 2 },
        { level_key: 'lvl3', label: 'Proficient', points: 3 },
        { level_key: 'lvl4', label: 'Exemplary', points: 4 },
      ],
    },
    {
      key: 'presentation',
      label: 'Oral Presentation',
      assessment_mode: 'rubric',
      weight_percent: 60,
      rubric_levels: [
        { level_key: 'lvl1', label: 'Emerging', points: 1 },
        { level_key: 'lvl2', label: 'Developing', points: 2 },
        { level_key: 'lvl3', label: 'Proficient', points: 3 },
        { level_key: 'lvl4', label: 'Exemplary', points: 4 },
      ],
    },
  ],
  conversion_scale: [],
};

export const SYNTHETIC_COMPETENCY_CONFIG: GradingConfigDefinition = {
  config_id: 'syn-cfg-competency-v1',
  config_version: 1,
  title: 'Synthetic Example — Competency Checklist (NON-OFFICIAL)',
  assessment_approach: 'competency',
  is_synthetic_preset: true,
  missing_score_policy: 'exclude',
  rounding_mode: 'none',
  rounding_decimals: 0,
  passing_threshold: null,
  components: [
    {
      key: 'core_comp',
      label: 'Core Competencies',
      assessment_mode: 'competency',
      weight_percent: 0,
      competency_codes: ['SYN-C1', 'SYN-C2', 'SYN-C3'],
    },
  ],
  conversion_scale: [],
};

export const SYNTHETIC_DESCRIPTIVE_CONFIG: GradingConfigDefinition = {
  config_id: 'syn-cfg-descriptive-v1',
  config_version: 1,
  title: 'Synthetic Example — Descriptive Observations (NON-OFFICIAL)',
  assessment_approach: 'descriptive',
  is_synthetic_preset: true,
  missing_score_policy: 'exclude',
  rounding_mode: 'none',
  rounding_decimals: 0,
  passing_threshold: null,
  components: [
    {
      key: 'obs',
      label: 'Narrative Observations',
      assessment_mode: 'descriptive',
      weight_percent: 0,
    },
  ],
  conversion_scale: [],
};

export const SYNTHETIC_PRESETS: GradingConfigDefinition[] = [
  SYNTHETIC_NUMERICAL_CONFIG,
  SYNTHETIC_RUBRIC_CONFIG,
  SYNTHETIC_COMPETENCY_CONFIG,
  SYNTHETIC_DESCRIPTIVE_CONFIG,
];

export const SYNTHETIC_ITEMS_BY_CONFIG: Record<string, AssessmentItemInput[]> = {
  'syn-cfg-numerical-v1': [
    { item_id: 'ww-1', component_key: 'ww', title: 'Quiz 1', assessment_mode: 'numerical', max_score: 20 },
    { item_id: 'ww-2', component_key: 'ww', title: 'Quiz 2', assessment_mode: 'numerical', max_score: 30 },
    { item_id: 'pt-1', component_key: 'pt', title: 'Lab Output', assessment_mode: 'numerical', max_score: 50 },
    { item_id: 'qa-1', component_key: 'qa', title: 'Period Exam', assessment_mode: 'numerical', max_score: 50 },
  ],
  'syn-cfg-rubric-v1': [
    { item_id: 'res-1', component_key: 'research', title: 'Source Synthesis', assessment_mode: 'rubric' },
    { item_id: 'pres-1', component_key: 'presentation', title: 'Final Defense', assessment_mode: 'rubric' },
  ],
  'syn-cfg-competency-v1': [
    { item_id: 'c-1', component_key: 'core_comp', title: 'SYN-C1: Reads instructions', assessment_mode: 'competency' },
    { item_id: 'c-2', component_key: 'core_comp', title: 'SYN-C2: Explains solution steps', assessment_mode: 'competency' },
    { item_id: 'c-3', component_key: 'core_comp', title: 'SYN-C3: Collaborates respectfully', assessment_mode: 'competency' },
  ],
  'syn-cfg-descriptive-v1': [
    { item_id: 'd-1', component_key: 'obs', title: 'Participation Summary', assessment_mode: 'descriptive' },
    { item_id: 'd-2', component_key: 'obs', title: 'Growth Focus', assessment_mode: 'descriptive' },
  ],
};
