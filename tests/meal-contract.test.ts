import { describe, expect, it } from 'vitest';
import type { ParsedFoodItem } from '@/lib/ai/types';
import { applyFieldContractToItem, irItemFor } from '@/lib/ai/mealContract';
import { deterministicParse } from '@/lib/nutrition/ir/deterministicParse';

function item(food_name: string, overrides: Partial<ParsedFoodItem> = {}): ParsedFoodItem {
  return { food_name, quantity: 1, unit: 'serving', calories: 100, protein: 5, carbs: 10, fat: 3, fiber: 0, sugar: 0, sodium: 0,
    confidence_label: 'Matched', source_type: 'GENERIC_REFERENCE', review_status: 'none', ...overrides };
}

describe('chat field contract pass', () => {
  it('greek yogurt logged as whole-milk Greek yogurt becomes Estimated with a reason', () => {
    const out = applyFieldContractToItem(item('Yogurt, Greek, whole milk, plain'), deterministicParse('greek yogurt with blueberries and granola'));
    expect(out.confidence_label).toBe('Estimated');
    expect(out.notes).toMatch(/fat level/);
  });

  it('mini snickers logged as a full Snickers bar is Needs Review', () => {
    const out = applyFieldContractToItem(item('Snickers Bar', { confidence_label: 'Verified' }), deterministicParse('a mini snickers'));
    expect(out.confidence_label).toBe('Needs Review');
  });

  it('leaves a clean match alone (same object)', () => {
    const banana = item('Banana, raw');
    expect(applyFieldContractToItem(banana, deterministicParse('a banana'))).toBe(banana);
  });

  it('never touches AI estimates or items the message does not name', () => {
    const estimate = item('Yogurt, Greek, whole milk', { source_type: 'AI_ESTIMATE', confidence_label: 'Estimated' });
    expect(applyFieldContractToItem(estimate, deterministicParse('greek yogurt'))).toBe(estimate);
    const fries = item('Small French Fries', { confidence_label: 'Verified' });
    expect(applyFieldContractToItem(fries, deterministicParse('it was a small actually'))).toBe(fries);
  });

  it('maps logged items to the right piece of a multi-item message', () => {
    const ir = deterministicParse('2 eggs and 1 slice of toast, coffee');
    expect(irItemFor(item('Egg, whole, fried'), ir)?.food?.value).toMatch(/egg/);
    expect(irItemFor(item('Bread, toasted'), ir)?.food?.value).toMatch(/toast/);
  });
});

import { applyStatedProteinLine } from '@/lib/ai/mealContract';
import { checkFields } from '@/lib/nutrition/trust/fieldContract';

describe('stated protein line', () => {
  it('names the 42 g product before lookup', () => {
    expect(applyStatedProteinLine({ name: 'Fairlife Shake', brand: null }, 'the 42 gram fairlife shake').name).toBe('Fairlife Shake 42g protein');
  });
  it('leaves items alone without a protein line, or when the name already has it', () => {
    const shake = { name: 'Fairlife Shake', brand: null };
    expect(applyStatedProteinLine(shake, 'a fairlife shake')).toBe(shake);
    const named = { name: 'Core Power 42g', brand: null };
    expect(applyStatedProteinLine(named, 'the 42 gram fairlife shake')).toBe(named);
  });
  it('150 g of chicken is a weight, not a protein line', () => {
    const chicken = { name: 'Chicken breast', brand: null };
    expect(applyStatedProteinLine(chicken, '150 g of chicken breast')).toBe(chicken);
  });
  it('the 42 g Elite record is not an added "Elite" when the protein line matches', () => {
    const r = checkFields(deterministicParse('the 42 gram fairlife shake')[0]!, { name: 'Fairlife Core Power Elite 42g Protein Shake' }, { withIdentity: false });
    expect(r.verdicts.variant).toBe('compatible');
    expect(r.verdicts.nutrientLine).toBe('match');
  });
});

import { parseSizeOnlyCorrection, withSize } from '@/lib/ai/mealContract';

describe('size-only corrections', () => {
  it.each([
    ['it was a small actually', 'small'],
    ['no, a large', 'large'],
    ['make it a medium', 'medium'],
    ['actually it was a venti', 'venti'],
  ])('%s -> %s', (text, size) => expect(parseSizeOnlyCorrection(text)).toBe(size));

  it.each(['it was a small coke', 'a large fries', 'small', 'actually make it 2', 'it was medium rare'])('%s is not a size-only correction', (text) => {
    expect(parseSizeOnlyCorrection(text)).toBeNull();
  });

  it('swaps the size word in the logged name', () => {
    expect(withSize("McDonald's Large French Fries", 'small')).toBe("small McDonald's French Fries");
    expect(withSize('French Fries', 'small')).toBe('small French Fries');
  });
});

describe('size carried on the unit', () => {
  it('small fries logged as a medium order is Needs Review', () => {
    const fries = item("McDonald's Fries", { unit: 'medium order', confidence_label: 'Verified', calories: 320 });
    expect(applyFieldContractToItem(fries, deterministicParse('small fries from mcdonalds')).confidence_label).toBe('Needs Review');
  });
  it('medium fries logged as a medium order is untouched', () => {
    const fries = item("McDonald's Fries", { unit: 'medium order', confidence_label: 'Verified', calories: 320 });
    expect(applyFieldContractToItem(fries, deterministicParse('medium fries from mcdonalds'))).toBe(fries);
  });
});

import { applyContainerCup } from '@/lib/ai/mealContract';

describe('container cups', () => {
  const yogurt = item('Yogurt, Greek, nonfat milk, plain', { unit: 'cup', calories: 145, protein: 25, carbs: 9, fat: 1, normalizedGrams: 245 });
  it('"nonfat greek yogurt cup" is a 150 g container, Estimated', () => {
    const out = applyContainerCup(yogurt, 'nonfat greek yogurt cup');
    expect(out.calories).toBe(89);
    expect(out.unit).toBe('container');
    expect(out.confidence_label).toBe('Estimated');
  });
  it('"1 cup of greek yogurt" stays a measuring cup', () => {
    expect(applyContainerCup(yogurt, '1 cup of greek yogurt')).toBe(yogurt);
  });
  it('"greek yogurt" with no cup word is untouched', () => {
    expect(applyContainerCup(yogurt, 'greek yogurt with honey')).toBe(yogurt);
  });
});

import { applyPackCount } from '@/lib/ai/mealContract';

describe('pack counts', () => {
  const base = { calories: 174, protein: 10, carbs: 12.8, fat: 9.3, fiber: 0, sugar: 0, sodium: 330 };
  const tenPacks = item("McDonald's Chicken McNuggets Lot de 4", {
    quantity: 10, unit: 'piece', calories: 1740, protein: 100, carbs: 128, fat: 93,
    nutrition_basis: { type: 'per_serving', provider_quantity: 1, provider_unit: 'serving', provider_weight_grams: 65, scale_factor: 10, base_nutrition: base },
  });
  it('10 pieces of a 4-piece pack is 2.5 packs, not 10', () => {
    expect(applyPackCount(tenPacks, deterministicParse('10 piece mcnuggets')).calories).toBe(435);
  });
  it('leaves a record already scaled per piece alone', () => {
    const perPiece = { ...tenPacks, calories: 435, nutrition_basis: { ...tenPacks.nutrition_basis!, scale_factor: 2.5 } };
    expect(applyPackCount(perPiece, deterministicParse('10 piece mcnuggets'))).toBe(perPiece);
  });
  it('needs a counted amount in the message', () => {
    expect(applyPackCount(tenPacks, deterministicParse('some mcnuggets'))).toBe(tenPacks);
  });
});
