import { describe, expect, it } from 'vitest';
import { reconcilePortionEstimate } from '@/lib/ai/openaiFoodIntelligence';

const base = { grams: 107, kcal: 285, proteinG: 12, carbsG: 34, fatG: 10 };

describe('reconcilePortionEstimate', () => {
  it('scales a total that is really one unit up to the counted portion', () => {
    const fixed = reconcilePortionEstimate({ ...base, kcalPerUnit: 285 }, 2, 'slice');
    expect(fixed.kcal).toBe(570);
    expect(fixed.grams).toBe(214);
    expect(fixed.proteinG).toBe(24);
    expect(fixed.fatG).toBe(20);
  });

  it('keeps a total that already matches the per-unit figure', () => {
    const estimate = { ...base, kcal: 560, kcalPerUnit: 285 };
    expect(reconcilePortionEstimate(estimate, 2, 'slice')).toBe(estimate);
  });

  it('leaves single units, weights and volumes alone', () => {
    const one = { ...base, kcalPerUnit: 300 };
    expect(reconcilePortionEstimate(one, 1)).toBe(one);
    const cup = { ...base, kcal: 103, kcalPerUnit: null };
    expect(reconcilePortionEstimate(cup, 0.5)).toBe(cup);
    const noField = { ...base };
    expect(reconcilePortionEstimate(noField, 3, 'taco')).toBe(noField);
  });

  it('never multiplies weights or volumes', () => {
    // A live run turned "20 oz gatorade" into 1,000 kcal by reading a per-bottle figure as per-ounce.
    const gatorade = { grams: 591, kcal: 140, proteinG: 0, carbsG: 36, fatG: 0, kcalPerUnit: 50 };
    for (const unit of ['oz', 'fl oz', 'g', 'cups', 'tbsp', 'ml', 'lb']) {
      expect(reconcilePortionEstimate(gatorade, 20, unit)).toBe(gatorade);
    }
    expect(reconcilePortionEstimate(gatorade, 20, null)).toBe(gatorade);
  });

  it('ignores implausible counts', () => {
    const many = { ...base, kcal: 10, kcalPerUnit: 5 };
    expect(reconcilePortionEstimate(many, 200, 'piece')).toBe(many);
  });
});
