import { describe, expect, it } from 'vitest';

import { normalizeFoodQuery } from '@/lib/nutrition/normalizeFoodQuery';
import { brandLexicon, detectBrands } from '@/lib/nutrition/trust/brandLexicon';
import { brandConflict, checkIdentity } from '@/lib/nutrition/trust/identityGate';

const names = (text: string) => detectBrands(text).map((entry) => entry.canonical);

it.each([
  ['m&ms', 'mms', "M&M's"],
  ["m & m's", 'mms', "M&M's"],
  ['m and ms', 'mms', "M&M's"],
  ['pay day bar', 'payday', 'Payday'],
  ['reeses cups', 'reeses', "Reese's"],
  ['bk whopper', 'burger king', 'Burger King'],
  ['starbux pink drink', 'starbucks', 'Starbucks'],
  ['sbux frapp', 'frappuccino', 'Starbucks'],
  ['tacobell crunchwrap', 'taco bell', 'Taco Bell'],
  ['chikfila nugs', 'nuggets', 'Chick-fil-A'],
  ['dq blizzard', 'dairy queen', 'Dairy Queen'],
  ['kk glazed donut', 'krispy kreme', 'Krispy Kreme'],
  ['hashbrown mcdonalds', 'hash brown', "McDonald's"],
  ['oj', 'orange juice', null],
  ['pbj', 'peanut butter and jelly sandwich', null],
  ['choc milk', 'chocolate milk', null],
  ['big mak', 'big mac', "McDonald's"],
  ['spagetti', 'spaghetti', null],
  ['brekfast burito', 'breakfast burrito', null],
  ['a&w root beer', 'a&w', 'A&W'],
  ['h-e-b soda', 'h e b', 'H-E-B'],
])('normalizes %s before provider lookup', (query, identity, brandHint) => {
  const result = normalizeFoodQuery(query);
  expect(result.searchText).toContain(identity);
  expect(result.brandHint).toBe(brandHint);
});

it.each(['mike', 'jack', 'kk', 'canes'])('does not assign a brand to %s alone', (query) => {
  expect(normalizeFoodQuery(query).brandHint).toBeNull();
});

it.each(brandLexicon)('passes $canonical to providers through its full name or longest alias', (brand) => {
  const term = brand.matchCanonical === false
    ? brand.aliases.reduce((longest, alias) => alias.length > longest.length ? alias : longest, '')
    : brand.canonical;
  expect(normalizeFoodQuery(term).brandHint).toBe(brand.canonical);
});

it('uses declared brand provenance and recognizes a named Fairlife product line', () => {
  expect(brandConflict('Peter Pan peanut butter', {
    name: 'Peter Pan creamy peanut butter', brand: 'Jif',
  }).kind).toBe('different');
  expect(brandConflict('Core Power Elite', {
    name: 'Fairlife Core Power Elite 42 g Protein Shake', brand: 'Fairlife',
  }).kind).toBe('match');
});

describe('brand detection is whole words only', () => {
  it.each([
    ['mike and ikes', ['Mike and Ike']],
    ['jersey mikes turkey sub', ["Jersey Mike's"]],
    ['mikes hard lemonade', ["Mike's Hard Lemonade"]],
    ['cracker jack', ['Cracker Jack']],
    ['cracker barrel pancakes', ['Cracker Barrel']],
    ['jack in the box tacos', ['Jack in the Box']],
    ['in n out double double', ['In-N-Out']],
    ['chikfila nugs', ['Chick-fil-A']],
    ['papa murphys pizza', ["Papa Murphy's"]],
    ['prime hydration drink', ['Prime']],
    ['white claw', ['White Claw']],
    ['one bar birthday cake', ['ONE']],
  ])('%s', (text, expected) => {
    expect(names(text)).toEqual(expected);
  });

  it.each(['mike', 'jack', 'white bread', 'prime rib', 'ghost pepper wings', 'chipotle mayo', 'candy canes', 'monster cookie', 'kind of hungry', 'one bar of chocolate'])(
    'finds no brand in "%s"',
    (text) => {
      expect(names(text)).toEqual([]);
    },
  );
});

describe('checkIdentity', () => {
  it.each([
    ['mike and ikes', "Jersey Mike's Turkey Sub Regular", "Jersey Mike's"],
    ['cracker jack', 'Goldfish Crackers', 'Goldfish'],
    ['papa murphys pizza', 'Pepperoni Pizza', "Papa John's"],
    ['owyn protein shake', 'Core Power 26g Protein Shake', 'Fairlife'],
    ['in n out double double', 'Double Cheeseburger', "McDonald's"],
    ['peter pan peanut butter', 'Jif Creamy Peanut Butter', 'Jif'],
  ])('%s vs %s is a brand conflict', (query, recordName, recordBrand) => {
    const check = checkIdentity({ query, recordName, recordBrand });
    expect(check.verdict).toBe('conflict');
    expect(check.violations.map((violation) => violation.code)).toContain('BRAND');
  });

  it('a rewrite cannot vouch for a record the typed text rules out', () => {
    expect(checkIdentity({ query: 'peter pan peanut butter', resolvedQuery: 'peanut butter', recordName: 'Creamy Peanut Butter', recordBrand: 'Jif' }).verdict).toBe('conflict');
  });

  it('a generic record for a branded query is compatible, never exact', () => {
    expect(checkIdentity({ query: 'kind bar', recordName: 'Nutrition bar or meal replacement bar, NFS' }).verdict).not.toBe('exact');
    expect(checkIdentity({ query: 'corona beer', recordName: 'Beer' }).verdict).toBe('compatible');
  });

  it.each([
    ['michelob ultra', 'Michelob ULTRA Superior Light Beer', null],
    ['bud light', 'Bud Light Beer', 'Anheuser-Busch'],
    ['diet coke', 'Diet Coke', 'Coca-Cola'],
    ["reese's pieces", "Reese's Pieces", null],
    ['mike and ikes', 'Mike and Ike Original Fruits Chewy Candy', 'Mike and Ike'],
    ['fairlife core power elite', 'Core Power Elite 42g Protein Shake', 'Fairlife'],
  ])('%s matches %s exactly', (query, recordName, recordBrand) => {
    const check = checkIdentity({ query, recordName, recordBrand });
    expect(check.violations).toEqual([]);
    expect(check.verdict).toBe('exact');
  });

  it('still catches real variants', () => {
    expect(checkIdentity({ query: 'coke', recordName: 'Diet Coke', recordBrand: 'Coca-Cola' }).verdict).toBe('conflict');
    expect(checkIdentity({ query: 'white rice', recordName: 'Rice, white, raw' }).verdict).toBe('conflict');
  });

  it('reads USDA "skin not eaten" as a description, not "no eaten"', () => {
    const record = 'Chicken, breast, roasted, skin not eaten';
    expect(checkIdentity({ query: record, recordName: record }).verdict).toBe('exact');
    expect(checkIdentity({ query: 'chicken breast no skin', recordName: 'Chicken, breast, roasted, skin eaten' }).verdict).toBe('conflict');
  });
});

describe('baby food', () => {
  it('is a different food from baby carrots unless baby food was asked for', () => {
    expect(checkIdentity({ query: 'baby carrots', recordName: 'Baby Toddler carrots, Stage 1' }).verdict).toBe('conflict');
    expect(checkIdentity({ query: 'stage 1 carrots baby food', recordName: 'Babyfood, carrots, Stage 1' }).verdict).not.toBe('conflict');
  });
});
