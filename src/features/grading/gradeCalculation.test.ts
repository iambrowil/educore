import { describe, expect, it } from 'vitest';
import {
  applyTransmutation,
  calculateNumericGrade,
  collectDescriptiveEvidence,
  evaluateCompetencies,
  GradingCalculationError,
  type NumericGradingDefinition,
} from './gradeCalculation';

const weightedDefinition: NumericGradingDefinition = {
  assessment_approach: 'numerical',
  computation: { method: 'weighted_components', rounding: 'two_decimals' },
  components: [
    { component_id: 'ww', label: 'Written work', component_type: 'written_work', max_score: 20, weight_percent: 40 },
    { component_id: 'pt', label: 'Performance task', component_type: 'performance_task', max_score: 50, weight_percent: 60 },
  ],
};

describe('calculateNumericGrade', () => {
  it('calculates weighted component percentages deterministically', () => {
    const result = calculateNumericGrade(weightedDefinition, [
      { component_id: 'ww', earned_score: 15 },
      { component_id: 'pt', earned_score: 40 },
    ]);
    expect(result.raw_percentage).toBe(75);
    expect(result.final_percentage).toBe(75);
    expect(result.component_results.map((item) => item.weighted_contribution)).toEqual([30, 48]);
  });

  it('calculates total points without requiring weights', () => {
    const definition = {
      ...weightedDefinition,
      computation: { method: 'total_points' as const, rounding: 'nearest_integer' as const },
      components: weightedDefinition.components.map(({ weight_percent: _weight, ...component }) => component),
    };
    const result = calculateNumericGrade(definition, [
      { component_id: 'ww', earned_score: 10 },
      { component_id: 'pt', earned_score: 25 },
    ]);
    expect(result.raw_percentage).toBeCloseTo(50, 5);
    expect(result.final_percentage).toBe(50);
  });

  it('rejects missing, duplicate, unknown, negative, and over-maximum scores', () => {
    expect(() => calculateNumericGrade(weightedDefinition, [{ component_id: 'ww', earned_score: 10 }])).toThrow(GradingCalculationError);
    expect(() => calculateNumericGrade(weightedDefinition, [
      { component_id: 'ww', earned_score: 10 }, { component_id: 'ww', earned_score: 11 }, { component_id: 'pt', earned_score: 20 },
    ])).toThrow(/Duplicate score/);
    expect(() => calculateNumericGrade(weightedDefinition, [
      { component_id: 'ww', earned_score: 10 }, { component_id: 'pt', earned_score: 20 }, { component_id: 'other', earned_score: 1 },
    ])).toThrow(/unknown component/);
    expect(() => calculateNumericGrade(weightedDefinition, [
      { component_id: 'ww', earned_score: -1 }, { component_id: 'pt', earned_score: 20 },
    ])).toThrow(/between 0 and/);
    expect(() => calculateNumericGrade(weightedDefinition, [
      { component_id: 'ww', earned_score: 21 }, { component_id: 'pt', earned_score: 20 },
    ])).toThrow(/between 0 and/);
  });

  it('preserves raw precision when no rounding is selected', () => {
    const definition = {
      ...weightedDefinition,
      computation: { method: 'total_points' as const, rounding: 'none' as const },
      components: weightedDefinition.components.map(({ weight_percent: _weight, ...component }) => component),
    };
    const result = calculateNumericGrade(definition, [
      { component_id: 'ww', earned_score: 1 },
      { component_id: 'pt', earned_score: 1 },
    ]);
    expect(result.raw_percentage).toBeCloseTo((2 / 70) * 100, 12);
    expect(result.final_percentage).toBe(result.raw_percentage);
  });

  it('requires valid weights totalling 100 for weighted calculations', () => {
    const definition = { ...weightedDefinition, components: weightedDefinition.components.map((item) => ({ ...item, weight_percent: 20 })) };
    expect(() => calculateNumericGrade(definition, [
      { component_id: 'ww', earned_score: 10 }, { component_id: 'pt', earned_score: 25 },
    ])).toThrow(/must total 100/);
  });
});

describe('applyTransmutation', () => {
  const table = [{ raw_min: 0, raw_max: 74.99, grade: 70 }, { raw_min: 75, raw_max: 100, grade: 85 }];

  it('uses only the supplied approved bands', () => {
    expect(applyTransmutation(80, table)).toBe(85);
  });

  it('rejects missing coverage and overlapping bands', () => {
    expect(() => applyTransmutation(90, [{ raw_min: 0, raw_max: 80, grade: 75 }])).toThrow(/No transmutation band/);
    expect(() => applyTransmutation(50, [{ raw_min: 0, raw_max: 60, grade: 75 }, { raw_min: 50, raw_max: 100, grade: 90 }])).toThrow(/must not overlap/);
  });
});

describe('non-numeric assessment outputs', () => {
  it('summarizes competency evidence without inventing a numeric grade', () => {
    expect(evaluateCompetencies([
      { competency_id: 'a', status: 'mastered' },
      { competency_id: 'b', status: 'developing' },
      { competency_id: 'c', status: 'not_yet_mastered' },
    ])).toEqual({ kind: 'competency', total: 3, mastered: 1, developing: 1, not_yet_mastered: 1, mastery_percentage: 33.33 });
  });

  it('preserves descriptive evidence without converting it to a number', () => {
    expect(collectDescriptiveEvidence([{ criterion: 'Collaboration', comment: 'Contributes consistently.' }])).toEqual({
      kind: 'descriptive', observations: [{ criterion: 'Collaboration', comment: 'Contributes consistently.' }],
    });
    expect(() => collectDescriptiveEvidence([{ criterion: ' ', comment: '' }])).toThrow(/needs both/);
  });
});
