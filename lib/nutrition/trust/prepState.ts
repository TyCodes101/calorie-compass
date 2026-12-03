import type { ParsedFoodItem } from '@/lib/ai/types';
import { cookedDrySensitiveFoods, rawCookedSensitiveFoods } from './lexicon';
import type { FoodIntentSpec, TrustViolation } from './types';

type PrepState = 'cooked' | 'dry' | 'raw' | 'grilled' | 'fried' | 'baked' | 'boiled' | 'steamed' | 'roasted' | 'poached' | 'scrambled';

const statePatterns: Array<[PrepState, RegExp]> = [
  ['dry', /\b(?:dry|uncooked|rolled)\b/i],
  ['raw', /\braw\b/i],
  ['grilled', /\bgrilled\b/i],
  ['fried', /\bfried\b/i],
  ['baked', /\bbaked\b/i],
  ['boiled', /\bboiled\b/i],
  ['steamed', /\bsteamed\b/i],
  ['roasted', /\broasted\b/i],
  ['poached', /\bpoached\b/i],
  ['scrambled', /\bscrambled\b/i],
  ['cooked', /\b(?:cooked|prepared)\b/i],
];

const asEatenFoods = ['rice', 'pasta', 'noodles', 'oats', 'oatmeal', 'quinoa', 'couscous', 'barley', 'lentils', 'beans', 'chickpeas', 'grits', 'farro'] as const;
const packageDryMeasure = /(?:\b(?:\d+(?:\.\d+)?|\d+\s*\/\s*\d+|half(?:\s+a)?|one|two|three|four|five|six|seven|eight|nine|ten)\b|½)\s*(?:cups?|g|grams?|oz|ounces?)\b/i;
const cookedDensityBands: Array<{ food: RegExp; min: number; max: number }> = [
  { food: /\b(?:rice|pasta|noodles|oatmeal|quinoa|beans|lentils|chickpeas|grits|farro|barley)\b/i, min: 50, max: 200 },
  { food: /\b(?:chicken|beef|pork|turkey|fish|salmon|tuna|shrimp|bacon)\b/i, min: 90, max: 480 },
];
const dryDensityBand = { min: 300, max: 420 };

function normalize(text: string) {
  return text.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9%½.]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function findState(text: string): PrepState | null {
  for (const [state, pattern] of statePatterns) if (pattern.test(text)) return state;
  return null;
}

function findStateNearFood(text: string, food: string): PrepState | null {
  const normalized = normalize(text);
  const target = normalize(food);
  const index = normalized.indexOf(target);
  if (index < 0) return null;
  return findState(normalized.slice(Math.max(0, index - 36), Math.min(normalized.length, index + target.length + 36)));
}

function statesAreCompatible(requested: PrepState, candidate: PrepState) {
  if (requested === candidate) return true;
  const cookedStates: PrepState[] = ['cooked', 'grilled', 'fried', 'baked', 'boiled', 'steamed', 'roasted', 'poached', 'scrambled'];
  return requested === 'cooked' && cookedStates.includes(candidate);
}

function targetFood(spec: FoodIntentSpec, item: ParsedFoodItem) {
  if (/\b(?:rice cakes?|cup noodles|rice pudding)\b/i.test(`${spec.rawText} ${item.food_name}`)) return null;
  const candidates = [...cookedDrySensitiveFoods, ...rawCookedSensitiveFoods, spec.headFood]
    .filter((value): value is string => Boolean(value));
  const haystack = normalize(`${spec.rawText} ${item.food_name}`);
  return candidates.find((candidate) => haystack.includes(normalize(candidate))) ?? null;
}

function servingMass(item: ParsedFoodItem) {
  const basis = item.nutrition_basis;
  if (basis?.provider_weight_grams && basis.scale_factor) return basis.provider_weight_grams * basis.scale_factor;
  return item.normalizedGrams ?? null;
}

function isPreparedComposite(item: ParsedFoodItem) {
  return item.source_type === 'OFFICIAL_RESTAURANT'
    || /\b(?:bowl|burrito|taco|salad|sandwich|sub|platter|meal|combo)\b/i.test(item.food_name);
}

function inferCookedFromDensity(item: ParsedFoodItem, food: string) {
  const mass = servingMass(item);
  if (!mass || mass <= 0) return false;
  const band = cookedDensityBands.find(({ food: pattern }) => pattern.test(food));
  if (!band) return false;
  const density = Number(item.calories) / mass * 100;
  return density >= band.min && density <= band.max;
}

function inferDryFromDensity(item: ParsedFoodItem, food: string) {
  if (!cookedDrySensitiveFoods.has(normalize(food))) return false;
  const mass = servingMass(item);
  if (!mass || mass <= 0) return false;
  const density = Number(item.calories) / mass * 100;
  return density >= dryDensityBand.min && density <= dryDensityBand.max;
}

function hasPackageDryConvention(text: string, food: string) {
  if (!packageDryMeasure.test(text)) return false;
  if (/\b(?:oatmeal|porridge)\b/i.test(text)) return false;
  if (/\b(?:rolled oats|oats)\b/i.test(food)) return /\b(?:cup|g|gram)\b/i.test(text);
  return /\b(?:pasta|noodles)\b/i.test(food) && /\b(?:g|grams?|oz|ounces?)\b/i.test(text);
}

export function checkPreparation(spec: FoodIntentSpec, item: ParsedFoodItem, requestText = ''): TrustViolation[] {
  const query = normalize(spec.rawText);
  const wholeRequest = normalize(requestText);
  const candidate = normalize(item.food_name);
  const food = targetFood(spec, item);
  if (!food) return [];

  const relevantRequest = wholeRequest.includes(normalize(food)) ? wholeRequest : query;
  const requestedState = findStateNearFood(query, food) ?? findStateNearFood(relevantRequest, food);
  const candidateState = findState(candidate);
  const isOatmeal = /\b(?:oatmeal|porridge)\b/i.test(`${query} ${candidate}`);
  const isHydratedOvernightOats = /\bovernight oats\b/i.test(`${query} ${candidate}`);
  const dryCandidate = candidateState === 'dry' || /\b(?:rolled oats|dry oats|uncooked oats)\b/i.test(candidate);
  const hasPrepSignal = Boolean(requestedState);
  const violations: TrustViolation[] = [];
  const packageDryRequested = !hasPrepSignal && hasPackageDryConvention(`${query} ${relevantRequest}`, food);

  if (isOatmeal && dryCandidate) {
    return [{ code: 'PREP', reason: 'oatmeal_is_cooked_not_dry' }];
  }

  if (requestedState && candidateState && !statesAreCompatible(requestedState, candidateState)) {
    return [{ code: 'PREP', reason: `prep_conflict:${requestedState}:${candidateState}` }];
  }

  if (requestedState && !candidateState) {
    const densityConfirms = requestedState === 'dry'
      ? inferDryFromDensity(item, food)
      : requestedState === 'cooked'
        ? inferCookedFromDensity(item, food)
        : false;
    if (!densityConfirms) violations.push({ code: 'PREP', reason: `prep_state_unconfirmed:${requestedState}` });
  }

  if (packageDryRequested && (candidateState === 'cooked' || isOatmeal || inferCookedFromDensity(item, food))) {
    return [{ code: 'PREP', reason: 'prep_conflict:dry:cooked' }];
  }

  if (!hasPrepSignal && asEatenFoods.some((name) => normalize(food) === name)) {
    if (dryCandidate) {
      if (packageDryRequested) {
        violations.push({ code: 'PREP', reason: 'assumed_dry_package_measure' });
      } else {
        return [{ code: 'PREP', reason: 'dry_candidate_for_as_eaten_food' }];
      }
    } else if (packageDryRequested) {
      violations.push({ code: 'PREP', reason: 'assumed_dry_package_measure' });
    } else if (!packageDryRequested && !isOatmeal && !isHydratedOvernightOats && !candidateState && !inferCookedFromDensity(item, food) && !isPreparedComposite(item)) {
      violations.push({ code: 'PREP', reason: 'assumed_cooked_state_unconfirmed' });
    }
  }

  if (!requestedState && rawCookedSensitiveFoods.has(normalize(food))) {
    if (candidateState === 'raw') return [{ code: 'PREP', reason: 'raw_candidate_for_as_eaten_food' }];
    if (!candidateState && !inferCookedFromDensity(item, food) && !isPreparedComposite(item)) {
      violations.push({ code: 'PREP', reason: 'assumed_cooked_state_unconfirmed' });
    }
  }

  return violations;
}
