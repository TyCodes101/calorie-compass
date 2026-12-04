import type { FitLabel, MacroBudget, MenuDish, RankedDish } from './types';

function clamp(value: number, min = 0, max = 1) {
  return Math.min(max, Math.max(min, value));
}

/** What is left today. Negative values become zero: being over doesn't create "negative room". */
export function remainingBudget(goals: MacroBudget | null | undefined, eaten: Partial<MacroBudget> | null | undefined): MacroBudget | null {
  if (!goals || !(goals.calories > 0)) return null;
  return {
    calories: Math.max(0, Math.round(goals.calories - (eaten?.calories ?? 0))),
    protein: Math.max(0, Math.round(goals.protein - (eaten?.protein ?? 0))),
    carbs: Math.max(0, Math.round(goals.carbs - (eaten?.carbs ?? 0))),
    fat: Math.max(0, Math.round(goals.fat - (eaten?.fat ?? 0))),
  };
}

function calorieScore(dish: MenuDish, remaining: MacroBudget) {
  if (remaining.calories <= 0) return 0;
  const ratio = dish.calories / remaining.calories;
  // The top of an estimate's range matters too: a "fits" dish that might be 30% bigger is a weaker fit.
  const highRatio = dish.caloriesHigh / remaining.calories;
  if (ratio <= 0.85) return highRatio <= 1 ? 1 : 0.85;
  if (ratio <= 1) return 0.7;
  if (ratio <= 1.15) return 0.35;
  return clamp(0.3 - (ratio - 1.15));
}

function proteinScore(dish: MenuDish, remaining: MacroBudget) {
  const density = dish.calories > 0 ? (dish.protein * 4) / dish.calories : 0; // share of energy from protein
  const coverage = remaining.protein > 0 ? clamp(dish.protein / remaining.protein) : 0.5;
  return remaining.protein > 0 ? 0.6 * clamp(density / 0.35) + 0.4 * coverage : clamp(density / 0.35);
}

function macroOverflowPenalty(dish: MenuDish, remaining: MacroBudget) {
  const over = (value: number, room: number) => (value > room ? clamp((value - room) / Math.max(room, 20)) : 0);
  return (over(dish.carbs, remaining.carbs) + over(dish.fat, remaining.fat)) / 2;
}

function fitFor(dish: MenuDish, remaining: MacroBudget): FitLabel {
  if (dish.calories > remaining.calories) return 'over';
  if (dish.caloriesHigh > remaining.calories || dish.calories > remaining.calories * 0.85) return 'tight';
  const density = dish.calories > 0 ? (dish.protein * 4) / dish.calories : 0;
  return density >= 0.25 || dish.protein >= Math.min(30, remaining.protein) ? 'great' : 'good';
}

const fitLabels: Record<FitLabel, string> = {
  great: 'Great fit',
  good: 'Fits your day',
  tight: 'Tight fit',
  over: 'Over budget',
  unknown: 'Not ranked by budget',
};

function reasonFor(dish: MenuDish, remaining: MacroBudget, fit: FitLabel) {
  const about = dish.source === 'estimate' ? 'about ' : '';
  if (fit === 'over') {
    const over = Math.round((dish.calories - remaining.calories) / 10) * 10;
    return remaining.calories <= 0
      ? "You've reached today's calories"
      : `${about}${over} cal over what's left today`;
  }
  const spare = Math.round((remaining.calories - dish.calories) / 10) * 10;
  const proteinPart = dish.protein >= 20 ? ` and ${about}${dish.protein} g protein` : '';
  if (fit === 'tight') return `Uses most of your ${remaining.calories} cal left${proteinPart}`;
  return `Leaves ${about}${spare} cal${proteinPart}`;
}

/**
 * Ranks dishes by how well they fit what's left today: calories first, then protein, with a
 * nudge against dishes that blow past remaining carbs or fat. Without a budget, it falls back
 * to protein per calorie and says so rather than pretending to know the user's targets.
 */
export function rankMenuDishes(dishes: MenuDish[], remaining: MacroBudget | null): RankedDish[] {
  const scored = dishes.map((dish) => {
    if (!remaining) {
      const score = proteinScore(dish, { calories: 0, protein: 0, carbs: 0, fat: 0 });
      return {
        ...dish,
        score: Math.round(score * 1000) / 1000,
        fit: 'unknown' as const,
        fitLabel: fitLabels.unknown,
        reason: dish.protein >= 20 ? `${dish.source === 'estimate' ? 'About ' : ''}${dish.protein} g protein` : 'Set a calorie goal to rank by fit',
      };
    }
    const confidencePenalty = dish.confidence === 'low' ? 0.04 : 0;
    const score = clamp(0.6 * calorieScore(dish, remaining) + 0.3 * proteinScore(dish, remaining) + 0.1 * (1 - macroOverflowPenalty(dish, remaining)) - confidencePenalty);
    const fit = fitFor(dish, remaining);
    return { ...dish, score: Math.round(score * 1000) / 1000, fit, fitLabel: fitLabels[fit], reason: reasonFor(dish, remaining, fit) };
  });

  return scored
    .sort((left, right) => right.score - left.score || left.calories - right.calories || left.name.localeCompare(right.name))
    .map((dish, index) => ({ ...dish, rank: index + 1 }));
}
