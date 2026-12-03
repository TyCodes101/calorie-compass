import type { NutritionLookupInput } from '@/lib/nutrition/types';
import { buildNutritionIntent } from '@/lib/nutrition/accuracyEngine';
import { normalizeFoodQuery } from '@/lib/nutrition/normalizeFoodQuery';
import type { FoodIntentSpec } from './types';

const modifierWords = /\b(?:no|without|hold|extra|double|light|lite|with|on the side|unsweetened|sweetened|plain|grilled|fried|baked|boiled|raw|cooked|roasted|steamed|skinless|skin on)\b/gi;

export function buildFoodIntentSpec(text: string): FoodIntentSpec {
  const normalizedQuery = normalizeFoodQuery(text);
  const intent = buildNutritionIntent({ text, mealType: 'lunch' } satisfies NutritionLookupInput, normalizedQuery);
  const stripped = normalizedQuery.searchText
    .replace(modifierWords, ' ')
    .replace(/\b(?:\d+(?:\.\d+)?|half|one|two|three|four|five|six|a|an)\b/g, ' ')
    .replace(/\b(?:g|grams?|oz|ounces?|ml|cups?|tbsp|tablespoons?|tsp|teaspoons?|pieces?|slices?)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const headFood = stripped.split(' ').filter(Boolean).at(-1) ?? null;
  return {
    rawText: text,
    normalizedText: normalizedQuery.normalizedText,
    headFood,
    brand: intent.brandIntent,
    restaurant: intent.restaurantIntent,
    quantity: normalizedQuery.quantity,
    unit: normalizedQuery.quantityUnit ?? normalizedQuery.unitHint,
    modifiers: normalizedQuery.requestedModifiers,
  };
}
