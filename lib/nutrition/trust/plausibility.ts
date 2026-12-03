import type { ParsedFoodItem } from '@/lib/ai/types';
import { validateNutritionFacts } from '@/lib/nutrition/providers/nutritionPlausibility';
import type { FoodFailureCode, TrustViolation } from './types';

const reasonCodes: Record<string, FoodFailureCode> = {
  non_finite_nutrients: 'BASIS',
  negative_nutrients: 'BASIS',
  calorie_macro_mismatch: 'BASIS',
  energy_density_outlier: 'BASIS',
  serving_weight_invalid: 'BASIS',
  nutrient_outlier: 'BASIS',
};

export function checkPlausibility(item: ParsedFoodItem): TrustViolation[] {
  const basisWeight = item.nutrition_basis?.provider_weight_grams;
  const scaledBasisWeight = basisWeight && item.nutrition_basis?.scale_factor
    ? basisWeight * item.nutrition_basis.scale_factor
    : null;
  const result = validateNutritionFacts(item, {
    basis: 'serving',
    servingWeightGrams: scaledBasisWeight ?? item.normalizedGrams,
  });
  return result.reasons.map((reason) => ({ code: reasonCodes[reason] ?? 'BASIS', reason }));
}
