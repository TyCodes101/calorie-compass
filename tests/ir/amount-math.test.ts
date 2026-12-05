import { describe, expect, it } from 'vitest';
import { computeAmount, type AmountRecord } from '@/lib/nutrition/ir/amountMath';
import { deterministicParse } from '@/lib/nutrition/ir/deterministicParse';

// Synthetic record fixtures shaped like real rows; numbers are illustrative test values, not sourced data.
const ir = (text: string) => deterministicParse(text)[0]!;

const fries: AmountRecord = {
  kind: 'restaurant', defaultSize: 'medium',
  sizeRows: {
    small: { kcal: 230, proteinG: 3, carbsG: 31, fatG: 11, grams: 71 },
    medium: { kcal: 320, proteinG: 4, carbsG: 43, fatG: 15, grams: 111 },
    large: { kcal: 480, proteinG: 7, carbsG: 65, fatG: 23, grams: 150 },
  },
};

describe('computeAmount', () => {
  it('large fries uses the large row, small uses the small row', () => {
    expect(computeAmount(ir('large fries'), fries).nutrition.kcal).toBe(480);
    expect(computeAmount(ir('small fries'), fries).nutrition.kcal).toBe(230);
  });

  it('no size stated -> default size, with a note', () => {
    const r = computeAmount(ir('fries'), fries);
    expect(r.nutrition.kcal).toBe(320);
    expect(r.reason).toMatch(/medium/);
  });

  it('a size with no published row is Estimated, never another size', () => {
    const r = computeAmount(ir('kids fries'), fries);
    expect(r.estimated).toBe(true);
  });

  it('3 rolls -> 3 x per-roll label', () => {
    const roll: AmountRecord = { kind: 'generic', perServing: { kcal: 300, proteinG: 9, carbsG: 50, fatG: 7, servingUnit: 'roll', servingQty: 1 } };
    expect(computeAmount(ir('3 rolls'), roll).nutrition.kcal).toBe(900);
  });

  it('half a burrito -> 0.5 x the burrito', () => {
    const burrito: AmountRecord = { kind: 'restaurant', perServing: { kcal: 1000, proteinG: 50, carbsG: 110, fatG: 38, servingUnit: 'burrito', servingQty: 1 } };
    expect(computeAmount(ir('half a chipotle burrito'), burrito).nutrition.kcal).toBe(500);
  });

  const largePizza: AmountRecord = { kind: 'generic', perServing: { kcal: 300, proteinG: 13, carbsG: 34, fatG: 12, servingGrams: 107, servingUnit: 'slice', servingQty: 1 }, unitsPerWhole: 8 };

  it('a large pizza by myself -> the whole pizza', () => {
    expect(computeAmount(ir('large pizza by myself'), largePizza).nutrition.kcal).toBe(2400);
  });

  it('large pizza, ate half -> half the whole pizza (4 slices)', () => {
    expect(computeAmount(deterministicParse('a large pizza, ate half')[0]!, largePizza).nutrition.kcal).toBe(1200);
  });

  it('two pizza emoji -> 2 slices', () => {
    expect(computeAmount(ir('🍕🍕'), largePizza).nutrition.kcal).toBe(600);
  });

  it('12 oz prime rib -> 340 g on the per-100 g row', () => {
    const primeRib: AmountRecord = { kind: 'generic', per100g: { kcal: 300, proteinG: 22, carbsG: 0, fatG: 23 } };
    const r = computeAmount(ir('12 oz prime rib'), primeRib);
    expect(r.grams).toBe(340);
    expect(r.nutrition.kcal).toBe(1021);
  });

  it('20 oz gatorade -> 20/12 of a 12 fl oz label', () => {
    const gatorade: AmountRecord = { kind: 'package', perServing: { kcal: 80, proteinG: 0, carbsG: 21, fatG: 0, servingVolumeMl: 355 } };
    const r = computeAmount(ir('20 oz gatorade'), gatorade);
    expect(r.nutrition.kcal).toBe(133);
    expect(r.servings).toBeCloseTo(1.67, 2);
  });

  it('1/2 cup rice -> half the record cup portion, not 100 g', () => {
    const rice: AmountRecord = { kind: 'generic', per100g: { kcal: 130, proteinG: 2.7, carbsG: 28, fatG: 0.3 }, portions: [{ unit: 'cup', grams: 158 }] };
    const r = computeAmount(ir('1/2 cup rice'), rice);
    expect(r.grams).toBe(79);
    expect(r.nutrition.kcal).toBe(103);
  });

  it('a quarter of a watermelon -> 0.25 x the whole melon', () => {
    const melon: AmountRecord = { kind: 'generic', per100g: { kcal: 30, proteinG: 0.6, carbsG: 7.6, fatG: 0.2 }, wholeItemGrams: 4500 };
    expect(computeAmount(ir('a quarter of a watermelon'), melon).grams).toBe(1125);
  });

  it('2 slices of a per-slice label -> 2 x label', () => {
    const bread: AmountRecord = { kind: 'package', perServing: { kcal: 110, proteinG: 5, carbsG: 22, fatG: 1.5, servingUnit: 'slice', servingQty: 1, servingGrams: 45 } };
    expect(computeAmount(ir('daves killer bread 2 slices'), bread).nutrition.kcal).toBe(220);
  });

  it('a unit the record has no measure for falls back to the AI grams, Estimated', () => {
    const rice: AmountRecord = { kind: 'generic', per100g: { kcal: 130, proteinG: 2.7, carbsG: 28, fatG: 0.3 }, portions: [{ unit: 'cup', grams: 158 }] };
    const item = { ...ir('a bowl of rice'), llmPortion: { grams: 300, kcal: null } };
    const r = computeAmount(item, rice);
    expect(r.estimated).toBe(true);
    expect(r.grams).toBe(300);
  });
});
