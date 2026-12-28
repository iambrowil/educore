import { describe, expect, it } from 'vitest';
import {
  applyConversionScale,
  calculateLearnerResult,
  ENGINE_VERSION,
  validateConfigWeights,
} from '../src/features/grading/calculationEngine';
import type { ConversionScaleBand, GradingConfigDefinition } from '../src/features/grading/calculationTypes';
import fixture from './fixtures/deped-tle-2024-25-parity.json';

const depedBands: ConversionScaleBand[] = fixture.transmutation_table.map((b) => ({
  min_raw: b.from,
  max_raw: b.to,
  converted_value: b.grade,
}));

const config = (scale: ConversionScaleBand[], extra: Partial<GradingConfigDefinition> = {}): GradingConfigDefinition => ({
  config_id: 'integrity',
  config_version: 1,
  title: 'Synthetic integrity configuration',
  assessment_approach: 'numerical',
  is_synthetic_preset: false,
  missing_score_policy: 'zero',
  rounding_mode: 'half_up',
  rounding_decimals: 0,
  passing_threshold: 75,
  conversion_scale: scale,
  components: [{ key: 'w', label: 'W', assessment_mode: 'numerical', weight_percent: 100 }],
  ...extra,
});

/** One assessment out of 100,000 so that score / 1,000 is the raw percentage. */
const resultFor = (raw: number, cfg: GradingConfigDefinition) =>
  calculateLearnerResult(
    cfg,
    [{ item_id: 'a', component_key: 'w', title: 'a', assessment_mode: 'numerical', max_score: 100_000 }],
    [{ item_id: 'a', status: 'recorded', numeric_score: Math.round(raw * 1000) }],
  );

const two = (lowerMax: number, upperMin: number): ConversionScaleBand[] => [
  { min_raw: 0, max_raw: lowerMax, converted_value: 74 },
  { min_raw: upperMin, max_raw: 100, converted_value: 90 },
];

describe('conversion integrity', () => {
  it('stamps the new engine version', () => {
    expect(ENGINE_VERSION).toBe('1.2.0-versioned-profiles');
    expect(resultFor(10, config(depedBands)).engine_version).toBe(ENGINE_VERSION);
  });

  it('accepts the supplied DepEd TLE transmutation table', () => {
    expect(validateConfigWeights(config(depedBands))).toEqual([]);
  });

  const floatCases = depedBands
    .slice(1)
    .map((band, i) => [depedBands[i].max_raw, band.min_raw])
    .filter(([max, min]) => min - max > 0.01);

  it('covers the nine boundaries that floating point misreads', () => {
    expect(floatCases).toHaveLength(9);
  });

  it.each(floatCases)('treats %s -> %s as adjacent', (max, min) => {
    expect(validateConfigWeights(config(two(max, min)))).toEqual([]);
  });

  it('maps both edges of every DepEd band', () => {
    for (const band of depedBands) {
      expect(applyConversionScale(band.min_raw, depedBands)?.value).toBe(band.converted_value);
      expect(applyConversionScale(band.max_raw, depedBands)?.value).toBe(band.converted_value);
    }
  });

  it('never turns the unmatched 49.995 score into a grade', () => {
    const cfg = config(two(49.99, 50));
    expect(validateConfigWeights(cfg)).toEqual([]);
    const result = resultFor(49.995, cfg);
    expect(result.status).toBe('invalid');
    expect(result.converted_score).toBeNull();
    expect(result.final_numeric_grade).toBeNull();
    expect(result.final_descriptor).toBeNull();
    expect(result.passed).toBeNull();
    expect(result.validation_errors.join(' ')).toContain('49.995');
  });

  it('keeps missing evidence "incomplete" without inventing a converted score', () => {
    const cfg = config(two(49.99, 50), {
      missing_score_policy: 'incomplete',
    });
    const item = (id: string) => ({
      item_id: id, component_key: 'w', title: id, assessment_mode: 'numerical' as const, max_score: 100_000,
    });
    const result = calculateLearnerResult(cfg, [item('a'), item('b')], [
      { item_id: 'a', status: 'recorded', numeric_score: 49_995 },
    ]);
    expect(result.status).toBe('incomplete');
    expect(result.converted_score).toBeNull();
    expect(result.final_numeric_grade).toBeNull();
  });

  it.each([
    ['gap', two(49.98, 50), 'must not contain gaps'],
    ['overlap', two(50, 49.99), 'must not overlap'],
    ['shared edge', two(50, 50), 'must not overlap'],
    ['starts above 0', [{ min_raw: 1, max_raw: 100, converted_value: 90 }], 'full raw-score range'],
    ['ends below 100', [{ min_raw: 0, max_raw: 99, converted_value: 90 }], 'full raw-score range'],
    ['above 100', [{ min_raw: 0, max_raw: 101, converted_value: 90 }], 'Invalid conversion band'],
    ['below 0', [{ min_raw: -1, max_raw: 100, converted_value: 90 }], 'Invalid conversion band'],
  ])('rejects a table with a %s', (_name, scale, message) => {
    const result = resultFor(60, config(scale));
    expect(result.status).toBe('invalid');
    expect(result.validation_errors.join(' ')).toContain(message);
    expect(result.final_numeric_grade).toBeNull();
  });

  it('rejects out-of-range scores', () => {
    for (const raw of [-1, 100.5]) {
      const result = resultFor(raw, config(depedBands));
      expect(result.status).toBe('invalid');
      expect(result.final_numeric_grade).toBeNull();
    }
    expect(applyConversionScale(-0.5, depedBands)).toBeNull();
    expect(applyConversionScale(100.5, depedBands)).toBeNull();
  });
});
