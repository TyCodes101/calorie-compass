import { describe, expect, it } from 'vitest';
import type { ParsedFoodItem } from '@/lib/ai/types';
import { guardAbsurdAmount, absurdReason } from '@/lib/nutrition/trust/absurdityGuard';
import { finalizeMealResponse, finalizeFoodItem, guardAssistantAmounts } from '@/lib/nutrition/trust/finalize';

const questBase = { calories: 190, protein: 21, carbs: 22, fat: 8, fiber: 14, sugar: 1, sodium: 230 };

function item(overrides: Partial<ParsedFoodItem>): ParsedFoodItem {
  return {
    food_name: 'Quest Cookies & Cream Protein Bar', quantity: 1, unit: 'bar',
    calories: 190, protein: 21, carbs: 22, fat: 8, fiber: 14, sugar: 1, sodium: 230,
    confidence_label: 'Matched', source_type: 'GENERIC_REFERENCE', match_type: 'exact_branded', review_status: 'none',
    ...overrides,
  };
}

const blownUpQuest = item({
  quantity: 60, unit: 'bar', calories: 11_400, protein: 1260, carbs: 1320, fat: 480, fiber: 840, sugar: 60, sodium: 13_800,
  original_user_text: 'quest cookies and cream', normalizedGrams: 3600,
  nutrition_basis: { type: 'per_serving', provider_quantity: 1, provider_unit: 'bar', provider_weight_grams: 60, scale_factor: 60, base_nutrition: questBase },
});

describe('absurdity guard', () => {
  it('turns the 11,400 kcal Quest bar follow-up back into one bar, Needs Review', () => {
    const guarded = guardAbsurdAmount(blownUpQuest);
    expect(guarded.calories).toBe(190);
    expect(guarded.quantity).toBe(1);
    expect(guarded.normalizedGrams).toBe(60);
    expect(guarded.confidence_label).toBe('Needs Review');
    expect(guarded.notes).toContain(absurdReason);
  });

  it("ignores the item's own rebuilt text (\"60 bars\"): only the person's words allow an amount", () => {
    const spanned = { ...blownUpQuest, userTextSpan: '60 bars Quest Cookies & Cream Protein Bar' };
    expect(guardAbsurdAmount(spanned, 'a protein bar, quest cookies and cream').calories).toBe(190);
    expect(guardAbsurdAmount(spanned).calories).toBe(190);
  });

  it('a whole pizza stated in an earlier turn still counts when the follow-up adds a coke', () => {
    const pizza = item({ food_name: 'Large pepperoni pizza', quantity: 1, unit: 'pizza', calories: 3_300 });
    expect(guardAbsurdAmount(pizza, 'and a coke, a whole large pepperoni pizza by myself')).toBe(pizza);
  });

  it('leaves normal items untouched (same object)', () => {
    const normal = item({ original_user_text: 'quest bar' });
    expect(guardAbsurdAmount(normal, 'quest bar')).toBe(normal);
  });

  it('honors a stated whole large pizza', () => {
    const pizza = item({ food_name: 'Large pepperoni pizza', quantity: 1, unit: 'pizza', calories: 2_900 + 400, original_user_text: 'a whole large pizza by myself' });
    expect(guardAbsurdAmount(pizza, 'a whole large pizza by myself')).toBe(pizza);
  });

  it('honors a stated weight ("1.5 kg of brisket")', () => {
    const brisket = item({ food_name: 'Beef brisket', quantity: 1500, unit: 'g', calories: 3_700, normalizedGrams: 1500, original_user_text: '1.5 kg of brisket' });
    expect(guardAbsurdAmount(brisket, '1.5 kg of brisket')).toBe(brisket);
  });

  it('honors a stated big count ("10000 eggs" is left for the implausible-amount check)', () => {
    const eggs = item({ food_name: 'Egg', quantity: 10_000, unit: 'egg', calories: 780_000, original_user_text: '10000 eggs' });
    expect(guardAbsurdAmount(eggs, '10000 eggs')).toBe(eggs);
  });

  it('flags more than 24 implied servings nobody said', () => {
    const chips = item({
      food_name: 'Doritos Nacho Cheese', quantity: 30, unit: 'serving', calories: 4_200, original_user_text: 'some doritos',
      nutrition_basis: { type: 'per_serving', provider_quantity: 1, provider_unit: 'oz', provider_weight_grams: 28, scale_factor: 30, base_nutrition: { calories: 140, protein: 2, carbs: 18, fat: 7, fiber: 1, sugar: 1, sodium: 210 } },
    });
    const guarded = guardAbsurdAmount(chips);
    expect(guarded.calories).toBe(140);
    expect(guarded.unit).toBe('oz');
  });

  it('without a record basis, falls back to one unit', () => {
    const noBasis = item({ quantity: 20, unit: 'bar', calories: 3_800, protein: 420, carbs: 440, fat: 160, original_user_text: 'a quest bar' });
    const guarded = guardAbsurdAmount(noBasis);
    expect(guarded.calories).toBe(190);
    expect(guarded.quantity).toBe(1);
  });

  it('finalizeFoodItem runs the guard on every route', () => {
    expect(finalizeFoodItem(blownUpQuest).calories).toBe(190);
  });

  it('finalizeMealResponse recomputes totals when the guard changes an amount', () => {
    const banana = item({ food_name: 'Banana', calories: 105, protein: 1.3, carbs: 27, fat: 0.4, fiber: 3.1, sugar: 14, sodium: 1, original_user_text: 'a banana' });
    const meal = finalizeMealResponse({
      needs_clarification: false, clarifying_question: null, meal_type: 'snack' as const, confidence_score: 0.9,
      items: [blownUpQuest, banana],
      totals: { calories: 11_505, protein: 1261.3, carbs: 1347, fat: 480.4, fiber: 843.1, sugar: 74, sodium: 13_801 },
    });
    expect(meal.totals.calories).toBe(295);
  });

  it('guards pending and follow-up items when the visible meal is empty', () => {
    const totals = { calories: 11_400, protein: 1260, carbs: 1320, fat: 480, fiber: 840, sugar: 60, sodium: 13_800 };
    const response = guardAssistantAmounts({
      meal: { items: [] },
      next_state: { currentMealItems: [blownUpQuest], pendingMeal: { items: [blownUpQuest], totals } },
    });
    expect(response.next_state.currentMealItems[0]?.calories).toBe(190);
    expect(response.next_state.pendingMeal.totals.calories).toBe(190);
  });

  it('guardAssistantAmounts fixes meal, pending meal and follow-up items', () => {
    const totals = { calories: 11_400, protein: 1260, carbs: 1320, fat: 480, fiber: 840, sugar: 60, sodium: 13_800 };
    const response = guardAssistantAmounts({
      meal: { items: [blownUpQuest], totals },
      next_state: { currentMealItems: [blownUpQuest], pendingMeal: { items: [blownUpQuest], totals } },
    });
    expect(response.meal.totals.calories).toBe(190);
    expect(response.next_state.currentMealItems?.[0]?.calories).toBe(190);
    expect(response.next_state.pendingMeal?.totals?.calories).toBe(190);
  });
});
