import { describe, expect, it } from 'vitest';

import type { MealAssistantItem } from '@/lib/ai/mealAssistantSchema';
import { withPlausibleCount } from '@/lib/nutrition/countSanity';

function item(name: string, quantity: number, unit: string, calories: number, brand: string | null = null): MealAssistantItem {
  return { name, quantity, unit, brand, estimate: { grams: null, calories, protein: 12, carbs: 36, fat: 10 } } as MealAssistantItem;
}

describe('counted foods keep their count', () => {
  it('scales a one-slice estimate up to the slices eaten (sweep: "3 slices of za" was 285 kcal)', () => {
    const fixed = withPlausibleCount(item('Pizza', 3, 'slice', 285));
    expect(fixed.estimate?.calories).toBe(855);
    expect(fixed.estimate?.protein).toBe(36);
  });

  it('scales branded slices too ("little caesars hot n ready 2 slices" was 320 kcal)', () => {
    expect(withPlausibleCount(item('Hot-N-Ready Pizza Slice', 2, 'slice', 320, 'Little Caesars')).estimate?.calories).toBe(640);
  });

  it('leaves totals that already cover the count alone', () => {
    expect(withPlausibleCount(item('Pizza', 2, 'slice', 570)).estimate?.calories).toBe(570);
    expect(withPlausibleCount(item('Bud Light Beer', 2, 'bottle', 206)).estimate?.calories).toBe(206);
    expect(withPlausibleCount(item('Taco', 2, 'taco', 310)).estimate?.calories).toBe(310);
  });

  it('leaves light versions, weights and single units alone', () => {
    expect(withPlausibleCount(item('Thin crust pizza', 3, 'slice', 300)).estimate?.calories).toBe(300);
    expect(withPlausibleCount(item('Pizza', 300, 'g', 285)).estimate?.calories).toBe(285);
    expect(withPlausibleCount(item('Pizza', 1, 'slice', 285)).estimate?.calories).toBe(285);
    // Eight pieces of one roll are not eight rolls, and dinner rolls aren't sushi.
    expect(withPlausibleCount(item('California Roll', 8, 'piece', 300)).estimate?.calories).toBe(300);
    expect(withPlausibleCount(item('Dinner Roll', 2, 'roll', 160)).estimate?.calories).toBe(160);
  });
});
