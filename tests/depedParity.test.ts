import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { applyConversionScale, calculateLearnerResult, DEPD_TLE_2024_25_PROFILE, ENGINE_VERSION } from '../src/features/grading/calculationEngine';
import type {
  AssessmentItemInput,
  GradingConfigDefinition,
  LearnerScoreInput,
} from '../src/features/grading/calculationTypes';

/**
 * Parity tests: does the EduCore engine produce the same grades as DepEd's own automated
 * class-record workbook?
 *
 * Source of truth is the 2024-25 Grade 10 TLE class record. Its formulas are:
 *   PS      = ROUND(total / HPS * 100, 2)          (per component)
 *   WS      = ROUND(PS * weight, 2)
 *   Initial = ROUND(WS_ww + WS_pt + WS_qa, 2)
 *   Grade   = VLOOKUP(Initial, TRANSMUTATION_TABLE, 4, TRUE)   (approximate match on the lower bound)
 *
 * The fixture holds scores and DepEd's own calculated results only. No names, LRNs or sections.
 */

interface Band { from: number; to: number; grade: number }
interface FixtureLearner {
  ww: Array<number | null>;
  pt: Array<number | null>;
  qa: number;
  expected: { ww_ps: number; pt_ps: number; qa_ps: number; initial: number; quarterly: number };
}
interface Fixture {
  transmutation_table: Band[];
  quarters: Record<
    string,
    {
      config: {
        ww_hps: Array<number | null>;
        pt_hps: Array<number | null>;
        qa_hps: number;
        weights: { ww: number; pt: number; qa: number };
      };
      learners: FixtureLearner[];
    }
  >;
}

const fixture: Fixture = JSON.parse(
  fs.readFileSync(fileURLToPath(new URL('./fixtures/deped-tle-2024-25-parity.json', import.meta.url)), 'utf8'),
);

// The table is imported the way an admin would: band = [from, to] -> grade.
const bands = fixture.transmutation_table.map((b) => ({
  min_raw: b.from,
  max_raw: b.to,
  converted_value: b.grade,
}));

function makeConfig(weights: { ww: number; pt: number; qa: number }): GradingConfigDefinition {
  return {
    config_id: 'deped-parity',
    config_version: 1,
    title: 'DepEd parity',
    assessment_approach: 'numerical',
    is_synthetic_preset: false,
    missing_score_policy: 'zero', // DepEd counts blank items as 0 because HPS stays in the denominator
    rounding_mode: 'half_up',
    rounding_decimals: 0,
    passing_threshold: 75,
    conversion_scale: bands,
    calculation_profile: { id: DEPD_TLE_2024_25_PROFILE.id, version: DEPD_TLE_2024_25_PROFILE.version },
    components: [
      { key: 'ww', label: 'Written Works', assessment_mode: 'numerical', weight_percent: weights.ww * 100 },
      { key: 'pt', label: 'Performance Tasks', assessment_mode: 'numerical', weight_percent: weights.pt * 100 },
      { key: 'qa', label: 'Quarterly Assessment', assessment_mode: 'numerical', weight_percent: weights.qa * 100 },
    ],
  };
}

function item(id: string, component: string, max: number): AssessmentItemInput {
  return { item_id: id, component_key: component, title: id, assessment_mode: 'numerical', max_score: max };
}

function score(id: string, value: number | null): LearnerScoreInput {
  return { item_id: id, status: value === null ? 'missing' : 'recorded', numeric_score: value };
}

/** Faithful copy of Excel's ROUND(x, 2): round half away from zero on the 15-significant-digit value. */
const xlRound2 = (x: number) => Math.sign(x) * Math.round(Number((Math.abs(x) * 100).toPrecision(15))) / 100;

/** DepEd's formulas, applied to totals. Used as the reference for arbitrary inputs. */
function depedReference(ww: number, wwHps: number, pt: number, ptHps: number, qa: number, qaHps: number) {
  const wsWw = xlRound2(xlRound2((ww / wwHps) * 100) * 0.2);
  const wsPt = xlRound2(xlRound2((pt / ptHps) * 100) * 0.6);
  const wsQa = xlRound2(xlRound2((qa / qaHps) * 100) * 0.2);
  const initial = xlRound2(wsWw + wsPt + wsQa);
  let grade = fixture.transmutation_table[0].grade;
  for (const b of fixture.transmutation_table) if (initial >= b.from) grade = b.grade; // VLOOKUP(..., TRUE)
  return { initial, grade };
}

describe('versioned DepEd TLE 2024-25 calculation profile', () => {
  it('has a stable profile identity and a new engine version', () => {
    expect(DEPD_TLE_2024_25_PROFILE).toMatchObject({ id: 'deped-k12-tle-2024-25', version: 1, intermediateDecimals: 2, lookup: 'lower_bound' });
    expect(ENGINE_VERSION).toBe('1.2.0-versioned-profiles');
  });

  it('keeps legacy inclusive-range lookup when a config has no profile', () => {
    const legacy = {
      ...makeConfig({ ww: 1, pt: 0, qa: 0 }),
      calculation_profile: undefined,
      components: [{ key: 'ww', label: 'ww', assessment_mode: 'numerical' as const, weight_percent: 100 }],
    };
    expect(calculateLearnerResult(legacy, [item('i', 'ww', 100000)], [score('i', 59998)]).status).toBe('invalid');
  });

  it('uses the previous lower bound for a value in a table gap', () => {
    expect(applyConversionScale(59.998, bands, 'lower_bound')?.value).toBe(74);
    expect(applyConversionScale(60, bands, 'lower_bound')?.value).toBe(75);
    expect(applyConversionScale(59.998, bands)).toBeNull();
  });

  it('requires a conversion table for the DepEd TLE profile', () => {
    const config = { ...makeConfig({ ww: 1, pt: 0, qa: 0 }), conversion_scale: [] };
    const result = calculateLearnerResult(config, [item('i', 'ww', 100)], [score('i', 60)]);
    expect(result.status).toBe('invalid');
    expect(result.validation_errors.join(' ')).toContain('requires a conversion table');
  });

  it('rejects unknown profile versions rather than silently falling back', () => {
    const unsupported = {
      ...makeConfig({ ww: 1, pt: 0, qa: 0 }),
      calculation_profile: { id: DEPD_TLE_2024_25_PROFILE.id, version: 2 },
      components: [{ key: 'ww', label: 'ww', assessment_mode: 'numerical' as const, weight_percent: 100 }],
    };
    const result = calculateLearnerResult(unsupported, [item('i', 'ww', 100000)], [score('i', 60000)]);
    expect(result.status).toBe('invalid');
    expect(result.validation_errors.join(' ')).toContain('not supported');
  });
});

describe('parity with the real DepEd TLE class record (2024-25, Q1-Q4)', () => {
  const quarters = Object.entries(fixture.quarters);

  it('has the expected fixture shape', () => {
    expect(fixture.transmutation_table).toHaveLength(41);
    expect(quarters.map(([q]) => q)).toEqual(['TLE_Q1', 'TLE_Q2', 'TLE_Q3', 'TLE_Q4']);
    expect(quarters.reduce((n, [, d]) => n + d.learners.length, 0)).toBe(87);
  });

  it.each(quarters)('%s: every learner gets the same quarterly grade as DepEd', (_name, data) => {
    const c = data.config;
    const items: AssessmentItemInput[] = [];
    c.ww_hps.forEach((h, i) => h !== null && items.push(item(`ww${i}`, 'ww', h)));
    c.pt_hps.forEach((h, i) => h !== null && items.push(item(`pt${i}`, 'pt', h)));
    items.push(item('qa0', 'qa', c.qa_hps));
    const config = makeConfig(c.weights);

    for (const learner of data.learners) {
      const scores: LearnerScoreInput[] = [];
      learner.ww.forEach((v, i) => c.ww_hps[i] !== null && scores.push(score(`ww${i}`, v)));
      learner.pt.forEach((v, i) => c.pt_hps[i] !== null && scores.push(score(`pt${i}`, v)));
      scores.push(score('qa0', learner.qa));

      const result = calculateLearnerResult(config, items, scores);
      const parts = Object.fromEntries(result.component_details.map((d) => [d.component_key, d]));

      // Profile v1 must match the workbook at every rounded intermediate stage.
      expect(parts.ww.percentage).toBe(learner.expected.ww_ps);
      expect(parts.pt.percentage).toBe(learner.expected.pt_ps);
      expect(parts.qa.percentage).toBe(learner.expected.qa_ps);
      expect(result.raw_weighted_score).toBe(learner.expected.initial);

      // The number that goes on the report card.
      expect(result.final_numeric_grade).toBe(learner.expected.quarterly);
    }
  });
});

/* The former known-gap cases below are now exercised under the opt-in profile. */
describe('DepEd lower-bound and intermediate-rounding regression cases', () => {
  const single = (raw: number) => {
    const config: GradingConfigDefinition = {
      ...makeConfig({ ww: 1, pt: 0, qa: 0 }),
      components: [{ key: 'ww', label: 'ww', assessment_mode: 'numerical', weight_percent: 100 }],
    };
    return calculateLearnerResult(config, [item('i', 'ww', 100000)], [score('i', Math.round(raw * 1000))]);
  };

  it('raw 75.995 in the table gap uses the prior lower bound and gives 85', () => {
    expect(single(75.995).final_numeric_grade).toBe(85);
  });

  it('raw 59.998 rounds to 60.00 before lookup (grade 75, PASSED)', () => {
    const result = single(59.998);
    expect(result.final_numeric_grade).toBe(75);
    expect(result.passed).toBe(true);
  });

  it('the legacy inclusive-range lookup still returns null inside a gap', () => {
    expect(applyConversionScale(75.995, bands)).toBeNull();
  });

  it('matches DepEd formulas for 20,000 random learners with arbitrary HPS', () => {
    let seed = 12345;
    const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
    const config = makeConfig({ ww: 0.2, pt: 0.6, qa: 0.2 });
    let mismatches = 0;

    for (let t = 0; t < 20000; t += 1) {
      const wwH = 10 + Math.floor(rnd() * 91);
      const ptH = 20 + Math.floor(rnd() * 281);
      const qaH = 20 + Math.floor(rnd() * 81);
      const pick = (h: number) => (rnd() < 0.15 ? Math.round(rnd() * h * 2) / 2 : Math.round(rnd() * h));
      const ww = pick(wwH);
      const pt = pick(ptH);
      const qa = pick(qaH);

      const result = calculateLearnerResult(
        config,
        [item('ww0', 'ww', wwH), item('pt0', 'pt', ptH), item('qa0', 'qa', qaH)],
        [score('ww0', ww), score('pt0', pt), score('qa0', qa)],
      );
      if (result.final_numeric_grade !== depedReference(ww, wwH, pt, ptH, qa, qaH).grade) mismatches += 1;
    }

    expect(mismatches).toBe(0);
  });
});
