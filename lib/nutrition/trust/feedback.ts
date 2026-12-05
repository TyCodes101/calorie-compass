import { createHash } from 'node:crypto';

import { learnedFoodMatchKey } from '@/lib/nutrition/learnedFoods';

/**
 * Production feedback loop: what a correction or a "wrong food" report records. Only a normalized
 * food name and bucketed numbers leave the device or the meal; never the person's message.
 */

export const reportReasons = ['wrong_food', 'wrong_calories', 'wrong_portion', 'missing_food', 'other'] as const;
export const reportPaths = ['search', 'chat', 'barcode', 'server'] as const;
export const reportLabels = ['verified', 'estimate', 'review'] as const;
export const reportRungs = [
  'user_correction', 'barcode', 'branded_exact', 'restaurant_official', 'catalog_verified',
  'usda_generic', 'provider_generic', 'ai_estimate', 'unknown',
] as const;

export type FeedbackLabel = (typeof reportLabels)[number];
export type FeedbackRung = (typeof reportRungs)[number];

/** "Chick-fil-A's Spicy Chicken Sandwiches" -> "chick fil a spicy chicken sandwich", max 80 chars. */
export function foodKey(name: string | null | undefined) {
  return learnedFoodMatchKey(name ?? '').slice(0, 80);
}

/** Calories are kept to the nearest 10 so a report can't fingerprint a meal. */
export function bucketKcal(kcal: number | null | undefined) {
  if (typeof kcal !== 'number' || !Number.isFinite(kcal) || kcal < 0) return 0;
  return Math.min(20000, Math.round(kcal / 10) * 10);
}

/** A salted hash groups repeat reports of one search without storing what was typed. */
export function queryHash(text: string, salt = process.env.FOOD_REPORT_SALT ?? 'macromesh-food-report-v1') {
  return createHash('sha256').update(`${salt}:${text.trim().toLowerCase()}`).digest('hex').slice(0, 16);
}

type SourceType = 'OFFICIAL_RESTAURANT' | 'GENERIC_REFERENCE' | 'AI_ESTIMATE' | null | undefined;

export function labelForSource(sourceType: SourceType, sourceName?: string | null): FeedbackLabel {
  if (sourceType === 'AI_ESTIMATE' || /estimate/i.test(sourceName ?? '')) return 'estimate';
  if (sourceType) return 'verified';
  return 'review';
}

export function rungForSource(sourceType: SourceType, sourceName?: string | null): FeedbackRung {
  const name = sourceName ?? '';
  if (/correction|learned/i.test(name)) return 'user_correction';
  if (/barcode/i.test(name)) return 'barcode';
  if (sourceType === 'AI_ESTIMATE' || /estimate/i.test(name)) return 'ai_estimate';
  if (sourceType === 'OFFICIAL_RESTAURANT') return 'restaurant_official';
  if (/usda|fdc/i.test(name)) return 'usda_generic';
  if (/open food facts|fatsecret|nutritionix|edamam/i.test(name)) return 'provider_generic';
  if (sourceType === 'GENERIC_REFERENCE') return 'catalog_verified';
  return 'unknown';
}

export type CorrectionItem = {
  food_name: string;
  calories: number;
  source_type?: SourceType;
  source_name?: string | null;
};

export type MealCorrectedProps = {
  kind: 'portion' | 'food' | 'delete';
  path: 'server';
  label: FeedbackLabel;
  rung: FeedbackRung;
  kcalBefore: number;
  kcalAfter: number;
  foodKeyBefore: string;
  foodKeyAfter: string;
};

/**
 * One meal_corrected event per item a person changed in a meal edit: a different food, or calories
 * moved by 10 kcal or more. Items pair by name first, then by position when the count is unchanged.
 */
export function mealCorrectionEvents(before: CorrectionItem[], after: CorrectionItem[]): MealCorrectedProps[] {
  const events: MealCorrectedProps[] = [];
  const usedBefore = new Set<number>();
  const afterKeys = new Set(after.map((item) => foodKey(item.food_name)));
  const samePositions = before.length === after.length;

  after.forEach((item, index) => {
    const key = foodKey(item.food_name);
    let previousIndex = before.findIndex((candidate, i) => !usedBefore.has(i) && foodKey(candidate.food_name) === key);
    if (previousIndex < 0 && samePositions && !usedBefore.has(index) && !afterKeys.has(foodKey(before[index]!.food_name))) previousIndex = index;
    if (previousIndex < 0) return;
    usedBefore.add(previousIndex);
    const previous = before[previousIndex]!;
    const previousKey = foodKey(previous.food_name);
    const kcalBefore = bucketKcal(previous.calories);
    const kcalAfter = bucketKcal(item.calories);
    const kind = previousKey !== key ? 'food' : Math.abs(previous.calories - item.calories) >= 10 ? 'portion' : null;
    if (!kind) return;
    events.push({
      kind,
      path: 'server',
      label: labelForSource(previous.source_type, previous.source_name),
      rung: rungForSource(previous.source_type, previous.source_name),
      kcalBefore,
      kcalAfter,
      foodKeyBefore: previousKey,
      foodKeyAfter: key,
    });
  });

  before.forEach((previous, index) => {
    if (usedBefore.has(index) || afterKeys.has(foodKey(previous.food_name))) return;
    events.push({
      kind: 'delete',
      path: 'server',
      label: labelForSource(previous.source_type, previous.source_name),
      rung: rungForSource(previous.source_type, previous.source_name),
      kcalBefore: bucketKcal(previous.calories),
      kcalAfter: 0,
      foodKeyBefore: foodKey(previous.food_name),
      foodKeyAfter: '',
    });
  });
  return events;
}
