import type { MealAssistantItem } from '@/lib/ai/mealAssistantSchema';

/**
 * Toppings and spreads the person names with "with" ("pancakes with syrup", "a roll with butter") carry
 * real calories. The parser sometimes folds them into the main food and drops them. When a named topping
 * isn't covered by any logged item, it is added as its own item with a normal amount (USDA values).
 */

type Topping = {
  name: string;
  word: RegExp;
  quantity: number;
  unit: string;
  grams: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
};

const toppings: Topping[] = [
  { name: 'pancake syrup', word: /(?:maple\s+|pancake\s+)?syrup/, quantity: 2, unit: 'tbsp', grams: 40, calories: 104, protein: 0, carbs: 27, fat: 0 },
  { name: 'butter', word: /(?<!peanut |almond |apple |cookie |cocoa |shea |nut |sun |cashew )butter(?!\s*(?:milk|nut|scotch|finger|bean|cup|cream|chicken))/, quantity: 1, unit: 'tbsp', grams: 14, calories: 102, protein: 0.1, carbs: 0, fat: 11.5 },
  { name: 'cream cheese', word: /cream\s+cheese/, quantity: 2, unit: 'tbsp', grams: 29, calories: 99, protein: 1.7, carbs: 1.6, fat: 9.8 },
  { name: 'ranch dressing', word: /ranch(?:\s+dressing)?/, quantity: 2, unit: 'tbsp', grams: 30, calories: 129, protein: 0.4, carbs: 1.8, fat: 13.4 },
  { name: 'whipped cream', word: /whipped\s+cream/, quantity: 2, unit: 'tbsp', grams: 6, calories: 15, protein: 0.2, carbs: 0.8, fat: 1.3 },
];

const leadIn = /\bwith\s+(?:some\s+|a\s+little\s+|a\s+bit\s+of\s+|extra\s+|a\s+side\s+of\s+|a\s+lot\s+of\s+|lots\s+of\s+)?/g;
const negated = /\b(?:no|without|hold\s+the|minus|skip\s+the)\s+(?:\w+\s+){0,2}$/;

function nameText(item: MealAssistantItem) {
  return [item.name, ...(item.modifiers ?? [])].join(' ').toLowerCase();
}

export function findMissingNamedToppings(message: string, items: MealAssistantItem[]): MealAssistantItem[] {
  const text = message.toLowerCase();
  const added: MealAssistantItem[] = [];
  for (const topping of toppings) {
    let named = false;
    for (const match of text.matchAll(leadIn)) {
      const after = text.slice((match.index ?? 0) + match[0].length);
      if (!new RegExp(`^${topping.word.source}\\b`).test(after)) continue;
      if (negated.test(text.slice(0, match.index ?? 0))) continue;
      named = true;
      break;
    }
    if (!named) continue;
    const covered = items.some((item) => item.action !== 'remove' && new RegExp(`\\b${topping.word.source}`).test(nameText(item)));
    if (covered) continue;
    added.push({
      name: topping.name,
      brand: null,
      quantity: topping.quantity,
      unit: topping.unit,
      modifiers: [],
      action: 'add',
      estimate: { grams: topping.grams, calories: topping.calories, protein: topping.protein, carbs: topping.carbs, fat: topping.fat },
    });
  }
  return added;
}
