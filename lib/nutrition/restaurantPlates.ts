import type { MealAssistantItem } from '@/lib/ai/mealAssistantSchema';

/**
 * Sit-down restaurant entrées come out much larger than a home serving, and the parser tends to log the
 * home size ("chicken fajitas, 1 serving, 600 kcal" for a sizzling restaurant plate). When the person
 * says the food came from a restaurant without naming the chain, these dishes get at least a typical
 * restaurant plate, based on the published nutrition of common US sit-down chains. A chain they name has
 * its own menu data, so it's left alone, and an estimate that's already a restaurant size is never cut.
 */

type Nutrition = { grams: number; calories: number; protein: number; carbs: number; fat: number };

type RestaurantPlate = {
  id: string;
  label: string;
  match: RegExp;
  exclude?: RegExp;
  plate: Nutrition;
};

function per(grams: number, calories: number, protein: number, carbs: number, fat: number): Nutrition {
  return { grams, calories, protein, carbs, fat };
}

// A fajita bowl, salad or wrap is a different, smaller dish than a sizzling plate with tortillas.
const fajitaNotAPlate = /\b(?:bowl|salad|wrap|seasoning|veggie|vegetable|quesadilla|burrito|taco)s?\b/;

const restaurantPlates: RestaurantPlate[] = [
  { id: 'steak-fajitas', label: 'steak fajita plate with tortillas', match: /\b(?:steak|beef|carne asada)\s+fajitas?\b/, exclude: fajitaNotAPlate, plate: per(560, 1100, 70, 72, 58) },
  { id: 'shrimp-fajitas', label: 'shrimp fajita plate with tortillas', match: /\bshrimp\s+fajitas?\b/, exclude: fajitaNotAPlate, plate: per(520, 900, 52, 72, 42) },
  { id: 'fajitas', label: 'fajita plate with tortillas', match: /\bfajitas?\b/, exclude: fajitaNotAPlate, plate: per(560, 1000, 64, 72, 48) },
  { id: 'chimichanga', label: 'chimichanga plate', match: /\bchimichangas?\b/, plate: per(450, 950, 42, 80, 50) },
  { id: 'enchiladas', label: 'enchilada plate', match: /\benchiladas?\b/, exclude: /\b(?:sauce|casserole)\b/, plate: per(500, 900, 42, 70, 48) },
  { id: 'burrito', label: 'restaurant burrito', match: /\bburritos?\b/, exclude: /\b(?:bowl|breakfast|frozen|mini)\b/, plate: per(480, 1000, 45, 110, 40) },
  { id: 'pad-thai', label: 'restaurant pad thai', match: /\bpad\s+thai\b/, plate: per(450, 950, 38, 120, 34) },
  { id: 'general-tso', label: 'General Tso’s chicken entrée', match: /\bgeneral\s+tso'?s?\b/, plate: per(450, 1100, 50, 110, 50) },
  { id: 'lo-mein', label: 'lo mein entrée', match: /\blo\s+mein\b/, plate: per(500, 900, 36, 120, 30) },
  { id: 'chicken-parm', label: 'chicken parmesan entrée with pasta', match: /\bchicken\s+parm(?:esan|igiana)?\b/, exclude: /\b(?:sandwich|sub|hero)\b/, plate: per(600, 1100, 70, 95, 45) },
  { id: 'alfredo', label: 'fettuccine Alfredo entrée', match: /\b(?:fettuccine\s+)?alfredo\b/, exclude: /\bsauce\b/, plate: per(500, 1200, 40, 100, 70) },
  { id: 'fish-and-chips', label: 'fish and chips plate', match: /\bfish\s+(?:and|&|n)\s+chips\b/, plate: per(500, 1000, 40, 95, 50) },
];

// "my local mexican place", "a thai restaurant", "takeout", "we ate out". Only says where the food came
// from; a named chain arrives as the item's brand instead.
const restaurantCue = /\b(?:restaurants?|takeout|take-out|take out|ate out|eating out|went out to eat|out to eat|dine[- ]in|sit[- ]down|taqueria|cantina|bistro|trattoria|diner|food truck|local\s+(?:\w+\s+)?(?:place|spot|joint)|(?:mexican|tex-mex|chinese|thai|italian|indian|vietnamese|korean|japanese|greek|cuban|peruvian|salvadoran|asian|fusion|seafood|steak)\s+(?:place|spot|joint))\b/;

const genericUnit = /^(?:|servings?|plates?|orders?|entrees?|entrées?|portions?|meals?|each|items?|platters?|dinners?|lunch(?:es)?)$/;

export type RestaurantPlateResult = { item: MealAssistantItem; note: string };

export function mentionsRestaurant(message: string) {
  return restaurantCue.test(message.toLowerCase());
}

/** Raises a home-sized estimate for a restaurant entrée to a typical restaurant plate. */
export function applyRestaurantPlate(item: MealAssistantItem, message: string): RestaurantPlateResult | null {
  if (item.action === 'remove' || item.brand?.trim()) return null;
  if (!mentionsRestaurant(message)) return null;
  const unit = (item.unit ?? '').trim().toLowerCase();
  if (!genericUnit.test(unit)) return null;
  const quantity = item.quantity > 0 ? item.quantity : 1;
  if (quantity > 3) return null;

  const name = [item.name, ...(item.modifiers ?? [])].join(' ').toLowerCase();
  const plate = restaurantPlates.find((entry) => entry.match.test(name) && !entry.exclude?.test(name));
  if (!plate) return null;

  const floor = plate.plate.calories * quantity;
  const current = item.estimate?.calories ?? 0;
  if (current >= floor * 0.85) return null;

  const round = (value: number) => Math.round(value * quantity * 10) / 10;
  const amount = Number.isInteger(quantity) ? quantity : Math.round(quantity * 10) / 10;
  return {
    note: `Restaurant portion: a typical ${plate.label} is about ${plate.plate.calories.toLocaleString('en-US')} kcal.`,
    item: {
      ...item,
      quantity: amount,
      unit: unit && unit !== 'each' && unit !== 'item' && unit !== 'items' ? item.unit : 'plate',
      estimate: {
        grams: Math.round(plate.plate.grams * quantity),
        calories: Math.round(floor),
        protein: round(plate.plate.protein),
        carbs: round(plate.plate.carbs),
        fat: round(plate.plate.fat),
      },
    },
  };
}
