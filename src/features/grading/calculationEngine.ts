import type {
  AssessmentItemInput,
  CompetencyRating,
  ComponentComputationDetail,
  ComputedLearnerResult,
  ConversionScaleBand,
  GradingConfigDefinition,
  LearnerScoreInput,
  ReproducibleGradeSnapshot,
  RoundingMode,
} from './calculationTypes';

export const ENGINE_VERSION = '1.2.0-versioned-profiles';

/**
 * Versioned formula profile transcribed from the supplied DepEd 2024-25 Grade 10 TLE ECR.
 * It is opt-in: existing configs without this exact profile keep prior calculation semantics.
 * Do not edit this definition in place; introduce a new profile version for changed rules.
 */
export const DEPD_TLE_2024_25_PROFILE = Object.freeze({
  id: 'deped-k12-tle-2024-25',
  version: 1,
  intermediateDecimals: 2,
  lookup: 'lower_bound' as const,
});

function usesDepedTle2024Profile(config: GradingConfigDefinition): boolean {
  return config.calculation_profile?.id === DEPD_TLE_2024_25_PROFILE.id
    && config.calculation_profile.version === DEPD_TLE_2024_25_PROFILE.version;
}

// Band boundaries are compared as whole millionths so binary floating point cannot
// turn an exact 0.01 step (for example 66.39 -> 66.4) into a false gap.
const toBandUnits = (value: number): number => Math.round(value * 1_000_000);
const MAX_ADJACENT_STEP_UNITS = toBandUnits(0.01);

const EMPTY_COMPETENCY_COUNTS = (): Record<CompetencyRating, number> => ({
  beginning: 0,
  developing: 0,
  proficient: 0,
  advanced: 0,
  not_observed: 0,
});

/**
 * Deterministic rounding helper avoiding floating-point drift (e.g., 89.499999999).
 */
export function applyRounding(value: number, mode: RoundingMode, decimals = 0): number {
  if (!Number.isFinite(value)) return value;
  const factor = Math.pow(10, Math.max(0, Math.min(6, Math.trunc(decimals))));
  const scaled = Number((value * factor).toPrecision(12));

  let rounded: number;
  switch (mode) {
    case 'none':
      return Number(value.toFixed(6));
    case 'floor':
      rounded = Math.floor(scaled);
      break;
    case 'ceil':
      rounded = Math.ceil(scaled);
      break;
    case 'half_even': {
      const floorVal = Math.floor(scaled);
      const frac = scaled - floorVal;
      if (Math.abs(frac - 0.5) < 1e-9) {
        rounded = floorVal % 2 === 0 ? floorVal : floorVal + 1;
      } else {
        rounded = Math.round(scaled);
      }
      break;
    }
    case 'half_up':
    default:
      rounded = Math.floor(scaled + 0.5 + 1e-12);
      break;
  }

  return rounded / factor;
}

/**
 * Applies a school-configured conversion / transmutation scale table.
 * Returns null if the raw score falls outside every configured band.
 */
export function applyConversionScale(
  rawScore: number,
  scale: ConversionScaleBand[],
  lookup: 'inclusive_range' | 'lower_bound' = 'inclusive_range',
): { value: number; descriptor: string | null } | null {
  if (scale.length === 0) {
    return { value: rawScore, descriptor: null };
  }

  if (lookup === 'lower_bound') {
    if (rawScore > 100 + 1e-9) return null;
    const eligible = scale
      .filter((band) => rawScore >= band.min_raw - 1e-9)
      .sort((a, b) => a.min_raw - b.min_raw);
    const band = eligible[eligible.length - 1];
    return band ? { value: band.converted_value, descriptor: band.descriptor ?? null } : null;
  }

  for (const band of scale) {
    if (rawScore >= band.min_raw - 1e-9 && rawScore <= band.max_raw + 1e-9) {
      return {
        value: band.converted_value,
        descriptor: band.descriptor ?? null,
      };
    }
  }

  return null;
}

/**
 * Deterministic canonical fingerprint (FNV-1a 64-bit hex pair) so browser and Node
 * produce the exact same fingerprint for identical input snapshots.
 */
export function computeSnapshotFingerprint(snapshot: ReproducibleGradeSnapshot): string {
  const canonical = JSON.stringify(snapshot, (_key, val: unknown) => {
    if (val && typeof val === 'object' && !Array.isArray(val)) {
      const sorted: Record<string, unknown> = {};
      for (const k of Object.keys(val as Record<string, unknown>).sort()) {
        sorted[k] = (val as Record<string, unknown>)[k];
      }
      return sorted;
    }
    return val;
  });

  let h1 = 0xdeadbeef ^ canonical.length;
  let h2 = 0x41c6ce57 ^ canonical.length;
  for (let i = 0; i < canonical.length; i += 1) {
    const ch = canonical.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${(h2 >>> 0).toString(16).padStart(8, '0')}${(h1 >>> 0).toString(16).padStart(8, '0')}`;
}

export function validateConfigWeights(config: GradingConfigDefinition): string[] {
  const errors: string[] = [];
  if (!config || !Array.isArray(config.components) || config.components.length === 0) {
    return ['Configuration must define at least one grading component.'];
  }
  if (!['numerical', 'descriptive', 'rubric', 'competency', 'hybrid'].includes(config.assessment_approach)) {
    errors.push('Configuration has an unsupported assessment approach.');
  }
  if (!['zero', 'exclude', 'incomplete'].includes(config.missing_score_policy)) {
    errors.push('Configuration has an unsupported missing-score policy.');
  }
  if (!['none', 'half_up', 'half_even', 'floor', 'ceil'].includes(config.rounding_mode)) {
    errors.push('Configuration has an unsupported rounding rule.');
  }
  if (!Number.isInteger(config.rounding_decimals) || config.rounding_decimals < 0 || config.rounding_decimals > 6) {
    errors.push('Rounding decimals must be an integer from 0 to 6.');
  }
  if (config.passing_threshold !== null
    && (!Number.isFinite(config.passing_threshold) || config.passing_threshold < 0 || config.passing_threshold > 100)) {
    errors.push('Passing threshold must be between 0 and 100, or null.');
  }

  const keys = new Set<string>();
  for (const component of config.components) {
    if (!component || typeof component.key !== 'string' || !component.key.trim()) {
      errors.push('Every grading component must have a non-empty unique key.');
      continue;
    }
    if (keys.has(component.key)) errors.push(`Duplicate grading component key "${component.key}".`);
    keys.add(component.key);
    if (typeof component.label !== 'string' || !component.label.trim()) {
      errors.push(`Component "${component.key}" must have a label.`);
    }
    if (!['numerical', 'descriptive', 'rubric', 'competency'].includes(component.assessment_mode)) {
      errors.push(`Component "${component.key}" has an unsupported assessment mode.`);
    }
    if (!Number.isFinite(component.weight_percent) || component.weight_percent < 0 || component.weight_percent > 100) {
      errors.push(`Component "${component.key}" must have a weight from 0 to 100.`);
    }
    if (component.max_score !== undefined
      && (!Number.isFinite(component.max_score) || component.max_score <= 0)) {
      errors.push(`Component "${component.key}" has an invalid maximum score.`);
    }
    if (component.assessment_mode === 'rubric') {
      const levels = component.rubric_levels ?? [];
      const levelKeys = new Set<string>();
      if (levels.length === 0) errors.push(`Rubric component "${component.label}" must define rubric levels.`);
      for (const level of levels) {
        if (!level.level_key || levelKeys.has(level.level_key)
          || !Number.isFinite(level.points) || level.points < 0) {
          errors.push(`Rubric component "${component.label}" has an invalid or duplicate rubric level.`);
        }
        levelKeys.add(level.level_key);
      }
    }
  }

  const weightedComponents = config.components.filter(
    (c) => c.assessment_mode === 'numerical' || c.assessment_mode === 'rubric',
  );
  if (weightedComponents.length > 0) {
    const totalWeight = weightedComponents.reduce((sum, c) => sum + c.weight_percent, 0);
    if (Math.abs(totalWeight - 100) > 0.01) {
      errors.push(`Weighted components must sum to 100% (currently ${totalWeight.toFixed(2)}%).`);
    }
  }

  const profileEnabled = usesDepedTle2024Profile(config);
  if (config.calculation_profile && !profileEnabled) {
    errors.push('The selected calculation profile is not supported by this engine version.');
  }

  const bands = Array.isArray(config.conversion_scale) ? [...config.conversion_scale] : [];
  if (!Array.isArray(config.conversion_scale)) {
    errors.push('Conversion scale must be an array.');
  }
  if (profileEnabled && Array.isArray(config.conversion_scale) && config.conversion_scale.length === 0) {
    errors.push('The selected DepEd TLE profile requires a conversion table.');
  }
  for (const band of bands) {
    if (!Number.isFinite(band.min_raw) || !Number.isFinite(band.max_raw)
      || !Number.isFinite(band.converted_value)
      || band.min_raw < 0 || band.max_raw > 100
      || band.max_raw < band.min_raw) {
      errors.push(`Invalid conversion band: ${band.min_raw}–${band.max_raw}.`);
    }
  }
  bands.sort((a, b) => a.min_raw - b.min_raw);
  for (let index = 1; index < bands.length; index += 1) {
    const invalidOrder = profileEnabled
      ? toBandUnits(bands[index].min_raw) <= toBandUnits(bands[index - 1].min_raw)
      : toBandUnits(bands[index].min_raw) <= toBandUnits(bands[index - 1].max_raw);
    if (invalidOrder) {
      errors.push(profileEnabled
        ? 'Lower-bound conversion entries must have unique, increasing minimum values.'
        : 'Conversion scale bands must not overlap.');
      break;
    }
  }
  if (bands.length > 0) {
    if (bands[0].min_raw > 0 || (!profileEnabled && bands[bands.length - 1].max_raw < 100)) {
      errors.push('A configured conversion scale must cover the full raw-score range from 0 to 100.');
    }
    if (!profileEnabled) {
      for (let index = 1; index < bands.length; index += 1) {
        if (toBandUnits(bands[index].min_raw) - toBandUnits(bands[index - 1].max_raw) > MAX_ADJACENT_STEP_UNITS) {
          errors.push('A configured conversion scale must not contain gaps.');
          break;
        }
      }
    }
  }

  return errors;
}

function summarizeCompetencyStatus(counts: Record<CompetencyRating, number>): string | null {
  const observed =
    counts.beginning + counts.developing + counts.proficient + counts.advanced;
  if (observed === 0) {
    return counts.not_observed > 0 ? 'Not Yet Observed' : null;
  }
  const proficientOrHigher = counts.proficient + counts.advanced;
  const ratio = proficientOrHigher / observed;
  if (ratio >= 0.85 && counts.beginning === 0) return 'Consistent Mastery';
  if (ratio >= 0.65) return 'Proficient';
  if (counts.developing + proficientOrHigher >= observed * 0.65) return 'Developing';
  return 'Needs Targeted Support';
}

export function calculateLearnerResult(
  config: GradingConfigDefinition,
  items: AssessmentItemInput[],
  scores: LearnerScoreInput[],
): ComputedLearnerResult {
  const validationErrors: string[] = [...validateConfigWeights(config)];
  const profileEnabled = usesDepedTle2024Profile(config);
  const warnings: string[] = [];

  const scoreByItem = new Map<string, LearnerScoreInput>();
  const knownItemIds = new Set(items.map((item) => item.item_id));
  if (knownItemIds.size !== items.length) {
    validationErrors.push('Assessment item IDs must be unique.');
  }
  const seenScoreIds = new Set<string>();
  for (const score of scores) {
    if (!knownItemIds.has(score.item_id)) {
      validationErrors.push(`Score references unknown assessment item "${score.item_id}".`);
      continue;
    }
    if (seenScoreIds.has(score.item_id)) {
      validationErrors.push(`Duplicate score record for assessment item "${score.item_id}".`);
      continue;
    }
    seenScoreIds.add(score.item_id);
    scoreByItem.set(score.item_id, score);
  }

  const componentDetails: ComponentComputationDetail[] = [];
  let hasIncomplete = false;
  let weightedSum = 0;
  let activeWeightSum = 0;
  const aggregateCompetencies = EMPTY_COMPETENCY_COUNTS();
  const allDescriptiveNotes: string[] = [];

  for (const component of config.components) {
    const componentItems = items.filter((item) => item.component_key === component.key);
    if (
      (component.assessment_mode === 'numerical' || component.assessment_mode === 'rubric')
      && componentItems.length === 0
    ) {
      validationErrors.push(`Weighted component "${component.label}" has no active assessment items.`);
    }
    let rawTotal = 0;
    let maxTotal = 0;
    let missingCount = 0;
    let excusedCount = 0;
    let exemptCount = 0;
    const descriptiveNotes: string[] = [];
    const compCounts = EMPTY_COMPETENCY_COUNTS();

    for (const item of componentItems) {
      const score = scoreByItem.get(item.item_id);
      const status = score?.status ?? 'missing';

      if (status === 'excused') {
        excusedCount += 1;
        continue;
      }
      if (status === 'exempt') {
        exemptCount += 1;
        continue;
      }

      if (item.assessment_mode === 'numerical') {
        const itemMax = item.max_score ?? component.max_score ?? 0;
        if (itemMax <= 0) {
          validationErrors.push(`Assessment "${item.title}" has invalid max score.`);
          continue;
        }

        if (status === 'missing' || score?.numeric_score === null || score?.numeric_score === undefined) {
          missingCount += 1;
          if (config.missing_score_policy === 'zero') {
            maxTotal += itemMax;
            rawTotal += 0;
          } else if (config.missing_score_policy === 'incomplete') {
            hasIncomplete = true;
          }
          // 'exclude' omits item from both numerator and denominator.
          continue;
        }

        const val = score.numeric_score;
        if (!Number.isFinite(val) || val < 0) {
          validationErrors.push(`Score for "${item.title}" cannot be negative or invalid.`);
          continue;
        }
        if (val > itemMax) {
          validationErrors.push(
            `Score (${val}) for "${item.title}" exceeds max score (${itemMax}).`,
          );
          continue;
        }

        rawTotal += val;
        maxTotal += itemMax;
      } else if (item.assessment_mode === 'rubric') {
        const levels = component.rubric_levels ?? [];
        const maxLevelPoints = levels.reduce((m, l) => Math.max(m, l.points), 0);
        if (maxLevelPoints <= 0) {
          validationErrors.push(`Rubric component "${component.label}" has no point levels defined.`);
          continue;
        }

        if (status === 'missing' || !score?.rubric_level_key) {
          missingCount += 1;
          if (config.missing_score_policy === 'zero') {
            maxTotal += maxLevelPoints;
          } else if (config.missing_score_policy === 'incomplete') {
            hasIncomplete = true;
          }
          continue;
        }

        const level = levels.find((l) => l.level_key === score.rubric_level_key);
        if (!level) {
          validationErrors.push(
            `Unknown rubric level "${score.rubric_level_key}" for "${item.title}".`,
          );
          continue;
        }

        rawTotal += level.points;
        maxTotal += maxLevelPoints;
      } else if (item.assessment_mode === 'competency') {
        if (status === 'missing' || !score?.competency_rating) {
          missingCount += 1;
          compCounts.not_observed += 1;
          aggregateCompetencies.not_observed += 1;
          if (config.missing_score_policy === 'incomplete') {
            hasIncomplete = true;
          }
          continue;
        }
        compCounts[score.competency_rating] += 1;
        aggregateCompetencies[score.competency_rating] += 1;
      } else if (item.assessment_mode === 'descriptive') {
        const note = score?.descriptive_value?.trim() ?? '';
        if (status === 'missing' || !note) {
          missingCount += 1;
          if (config.missing_score_policy === 'incomplete') {
            hasIncomplete = true;
          }
          continue;
        }
        descriptiveNotes.push(`${item.title}: ${note}`);
        allDescriptiveNotes.push(`${item.title}: ${note}`);
      }
    }

    let percentage: number | null = null;
    let weightedContribution: number | null = null;

    if (component.assessment_mode === 'numerical' || component.assessment_mode === 'rubric') {
      if (maxTotal > 0) {
        const unroundedPercentage = (rawTotal / maxTotal) * 100;
        percentage = profileEnabled
          ? applyRounding(unroundedPercentage, 'half_up', DEPD_TLE_2024_25_PROFILE.intermediateDecimals)
          : Number(unroundedPercentage.toFixed(4));
        const unroundedContribution = (percentage * component.weight_percent) / 100;
        weightedContribution = profileEnabled
          ? applyRounding(unroundedContribution, 'half_up', DEPD_TLE_2024_25_PROFILE.intermediateDecimals)
          : Number(unroundedContribution.toFixed(4));
        weightedSum += weightedContribution;
        activeWeightSum += component.weight_percent;
      } else if (componentItems.length > 0 && missingCount === 0 && (excusedCount + exemptCount) === componentItems.length) {
        warnings.push(`All items in "${component.label}" are excused or exempt; weight redistributed.`);
      } else if (componentItems.length > 0 && config.missing_score_policy === 'exclude') {
        warnings.push(`No scorable items remain in "${component.label}" after excluding missing work.`);
      }
    }

    componentDetails.push({
      component_key: component.key,
      label: component.label,
      assessment_mode: component.assessment_mode,
      raw_total:
        component.assessment_mode === 'numerical' || component.assessment_mode === 'rubric'
          ? Number(rawTotal.toFixed(4))
          : null,
      max_total:
        component.assessment_mode === 'numerical' || component.assessment_mode === 'rubric'
          ? Number(maxTotal.toFixed(4))
          : null,
      percentage,
      weighted_contribution: weightedContribution,
      weight_percent: component.weight_percent,
      missing_count: missingCount,
      excused_count: excusedCount,
      exempt_count: exemptCount,
      descriptive_notes: descriptiveNotes,
      competency_counts: compCounts,
    });
  }

  const snapshot: ReproducibleGradeSnapshot = {
    engine_version: ENGINE_VERSION,
    config,
    items,
    scores: [...scores].sort((a, b) => a.item_id.localeCompare(b.item_id)),
  };
  const snapshotFingerprint = computeSnapshotFingerprint(snapshot);

  if (validationErrors.length > 0) {
    return {
      engine_version: ENGINE_VERSION,
      config_id: config.config_id,
      config_version: config.config_version,
      status: 'invalid',
      raw_weighted_score: null,
      converted_score: null,
      final_numeric_grade: null,
      final_descriptor: null,
      passed: null,
      validation_errors: validationErrors,
      warnings,
      component_details: componentDetails,
      input_snapshot: snapshot,
      snapshot_fingerprint: snapshotFingerprint,
    };
  }

  const hasWeighted = config.components.some(
    (c) => c.assessment_mode === 'numerical' || c.assessment_mode === 'rubric',
  );

  let rawWeightedScore: number | null = null;
  let convertedScore: number | null = null;
  let finalNumericGrade: number | null = null;
  let finalDescriptor: string | null = null;
  let passed: boolean | null = null;

  if (hasWeighted && activeWeightSum > 0) {
    // Redistribute weight proportionally if a component had all items excused/exempt.
    const normalized =
      activeWeightSum < 99.99 ? (weightedSum / activeWeightSum) * 100 : weightedSum;
    rawWeightedScore = profileEnabled
      ? applyRounding(normalized, 'half_up', DEPD_TLE_2024_25_PROFILE.intermediateDecimals)
      : Number(normalized.toFixed(4));

    const converted = applyConversionScale(
      rawWeightedScore,
      config.conversion_scale,
      profileEnabled ? DEPD_TLE_2024_25_PROFILE.lookup : 'inclusive_range',
    );
    if (converted === null) {
      // Never substitute the raw score. An incomplete result is not final, so it stays
      // incomplete; a complete evidence set that cannot be converted is invalid.
      if (!hasIncomplete) {
        validationErrors.push(
          `Raw weighted score (${rawWeightedScore}) did not match any configured conversion band.`,
        );
      }
    } else {
      convertedScore = converted.value;
      finalDescriptor = converted.descriptor;
    }

    if (!hasIncomplete && convertedScore !== null) {
      finalNumericGrade = applyRounding(
        convertedScore,
        config.rounding_mode,
        config.rounding_decimals,
      );
      if (config.passing_threshold !== null) {
        passed = finalNumericGrade >= config.passing_threshold;
      }
    }
  } else if (config.assessment_approach === 'competency') {
    finalDescriptor = summarizeCompetencyStatus(aggregateCompetencies);
  } else if (config.assessment_approach === 'descriptive') {
    finalDescriptor =
      allDescriptiveNotes.length > 0
        ? `${allDescriptiveNotes.length} observation(s) recorded`
        : null;
  }

  return {
    engine_version: ENGINE_VERSION,
    config_id: config.config_id,
    config_version: config.config_version,
    status: validationErrors.length > 0 ? 'invalid' : hasIncomplete ? 'incomplete' : 'complete',
    raw_weighted_score: rawWeightedScore,
    converted_score: convertedScore,
    final_numeric_grade: finalNumericGrade,
    final_descriptor: finalDescriptor,
    passed,
    validation_errors: validationErrors,
    warnings,
    component_details: componentDetails,
    input_snapshot: snapshot,
    snapshot_fingerprint: snapshotFingerprint,
  };
}

/**
 * Re-executes the exact stored snapshot to verify historical reproducibility.
 */
export function recomputeFromSnapshot(snapshot: ReproducibleGradeSnapshot): ComputedLearnerResult {
  return calculateLearnerResult(snapshot.config, snapshot.items, snapshot.scores);
}
