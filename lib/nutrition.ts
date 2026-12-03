export type NutritionTotals = {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  sugar: number;
  sodium: number;
};

export type NutritionLike = Partial<NutritionTotals>;

export const zeroTotals = (): NutritionTotals => ({
  calories: 0,
  protein: 0,
  carbs: 0,
  fat: 0,
  fiber: 0,
  sugar: 0,
  sodium: 0,
});

export function nonnegativeNutritionValue(value: unknown) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric < 0) return 0;
  return numeric;
}

export function sanitizeNumber(value: unknown) {
  return Math.round(nonnegativeNutritionValue(value) * 100) / 100;
}

export function sumNutrition(items: NutritionLike[]) {
  return items.reduce<NutritionTotals>((acc, item) => ({
    calories: acc.calories + nonnegativeNutritionValue(item.calories),
    protein: acc.protein + nonnegativeNutritionValue(item.protein),
    carbs: acc.carbs + nonnegativeNutritionValue(item.carbs),
    fat: acc.fat + nonnegativeNutritionValue(item.fat),
    fiber: acc.fiber + nonnegativeNutritionValue(item.fiber),
    sugar: acc.sugar + nonnegativeNutritionValue(item.sugar),
    sodium: acc.sodium + nonnegativeNutritionValue(item.sodium),
  }), zeroTotals());
}

export function calculateRemainingCalories(consumed: number, goal: number) {
  return Math.max(0, Math.round(goal - consumed));
}

export function toProgressValue(current: number, goal: number) {
  if (!Number.isFinite(goal) || goal <= 0) return 0;
  return Math.min(100, Math.round((nonnegativeNutritionValue(current) / goal) * 100));
}
