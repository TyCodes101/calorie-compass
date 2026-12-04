import { MENU_SCAN_LIMITS, modelDishSchema, modelMenuSchema, type ModelDish } from './types';

export class MenuParseError extends Error {
  constructor(readonly code: 'NOT_A_MENU' | 'NO_DISHES' | 'BAD_OUTPUT', message: string) {
    super(message);
  }
}

export type ParsedMenu = {
  restaurant: string | null;
  dishes: Array<ModelDish & { name: string; description: string | null; section: string | null }>;
};

function cleanText(value: string | null | undefined, max: number) {
  if (!value) return null;
  // Strip control characters and collapse whitespace; menu photos are untrusted text.
  const cleaned = value.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!cleaned) return null;
  return Array.from(cleaned).slice(0, max).join('');
}

function finite(value: number) {
  return Number.isFinite(value) && value >= 0;
}

function plausibleEstimate(estimate: NonNullable<ModelDish['estimate']>) {
  const { kcal, proteinG, carbsG, fatG } = estimate;
  if (![kcal, proteinG, carbsG, fatG].every(finite)) return false;
  if (kcal < 5 || kcal > MENU_SCAN_LIMITS.maxDishKcal) return false;
  // Macro energy should be in the same ballpark as the stated calories (alcohol and rounding aside).
  const macroKcal = proteinG * 4 + carbsG * 4 + fatG * 9;
  return macroKcal <= kcal * 1.6 + 40 && macroKcal >= kcal * 0.45 - 40;
}

const nonDishPattern = /^(?:appetizers?|entrees?|mains?|sides?|desserts?|drinks?|beverages?|menu|specials?|add[- ]ons?|kids|sauces?)$/i;

/**
 * Turns raw model JSON into a bounded, de-duplicated dish list. Anything malformed is dropped
 * rather than repaired, so a bad read can't turn into a confident-looking number.
 */
export function parseMenuModelOutput(raw: string | null | undefined): ParsedMenu {
  let json: unknown;
  try {
    json = JSON.parse(raw ?? '');
  } catch {
    throw new MenuParseError('BAD_OUTPUT', 'Could not read that menu. Try another photo.');
  }

  const parsed = modelMenuSchema.safeParse(json);
  if (!parsed.success) throw new MenuParseError('BAD_OUTPUT', 'Could not read that menu. Try another photo.');
  if (!parsed.data.isMenu) {
    throw new MenuParseError('NOT_A_MENU', "That photo doesn't look like a menu. Try a clear, straight-on shot of the dishes.");
  }

  const seen = new Set<string>();
  const dishes: ParsedMenu['dishes'] = [];
  for (const candidate of parsed.data.dishes) {
    if (dishes.length >= MENU_SCAN_LIMITS.maxDishes) break;
    const dish = modelDishSchema.safeParse(candidate);
    if (!dish.success) continue;
    const name = cleanText(dish.data.name, MENU_SCAN_LIMITS.maxDishNameChars);
    if (!name || name.length < 2 || nonDishPattern.test(name)) continue;
    const key = name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (!key || seen.has(key)) continue;
    const estimate = dish.data.estimate && plausibleEstimate(dish.data.estimate) ? dish.data.estimate : null;
    seen.add(key);
    dishes.push({
      ...dish.data,
      name,
      description: cleanText(dish.data.description, MENU_SCAN_LIMITS.maxDescriptionChars),
      section: cleanText(dish.data.section, 40),
      estimate,
    });
  }

  if (!dishes.length) {
    throw new MenuParseError('NO_DISHES', "I couldn't make out any dishes. Try moving closer so the dish names are sharp.");
  }

  return { restaurant: cleanText(parsed.data.restaurant, 60), dishes };
}
