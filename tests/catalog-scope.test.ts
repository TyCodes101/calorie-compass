import { describe, expect, it } from 'vitest';
import { isChainScopedMatch } from '@/lib/nutrition/catalogScope';

import { genericQueries } from './fixtures/chain-catalog/generic-queries';

const positives = [
  ['big mac', "McDonald's", 'Big Mac'],
  ['mcdonalds fries', "McDonald's", 'French Fries'],
  ['large fries from mcdonalds', "McDonald's", 'French Fries Large'],
  ['chick fil a sandwich', 'Chick-fil-A', 'Chicken Sandwich'],
  ['cfa nuggets 12 count', 'Chick-fil-A', 'Nuggets 12 Count'],
  ['whopper', 'Burger King', 'Whopper'],
  ['baconator', "Wendy's", 'Baconator'],
  ['starbucks grande latte', 'Starbucks', 'Grande Latte'],
  ['venti caramel macchiato from starbucks', 'Starbucks', 'Caramel Macchiato Venti'],
  ['panda orange chicken', 'Panda Express', 'Orange Chicken'],
  ['subway turkey footlong', 'Subway', 'Turkey Footlong'],
  ['in n out double double', 'In-N-Out', 'Double-Double'],
  ['canes caniac combo', "Raising Cane's", 'Caniac Combo'],
  ['popeyes chicken sandwich', 'Popeyes', 'Chicken Sandwich'],
  ['white castle slider', 'White Castle', 'Slider'],
  ['dominos pepperoni', "Domino's", 'Pepperoni Pizza'],
  ['sonic cheeseburger', 'Sonic', 'Cheeseburger'],
  ['jack chicken sandwich', 'Jack in the Box', 'Chicken Sandwich'],
  ['oreo', 'Oreo', 'Chocolate Sandwich Cookies'],
  ['dorittos nacho chees', 'Doritos', 'Nacho Cheese Tortilla Chips'],
];

describe('catalog scope', () => {
  it.each(positives)('allows %s for %s %s', (query, brand, item) => {
    expect(isChainScopedMatch(query, { brand, canonicalName: `${brand} ${item}` })).toBe(true);
  });

  it.each(genericQueries)('rejects generic %s for scoped rows', (query) => {
    for (const [, brand, item] of positives) {
      expect(isChainScopedMatch(query, { brand, canonicalName: `${brand} ${item}` }), brand).toBe(false);
    }
  });

  it.each([
    ['jack', 'Jack in the Box'], ['sonic', 'Sonic'], ['culver', "Culver's"], ['wing', 'Wingstop'], ['canes', "Raising Cane's"],
    ['sonic youth', 'Sonic'], ['panda bear', 'Panda Express'], ['jack daniels', 'Jack in the Box'], ['whopper', "McDonald's"],
    ['big mac', "McDonald's"],
  ])('rejects %s for %s French Fries', (query, brand) => {
    expect(isChainScopedMatch(query, { brand, canonicalName: `${brand} French Fries` })).toBe(false);
  });

  it('counts only the matching restaurant as menu context', () => {
    const row = { brand: 'In-N-Out', canonicalName: 'In-N-Out French Fries' };
    expect(isChainScopedMatch('fries', row, 'In-N-Out')).toBe(true);
    expect(isChainScopedMatch('fries', row, "McDonald's")).toBe(false);
    expect(isChainScopedMatch('fries', { canonicalName: 'French Fries' })).toBe(true);
  });
});
