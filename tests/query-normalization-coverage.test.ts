import { describe, expect, it } from 'vitest';

import { normalizeFoodQuery } from '@/lib/nutrition/normalizeFoodQuery';
import { correctFoodQuery } from '@/lib/nutrition/trust/foodVocabulary';

// Search coverage sweep (Dec 2026): each of these came back empty or wrong because the query never
// reached providers in a searchable form.
describe('query normalization before any provider', () => {
  it.each([
    ['choc milk', 'chocolate milk', null],
    ['oj', 'orange juice', null],
    ['pbj', 'peanut butter and jelly sandwich', null],
    ['spagetti', 'spaghetti', null],
    ['brekfast burito', 'breakfast burrito', null],
    ['big mak', 'big mac', null],
    ['chikfila nugs', 'chickfila nuggets', 'Chick-fil-A'],
    ['bk whopper', 'burger king whopper', 'Burger King'],
    ['sbux frapp', 'starbucks frappuccino', 'Starbucks'],
    ['starbux pink drink', 'starbucks pink drink', 'Starbucks'],
    ['dq blizzard', 'dairy queen blizzard', 'Dairy Queen'],
    ['pay day bar', 'payday bar', 'Payday'],
    ['cracker jacks', 'cracker jack', 'Cracker Jack'],
    ['tacobell crunchwrap', 'taco bell crunchwrap', 'Taco Bell'],
  ])('%s searches %s', (query, searchText, brand) => {
    const normalized = normalizeFoodQuery(query);
    expect(normalized.searchText).toBe(searchText);
    expect(normalized.brandHint).toBe(brand);
  });

  it.each([
    ['reeses cups', "Reese's cups"],
    ['m&ms', "M&M's"],
    ['peanut m&ms', "M&M's peanut"],
    ['raos marinara', "Rao's marinara"],
    ['marie callenders pot pie', "Marie Callender's pot pie"],
    ['mikes hard lemonade', "Mike's Hard Lemonade"],
    ['jimmy johns turkey tom', "Jimmy John's turkey tom"],
    ['famous daves ribs', "Famous Dave's ribs"],
    ['papa murphys pizza', "Papa Murphy's pizza"],
    ['in n out double double', 'In-N-Out double double'],
    ['hashbrown mcdonalds', "McDonald's hashbrown"],
    ['one bar birthday cake', 'ONE bar birthday cake'],
  ])('%s asks providers for %s', (query, providerQuery) => {
    expect(normalizeFoodQuery(query).providerQuery).toBe(providerQuery);
  });

  it('keeps a nickname as typed for providers', () => {
    expect(normalizeFoodQuery('diet coke').providerQuery).toBe('diet coke');
  });

  it('still drops a meal word that is only context', () => {
    expect(normalizeFoodQuery('2 eggs for breakfast').searchText).toBe('egg');
  });

  it.each(['mike', 'canes', 'kk', 'jack', 'mikes', 'premium'])('%s alone names no brand', (query) => {
    expect(normalizeFoodQuery(query).brandHint).toBeNull();
  });

  it.each(['elote', 'poke bowl', 'chips and queso', 'oatmeal creme pie', 'big league chew'])(
    '%s is never "corrected" into a different food or a brand',
    (query) => {
      expect(correctFoodQuery(query)).toBeNull();
    },
  );
});
