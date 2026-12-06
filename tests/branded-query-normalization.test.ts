import { describe, expect, it } from 'vitest';

import { normalizeFoodQuery } from '@/lib/nutrition/normalizeFoodQuery';

// Found by the 10,000-product Open Food Facts sweep: a generic food word inside a product name
// ("peanut butter", "chips") used to replace the whole query, so "Peter Pan peanut butter" searched
// for "peanut butter" and showed Jif first.
describe('branded product names keep their brand in the search text', () => {
  it.each([
    ['Peter Pan Peanut Butter', 'peter pan peanut butter'],
    ["Stacy's Simply Naked Pita Chips", 'stacys simply naked pita chips'],
    ['Frito The Original Corn Chips', 'frito original corn chips'],
    ['Skinny Dipped Dark Chocolate Peanut Butter Cups', 'skinny dipped dark chocolate peanut butter cups'],
    ['medium mcdonalds fries', 'medium mcdonalds french fries'],
  ])('%s', (text, searchText) => {
    expect(normalizeFoodQuery(text).searchText).toBe(searchText);
  });

  it.each([
    ['peanut butter', 'peanut butter'],
    ['potato chips', 'chips'],
    ['a small bowl of popcorn', 'popcorn'],
    ['2 tbsp peanut butter', 'peanut butter'],
  ])('generic %s still canonicalizes', (text, searchText) => {
    expect(normalizeFoodQuery(text).searchText).toBe(searchText);
  });
});

it.each([
  ['100 Grand Bar', 1],
  ['2 100 Grand bars', 2],
])('keeps the product number out of the serving count for %s', (text, quantity) => {
  expect(normalizeFoodQuery(text)).toMatchObject({ searchText: '100 grand bar', quantity, unitHint: 'bar' });
});