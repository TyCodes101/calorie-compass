import { describe, expect, it } from 'vitest';

import { splitLongFoodList } from '@/lib/ai/runMealAssistant';

describe('splitLongFoodList', () => {
  it('splits a long plate into small chunks and keeps compound dishes whole', () => {
    expect(splitLongFoodList(
      'thanksgiving dinner: turkey, mashed potatoes, gravy, stuffing, cranberry sauce, green bean casserole, sweet potato casserole, a dinner roll with butter, mac and cheese, and a slice of pumpkin pie',
    )).toEqual([
      'turkey, mashed potatoes, gravy',
      'stuffing, cranberry sauce, green bean casserole',
      'sweet potato casserole, a dinner roll with butter, mac and cheese',
      'a slice of pumpkin pie',
    ]);
  });

  it('leaves ordinary meals to one parse', () => {
    expect(splitLongFoodList('big mac and medium fries')).toBeNull();
    expect(splitLongFoodList('chipotle bowl with chicken, rice, beans, cheese and salsa')).toBeNull();
    expect(splitLongFoodList('eggs, toast, bacon, coffee, orange juice')).toBeNull();
  });

  it('does not drop text before a long colon phrase', () => {
    expect(splitLongFoodList('note: a, b, c, d, e, f')).toEqual(['a, b, c', 'd, e, f']);
    expect(splitLongFoodList('turkey, ham: a, b, c, d, e')).toEqual(['turkey, ham: a, b', 'c, d, e']);
  });
});
