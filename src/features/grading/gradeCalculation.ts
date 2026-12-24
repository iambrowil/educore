/**
 * Pure, deterministic grading calculations.
 *
 * No DepEd transmutation table or school policy is assumed here. Every numeric
 * rule must come from an approved configuration and be validated by its caller.
 */

export type NumericMethod = 'weighted_components' | 'total_points' | 'rubric_aggregation';
export type RoundingRule = 'none' | 'nearest_integer' | 'one_decimal' | 'two_decimals';

export interface GradeComponent {
  component_id: string;
  label: string;
  component_type: string;
  max_score: number;
  weight_percent?: number | null;
}

export interface NumericGradingDefinition {
  assessment_approach: 'numerical' | 'rubric' | 'hybrid';
  computation: {
    method: NumericMethod;
    rounding?: RoundingRule;
  };
  components: GradeComponent[];
}

export interface ComponentScore {
  component_id: string;
  earned_score: number;
}

export interface NumericGradeResult {
  kind: 'numeric';
  raw_percentage: number;
  final_percentage: number;
  rounding: RoundingRule;
  component_results: Array<{
    component_id: string;
    earned_score: number;
    max_score: number;
    percentage: number;
    weighted_contribution?: number;
  }>;
}

export interface TransmutationBand {
  raw_min: number;
  raw_max: number;
  grade: number;
}

export interface CompetencyResult {
  kind: 'competency';
  total: number;
  mastered: number;
  developing: number;
  not_yet_mastered: number;
  mastery_percentage: number;
}

export interface CompetencyEvidence {
  competency_id: string;
  status: 'mastered' | 'developing' | 'not_yet_mastered';
}

export interface DescriptiveResult {
  kind: 'descriptive';
  observations: Array<{ criterion: string; comment: string }>;
}

export type CalculationResult = NumericGradeResult | CompetencyResult | DescriptiveResult;

export class GradingCalculationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GradingCalculationError';
  }
}

function assertFiniteNumber(value: number, label: string): void {
  if (!Number.isFinite(value)) throw new GradingCalculationError(`${label} must be a finite number.`);
}

function roundValue(value: number, rule: RoundingRule): number {
  const digits = rule === 'nearest_integer' ? 0 : rule === 'one_decimal' ? 1 : rule === 'two_decimals' ? 2 : 6;
  const factor = 10 ** digits;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

function validateComponents(components: GradeComponent[]): void {
  if (!Array.isArray(components) || components.length === 0) {
    throw new GradingCalculationError('At least one grading component is required.');
  }
  const ids = new Set<string>();
  for (const component of components) {
    if (!component.component_id?.trim()) throw new GradingCalculationError('Every component needs a unique ID.');
    if (ids.has(component.component_id)) throw new GradingCalculationError(`Duplicate component ID: ${component.component_id}.`);
    ids.add(component.component_id);
    if (!component.label?.trim()) throw new GradingCalculationError(`Component ${component.component_id} needs a label.`);
    assertFiniteNumber(component.max_score, `Maximum score for ${component.label}`);
    if (component.max_score <= 0) throw new GradingCalculationError(`Maximum score for ${component.label} must be greater than zero.`);
  }
}

export function calculateNumericGrade(
  definition: NumericGradingDefinition,
  scores: ComponentScore[],
): NumericGradeResult {
  const { components, computation } = definition;
  validateComponents(components);
  if (!['numerical', 'rubric', 'hybrid'].includes(definition.assessment_approach)) {
    throw new GradingCalculationError('This configuration is not a numerical or rubric assessment.');
  }
  const method = computation?.method;
  if (!['weighted_components', 'total_points', 'rubric_aggregation'].includes(method)) {
    throw new GradingCalculationError('The computation method is not supported for numeric calculation.');
  }
  const rounding = computation.rounding ?? 'none';
  if (!['none', 'nearest_integer', 'one_decimal', 'two_decimals'].includes(rounding)) {
    throw new GradingCalculationError('Unknown rounding rule.');
  }
  if (!Array.isArray(scores)) throw new GradingCalculationError('Component scores must be provided.');
  const scoreMap = new Map<string, number>();
  for (const score of scores) {
    if (scoreMap.has(score.component_id)) throw new GradingCalculationError(`Duplicate score for component ${score.component_id}.`);
    assertFiniteNumber(score.earned_score, `Earned score for ${score.component_id}`);
    scoreMap.set(score.component_id, score.earned_score);
  }
  const expectedIds = new Set(components.map((component) => component.component_id));
  for (const id of scoreMap.keys()) {
    if (!expectedIds.has(id)) throw new GradingCalculationError(`Score supplied for unknown component ${id}.`);
  }
  for (const component of components) {
    if (!scoreMap.has(component.component_id)) throw new GradingCalculationError(`Missing score for ${component.label}.`);
    const earned = scoreMap.get(component.component_id)!;
    if (earned < 0 || earned > component.max_score) {
      throw new GradingCalculationError(`Score for ${component.label} must be between 0 and ${component.max_score}.`);
    }
  }

  const componentResults = components.map((component) => {
    const earned = scoreMap.get(component.component_id)!;
    const percentage = (earned / component.max_score) * 100;
    return {
      component_id: component.component_id,
      earned_score: earned,
      max_score: component.max_score,
      percentage,
      ...(method === 'weighted_components' || method === 'rubric_aggregation'
        ? { weighted_contribution: percentage * ((component.weight_percent ?? 0) / 100) }
        : {}),
    };
  });

  let rawPercentage: number;
  if (method === 'total_points') {
    const earnedTotal = componentResults.reduce((sum, item) => sum + item.earned_score, 0);
    const maximumTotal = componentResults.reduce((sum, item) => sum + item.max_score, 0);
    rawPercentage = (earnedTotal / maximumTotal) * 100;
  } else {
    const weights = components.map((component) => component.weight_percent);
    if (weights.some((weight) => typeof weight !== 'number' || !Number.isFinite(weight) || weight < 0 || weight > 100)) {
      throw new GradingCalculationError('Every component needs a valid weight from 0 to 100 for this calculation method.');
    }
    const totalWeight = (weights as number[]).reduce((sum, weight) => sum + weight, 0);
    if (Math.abs(totalWeight - 100) > 0.01) {
      throw new GradingCalculationError(`Component weights must total 100%; received ${totalWeight.toFixed(2)}%.`);
    }
    rawPercentage = componentResults.reduce((sum, item) => sum + (item.weighted_contribution ?? 0), 0);
  }

  return {
    kind: 'numeric',
    raw_percentage: roundValue(rawPercentage, 'two_decimals'),
    final_percentage: roundValue(rawPercentage, rounding),
    rounding,
    component_results: componentResults.map((item) => ({
      ...item,
      percentage: roundValue(item.percentage, 'two_decimals'),
      ...(item.weighted_contribution !== undefined
        ? { weighted_contribution: roundValue(item.weighted_contribution, 'two_decimals') }
        : {}),
    })),
  };
}

/** Applies only a caller-supplied, school-approved transmutation table. */
export function applyTransmutation(rawPercentage: number, bands: TransmutationBand[]): number {
  assertFiniteNumber(rawPercentage, 'Raw percentage');
  if (rawPercentage < 0 || rawPercentage > 100) {
    throw new GradingCalculationError('Raw percentage must be between 0 and 100.');
  }
  if (!Array.isArray(bands) || bands.length === 0) {
    throw new GradingCalculationError('An approved transmutation table is required.');
  }
  const sorted = [...bands].sort((a, b) => a.raw_min - b.raw_min);
  for (const band of sorted) {
    assertFiniteNumber(band.raw_min, 'Transmutation lower bound');
    assertFiniteNumber(band.raw_max, 'Transmutation upper bound');
    assertFiniteNumber(band.grade, 'Transmuted grade');
    if (band.raw_min < 0 || band.raw_max > 100 || band.raw_min > band.raw_max) {
      throw new GradingCalculationError('Transmutation bands must be valid ranges within 0–100.');
    }
  }
  for (let index = 1; index < sorted.length; index += 1) {
    if (sorted[index].raw_min <= sorted[index - 1].raw_max) {
      throw new GradingCalculationError('Transmutation bands must not overlap.');
    }
  }
  const match = sorted.find((band) => rawPercentage >= band.raw_min && rawPercentage <= band.raw_max);
  if (!match) throw new GradingCalculationError('No transmutation band covers this raw percentage.');
  return match.grade;
}

export function evaluateCompetencies(evidence: CompetencyEvidence[]): CompetencyResult {
  if (!Array.isArray(evidence) || evidence.length === 0) {
    throw new GradingCalculationError('At least one competency result is required.');
  }
  const ids = new Set<string>();
  for (const item of evidence) {
    if (!item.competency_id?.trim() || ids.has(item.competency_id)) {
      throw new GradingCalculationError('Competency IDs must be present and unique.');
    }
    ids.add(item.competency_id);
    if (!['mastered', 'developing', 'not_yet_mastered'].includes(item.status)) {
      throw new GradingCalculationError(`Invalid mastery status for ${item.competency_id}.`);
    }
  }
  const mastered = evidence.filter((item) => item.status === 'mastered').length;
  const developing = evidence.filter((item) => item.status === 'developing').length;
  const notYetMastered = evidence.filter((item) => item.status === 'not_yet_mastered').length;
  return {
    kind: 'competency',
    total: evidence.length,
    mastered,
    developing,
    not_yet_mastered: notYetMastered,
    mastery_percentage: roundValue((mastered / evidence.length) * 100, 'two_decimals'),
  };
}

export function collectDescriptiveEvidence(
  observations: Array<{ criterion: string; comment: string }>,
): DescriptiveResult {
  if (!Array.isArray(observations) || observations.length === 0) {
    throw new GradingCalculationError('At least one descriptive observation is required.');
  }
  if (observations.some((item) => !item.criterion.trim() || !item.comment.trim())) {
    throw new GradingCalculationError('Each descriptive observation needs both a criterion and a comment.');
  }
  return { kind: 'descriptive', observations: observations.map((item) => ({ ...item })) };
}
