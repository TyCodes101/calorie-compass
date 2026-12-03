import type { ParsedFoodItem } from '@/lib/ai/types';
import { validateNutritionFacts } from '@/lib/nutrition/providers/nutritionPlausibility';
import { foodDensityBands } from './lexicon';
import type { FoodFailureCode, TrustViolation } from './types';

const reasonCodes: Record<string, FoodFailureCode> = {
  non_finite_nutrients: 'BASIS',
  negative_nutrients: 'BASIS',
  calorie_macro_mismatch: 'BASIS',
  energy_density_outlier: 'BASIS',
  serving_weight_invalid: 'BASIS',
  nutrient_outlier: 'BASIS',
};

function servingMassGrams(item: ParsedFoodItem) {
  const basisWeight = item.nutrition_basis?.provider_weight_grams;
  return basisWeight && item.nutrition_basis?.scale_factor
    ? basisWeight * item.nutrition_basis.scale_factor
    : item.normalizedGrams ?? null;
}

function hasExplicitQuantity(text: string) {
  return /\b(?:\d+(?:\.\d+)?|half|one|two|three|four|five|six|dozen|couple)\b/.test(text.toLowerCase());
}

function addViolation(violations: TrustViolation[], reason: string): void {
  if (!violations.some((violation) => violation.reason === reason)) violations.push({ code: 'BASIS', reason });
}

export function checkPlausibility(item: ParsedFoodItem, userText = ''): TrustViolation[] {
  const violations: TrustViolation[] = [];
  const sourceText = `${userText} ${item.food_name} ${item.original_user_text ?? ''}`.toLowerCase();
  const massGrams = servingMassGrams(item);
  const result = validateNutritionFacts(item, {
    basis: 'serving',
    servingWeightGrams: massGrams,
  });
  for (const reason of result.reasons) violations.push({ code: reasonCodes[reason] ?? 'BASIS', reason });

  const calories = Number(item.calories);
  const protein = Number(item.protein);
  const carbs = Number(item.carbs);
  const fat = Number(item.fat);
  const macroCalories = protein * 4 + carbs * 4 + fat * 9;
  const alcohol = /\b(?:beer|wine|vodka|whiskey|whisky|rum|gin|tequila|cocktail|hard seltzer)\b/.test(sourceText);
  const ketoSlack = /\b(?:keto|low carb|low-carb|protein bar|sugar alcohol)\b/.test(sourceText) ? 1.25 : 1;
  const atwaterTolerance = Math.max(20, calories * 0.2) * ketoSlack;
  // The item contract has no alcohol-grams field. For named alcoholic drinks the unaccounted energy may be alcohol (7 kcal/g).
  if (!alcohol && Number.isFinite(calories) && Math.abs(calories - macroCalories) > atwaterTolerance) {
    addViolation(violations, 'atwater_mismatch');
  }

  if (massGrams !== null && Number.isFinite(massGrams) && massGrams > 0) {
    if (protein + carbs + fat > massGrams + 1) addViolation(violations, 'macros_exceed_portion_mass');
    const band = foodDensityBands.find(({ pattern }) => pattern.test(sourceText));
    if (band) {
      const density = calories / massGrams * 100;
      if (density < band.min || density > band.max) addViolation(violations, `density_out_of_band:${band.name}`);
    }
    if (/\b(?:egg|eggs)\b/.test(sourceText) && /\b(?:egg|eggs)\b/.test(item.unit)) {
      const perEggMass = massGrams / Math.max(Number(item.quantity), 1);
      if (perEggMass < 40 || perEggMass > 70) addViolation(violations, 'egg_mass_out_of_range');
    }
    if (/\bbowl\b/.test(sourceText) && (massGrams < 150 || massGrams > 750)) addViolation(violations, 'bowl_mass_out_of_range');
    if (/\bplate\b/.test(sourceText) && (massGrams < 200 || massGrams > 900)) addViolation(violations, 'plate_mass_out_of_range');
  }

  if (item.nutrition_basis?.scale_factor !== undefined
    && (item.nutrition_basis.scale_factor < 0.05 || item.nutrition_basis.scale_factor > 20)) {
    addViolation(violations, 'scale_factor_out_of_range');
  }
  const dietIdentity = /\b(?:diet|zero|sugar free|sugar-free)\b.{0,24}\b(?:soda|cola|drink|gatorade|red bull)\b|\b(?:black coffee|plain tea|unsweetened tea)\b/.test(sourceText);
  const factor = item.nutrition_basis?.scale_factor ?? 1;
  if (dietIdentity && calories / Math.max(factor, 0.01) > 15) addViolation(violations, 'diet_drink_calorie_outlier');
  if (calories > 1_500 && !hasExplicitQuantity(userText || item.original_user_text || '')) addViolation(violations, 'single_item_energy_outlier');
  return [...new Map(violations.map((violation) => [violation.reason, violation])).values()];
}
