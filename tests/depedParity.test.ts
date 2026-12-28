import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { applyConversionScale, calculateLearnerResult, DEPD_TLE_2024_25_PROFILE, ENGINE_VERSION } from '../src/features/grading/calculationEngine';
import type {
  AssessmentItemInput,
  GradingConfigDefinition,
  LearnerScoreInput,
} from '../src/features/grading/calculationTypes';

/* DepEd parity cases are evaluated only with the explicitly selected versioned profile. */
describe('known gaps between EduCore and DepEd (documented, currently failing)', () => {
  const single = (raw: number) => {
    const config: GradingConfigDefinition = {
      ...makeConfig({ ww: 1, pt: 0, qa: 0 }),
      components: [{ key: 'ww', label: 'ww', assessment_mode: 'numerical', weight_percent: 100 }],
    };
    return calculateLearnerResult(config, [item('i', 'ww', 100000)], [score('i', Math.round(raw * 1000))]);
  };

  it('raw 75.995 sits between the 74.4-75.99 and 76 bands: DepEd gives 85, engine rejects it', () => {
    expect(single(75.995).final_numeric_grade).toBe(85);
  });

  it('raw 59.998 rounds to 60.00 in DepEd (grade 75, PASSED); engine rejects it', () => {
    const result = single(59.998);
    expect(result.final_numeric_grade).toBe(75);
    expect(result.passed).toBe(true);
  });

  it('the band lookup returns null inside a gap (which now makes the result invalid)', () => {
    expect(applyConversionScale(75.995, bands)).toBeNull();
  });

  it('matches DepEd formulas for 20,000 random learners with arbitrary HPS (currently ~0.4% differ)', () => {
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
