import { describe, expect, it } from 'vitest';
import {
  ENGINE_VERSION,
  applyConversionScale,
  applyRounding,
  calculateLearnerResult,
  recomputeFromSnapshot,
  validateConfigWeights,
} from '../src/features/grading/calculationEngine';
import {
  SYNTHETIC_COMPETENCY_CONFIG,
  SYNTHETIC_DESCRIPTIVE_CONFIG,
  SYNTHETIC_ITEMS_BY_CONFIG,
  SYNTHETIC_NUMERICAL_CONFIG,
  SYNTHETIC_RUBRIC_CONFIG,
} from '../src/features/grading/syntheticPresets';
import type { GradingConfigDefinition } from '../src/features/grading/calculationTypes';

describe('EduCore Deterministic Calculation Engine (15 QA Scenarios)', () => {
  const numItems = SYNTHETIC_ITEMS_BY_CONFIG['syn-cfg-numerical-v1'];

  it('QA-01: computes weighted numerical score and applies synthetic conversion band', () => {
    const res = calculateLearnerResult(SYNTHETIC_NUMERICAL_CONFIG, numItems, [
      { item_id: 'ww-1', status: 'recorded', numeric_score: 18 },
      { item_id: 'ww-2', status: 'recorded', numeric_score: 27 }, // 45/50 = 90% * 0.30 = 27
      { item_id: 'pt-1', status: 'recorded', numeric_score: 45 }, // 90% * 0.50 = 45
      { item_id: 'qa-1', status: 'recorded', numeric_score: 45 }, // 90% * 0.20 = 18 -> total 90%
    ]);

    expect(res.status).toBe('complete');
    expect(res.raw_weighted_score).toBe(90);
    expect(res.final_numeric_grade).toBe(89);
    expect(res.passed).toBe(true);
    expect(res.engine_version).toBe(ENGINE_VERSION);
  });

  it('QA-02: rejects score exceeding item max_score', () => {
    const res = calculateLearnerResult(SYNTHETIC_NUMERICAL_CONFIG, numItems, [
      { item_id: 'ww-1', status: 'recorded', numeric_score: 25 }, // max is 20
      { item_id: 'ww-2', status: 'recorded', numeric_score: 20 },
      { item_id: 'pt-1', status: 'recorded', numeric_score: 40 },
      { item_id: 'qa-1', status: 'recorded', numeric_score: 40 },
    ]);

    expect(res.status).toBe('invalid');
    expect(res.validation_errors.some((e) => e.includes('exceeds max score'))).toBe(true);
  });

  it('QA-03: rejects negative score', () => {
    const res = calculateLearnerResult(SYNTHETIC_NUMERICAL_CONFIG, numItems, [
      { item_id: 'ww-1', status: 'recorded', numeric_score: -2 },
    ]);
    expect(res.status).toBe('invalid');
    expect(res.validation_errors.some((e) => e.includes('negative'))).toBe(true);
  });

  it('QA-04: rejects configuration whose weighted components do not sum to 100%', () => {
    const badCfg: GradingConfigDefinition = {
      ...SYNTHETIC_NUMERICAL_CONFIG,
      components: [
        { key: 'ww', label: 'WW', assessment_mode: 'numerical', weight_percent: 40 },
        { key: 'pt', label: 'PT', assessment_mode: 'numerical', weight_percent: 40 },
      ],
    };
    const errors = validateConfigWeights(badCfg);
    expect(errors.length).toBeGreaterThan(0);
  });

  it('QA-18: rejects overlapping conversion bands and duplicate component keys', () => {
    const overlapping: GradingConfigDefinition = {
      ...SYNTHETIC_NUMERICAL_CONFIG,
      conversion_scale: [
        { min_raw: 0, max_raw: 60, converted_value: 70 },
        { min_raw: 59, max_raw: 100, converted_value: 80 },
      ],
    };
    expect(validateConfigWeights(overlapping).some((error) => error.includes('must not overlap'))).toBe(true);

    const duplicateKeys: GradingConfigDefinition = {
      ...SYNTHETIC_NUMERICAL_CONFIG,
      conversion_scale: [],
      components: [
        { key: 'same', label: 'Written Work', assessment_mode: 'numerical', weight_percent: 50 },
        { key: 'same', label: 'Performance Task', assessment_mode: 'numerical', weight_percent: 50 },
      ],
    };
    expect(validateConfigWeights(duplicateKeys).some((error) => error.includes('Duplicate grading component key'))).toBe(true);
  });

  it('QA-05: handles missing score as zero when missing_score_policy = "zero"', () => {
    const res = calculateLearnerResult(SYNTHETIC_NUMERICAL_CONFIG, numItems, [
      { item_id: 'ww-1', status: 'missing' }, // 0/20
      { item_id: 'ww-2', status: 'recorded', numeric_score: 30 }, // 30/50 = 60% * 0.30 = 18
      { item_id: 'pt-1', status: 'recorded', numeric_score: 50 }, // 100% * 0.50 = 50
      { item_id: 'qa-1', status: 'recorded', numeric_score: 50 }, // 100% * 0.20 = 20 -> total 88
    ]);
    expect(res.status).toBe('complete');
    expect(res.raw_weighted_score).toBe(88);
    expect(res.component_details[0].missing_count).toBe(1);
  });

  it('QA-06: excludes missing score when missing_score_policy = "exclude"', () => {
    const cfg: GradingConfigDefinition = {
      ...SYNTHETIC_NUMERICAL_CONFIG,
      missing_score_policy: 'exclude',
      conversion_scale: [],
    };
    const res = calculateLearnerResult(cfg, numItems, [
      { item_id: 'ww-1', status: 'missing' },
      { item_id: 'ww-2', status: 'recorded', numeric_score: 30 }, // 30/30 = 100%
      { item_id: 'pt-1', status: 'recorded', numeric_score: 50 }, // 100%
      { item_id: 'qa-1', status: 'recorded', numeric_score: 50 }, // 100%
    ]);
    expect(res.raw_weighted_score).toBe(100);
    expect(res.final_numeric_grade).toBe(100);
  });

  it('QA-07: marks result incomplete when missing_score_policy = "incomplete"', () => {
    const cfg: GradingConfigDefinition = {
      ...SYNTHETIC_NUMERICAL_CONFIG,
      missing_score_policy: 'incomplete',
    };
    const res = calculateLearnerResult(cfg, numItems, [
      { item_id: 'ww-1', status: 'recorded', numeric_score: 20 },
      { item_id: 'ww-2', status: 'missing' },
      { item_id: 'pt-1', status: 'recorded', numeric_score: 40 },
      { item_id: 'qa-1', status: 'recorded', numeric_score: 40 },
    ]);
    expect(res.status).toBe('incomplete');
    expect(res.final_numeric_grade).toBeNull();
  });

  it('QA-08: redistributes weight when an entire component is excused/exempt', () => {
    const cfg: GradingConfigDefinition = {
      ...SYNTHETIC_NUMERICAL_CONFIG,
      conversion_scale: [],
    };
    const res = calculateLearnerResult(cfg, numItems, [
      { item_id: 'ww-1', status: 'recorded', numeric_score: 20 },
      { item_id: 'ww-2', status: 'recorded', numeric_score: 30 }, // 100%
      { item_id: 'pt-1', status: 'recorded', numeric_score: 40 }, // 80%
      { item_id: 'qa-1', status: 'exempt' }, // excused exam (20% redistributed)
    ]);
    // (30 + 40) / 80 * 100 = 87.5 -> rounded half_up = 88
    expect(res.raw_weighted_score).toBeCloseTo(87.5, 2);
    expect(res.final_numeric_grade).toBe(88);
    expect(res.warnings.length).toBeGreaterThan(0);
  });

  it('QA-09: computes rounding modes accurately (half_up, half_even, floor, ceil, none)', () => {
    expect(applyRounding(87.5, 'half_up', 0)).toBe(88);
    expect(applyRounding(88.5, 'half_even', 0)).toBe(88);
    expect(applyRounding(87.5, 'half_even', 0)).toBe(88);
    expect(applyRounding(89.9, 'floor', 0)).toBe(89);
    expect(applyRounding(89.1, 'ceil', 0)).toBe(90);
    expect(applyRounding(89.123456, 'none', 0)).toBe(89.123456);
  });

  it('QA-10: applies conversion scale bands and flags unmapped values', () => {
    expect(applyConversionScale(94, SYNTHETIC_NUMERICAL_CONFIG.conversion_scale)?.value).toBe(95);
    expect(applyConversionScale(105, SYNTHETIC_NUMERICAL_CONFIG.conversion_scale)).toBeNull();
  });

  it('QA-11: supports rubric-based weighted calculation', () => {
    const rubricItems = SYNTHETIC_ITEMS_BY_CONFIG['syn-cfg-rubric-v1'];
    const res = calculateLearnerResult(SYNTHETIC_RUBRIC_CONFIG, rubricItems, [
      { item_id: 'res-1', status: 'recorded', rubric_level_key: 'lvl4' }, // 100% * 40% = 40
      { item_id: 'pres-1', status: 'recorded', rubric_level_key: 'lvl3' }, // 75% * 60% = 45 -> 85
    ]);
    expect(res.status).toBe('complete');
    expect(res.raw_weighted_score).toBe(85);
    expect(res.final_numeric_grade).toBe(85);
  });

  it('QA-12: supports competency-based mastery summary without inventing numeric grades', () => {
    const compItems = SYNTHETIC_ITEMS_BY_CONFIG['syn-cfg-competency-v1'];
    const res = calculateLearnerResult(SYNTHETIC_COMPETENCY_CONFIG, compItems, [
      { item_id: 'c-1', status: 'recorded', competency_rating: 'advanced' },
      { item_id: 'c-2', status: 'recorded', competency_rating: 'proficient' },
      { item_id: 'c-3', status: 'recorded', competency_rating: 'proficient' },
    ]);
    expect(res.status).toBe('complete');
    expect(res.final_numeric_grade).toBeNull();
    expect(res.final_descriptor).toBe('Consistent Mastery');
  });

  it('QA-13: supports descriptive observations without fake averages', () => {
    const descItems = SYNTHETIC_ITEMS_BY_CONFIG['syn-cfg-descriptive-v1'];
    const res = calculateLearnerResult(SYNTHETIC_DESCRIPTIVE_CONFIG, descItems, [
      { item_id: 'd-1', status: 'recorded', descriptive_value: 'Engages actively in group work.' },
      { item_id: 'd-2', status: 'recorded', descriptive_value: 'Practice summarizing main ideas.' },
    ]);
    expect(res.status).toBe('complete');
    expect(res.final_numeric_grade).toBeNull();
    expect(res.final_descriptor).toBe('2 observation(s) recorded');
  });

  it('QA-14: reproduces identical output and fingerprint from stored historical snapshot', () => {
    const first = calculateLearnerResult(SYNTHETIC_NUMERICAL_CONFIG, numItems, [
      { item_id: 'ww-1', status: 'recorded', numeric_score: 16 },
      { item_id: 'ww-2', status: 'recorded', numeric_score: 24 },
      { item_id: 'pt-1', status: 'recorded', numeric_score: 42 },
      { item_id: 'qa-1', status: 'recorded', numeric_score: 38 },
    ]);

    const replay = recomputeFromSnapshot(first.input_snapshot);
    expect(replay.raw_weighted_score).toBe(first.raw_weighted_score);
    expect(replay.final_numeric_grade).toBe(first.final_numeric_grade);
    expect(replay.snapshot_fingerprint).toBe(first.snapshot_fingerprint);
  });

  it('QA-16: rejects a weighted component with no active assessment items', () => {
    const incompleteItems = numItems.filter((item) => item.component_key !== 'qa');
    const result = calculateLearnerResult(SYNTHETIC_NUMERICAL_CONFIG, incompleteItems, [
      { item_id: 'ww-1', status: 'recorded', numeric_score: 20 },
      { item_id: 'ww-2', status: 'recorded', numeric_score: 30 },
      { item_id: 'pt-1', status: 'recorded', numeric_score: 50 },
    ]);
    expect(result.status).toBe('invalid');
    expect(result.validation_errors.some((error) => error.includes('has no active assessment items'))).toBe(true);
  });

  it('QA-17: rejects duplicate and unknown assessment score records', () => {
    const duplicate = calculateLearnerResult(SYNTHETIC_NUMERICAL_CONFIG, numItems, [
      { item_id: 'ww-1', status: 'recorded', numeric_score: 10 },
      { item_id: 'ww-1', status: 'recorded', numeric_score: 20 },
    ]);
    expect(duplicate.status).toBe('invalid');
    expect(duplicate.validation_errors.some((error) => error.includes('Duplicate score record'))).toBe(true);

    const unknown = calculateLearnerResult(SYNTHETIC_NUMERICAL_CONFIG, numItems, [
      { item_id: 'not-an-assessment', status: 'recorded', numeric_score: 10 },
    ]);
    expect(unknown.status).toBe('invalid');
    expect(unknown.validation_errors.some((error) => error.includes('unknown assessment item'))).toBe(true);
  });

  it('QA-15: handles score boundary equal to 0 and equal to max_score without warning', () => {
    const cfg: GradingConfigDefinition = {
      ...SYNTHETIC_NUMERICAL_CONFIG,
      conversion_scale: [],
    };
    const zeroRes = calculateLearnerResult(cfg, numItems, [
      { item_id: 'ww-1', status: 'recorded', numeric_score: 0 },
      { item_id: 'ww-2', status: 'recorded', numeric_score: 0 },
      { item_id: 'pt-1', status: 'recorded', numeric_score: 0 },
      { item_id: 'qa-1', status: 'recorded', numeric_score: 0 },
    ]);
    expect(zeroRes.final_numeric_grade).toBe(0);
    expect(zeroRes.passed).toBe(false);

    const maxRes = calculateLearnerResult(cfg, numItems, [
      { item_id: 'ww-1', status: 'recorded', numeric_score: 20 },
      { item_id: 'ww-2', status: 'recorded', numeric_score: 30 },
      { item_id: 'pt-1', status: 'recorded', numeric_score: 50 },
      { item_id: 'qa-1', status: 'recorded', numeric_score: 50 },
    ]);
    expect(maxRes.final_numeric_grade).toBe(100);
    expect(maxRes.passed).toBe(true);
  });
});
