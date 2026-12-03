import { describe, expect, it } from 'vitest';

import { normalizeFoodQuery } from '@/lib/nutrition/normalizeFoodQuery';
import { normalizeQuantityNotation } from '@/lib/nutrition/quantityText';
import { computeServingScaleFactor } from '@/lib/nutrition/scaling';
import { foodIdentityViolations } from '@/lib/nutrition/trust/identityGate';

describe('quantity notation', () => {
  it.each([
    ['1/2 cup cooked rice', 0.5, 'cup', 'cooked rice'],
    ['3/4 cup oatmeal', 0.75, 'cup', 'oatmeal'],
    ['1 1/2 cups milk', 1.5, 'cup', 'milk'],
    ['½ cup rice', 0.5, 'cup', 'rice'],
    ['1½ cups rice', 1.5, 'cup', 'rice'],
  ])('reads %s as %s %s', (text, quantity, unit, searchText) => {
    expect(normalizeFoodQuery(text)).toMatchObject({ quantity, quantityUnit: unit, searchText });
  });

  it('keeps percent and lean ratios as part of the food, not the quantity', () => {
    expect(normalizeFoodQuery('2% milk')).toMatchObject({ quantity: 1, searchText: '2 percent milk' });
    expect(normalizeFoodQuery('80/20 ground beef')).toMatchObject({ quantity: 1, searchText: '80 percent lean ground beef' });
    expect(normalizeFoodQuery('93/7 ground turkey')).toMatchObject({ quantity: 1 });
    expect(normalizeQuantityNotation('50/50 blend')).toBe('50/50 blend');
  });
});

describe('item counts against sized records', () => {
  it('scales "2 eggs" against a "1 large" record by count', () => {
    expect(computeServingScaleFactor({
      requestedQuantity: 2, requestedUnit: 'egg', providerServingQuantity: 1, providerServingUnit: 'large', providerServingWeightGrams: 50,
    })?.scaleFactor).toBe(2);
  });
});

describe('food identity gate', () => {
  it.each([
    ['egg', 'Egg salad sandwich'],
    ['apple', 'Apple pie'],
    ['ham', 'Hamburger, single patty, plain'],
    ['toast', 'French toast'],
    ['diet coke', 'Coca-Cola'],
    ['coke', 'Diet Coke'],
    ['skim milk', 'Milk, whole, 3.25%'],
    ['2% milk', 'Milk, whole, 3.25%'],
    ['whole milk', 'Milk, chocolate, whole'],
    ['1 cup rice', 'Rice, white, raw'],
    ['oatmeal', 'Oats, dry, rolled'],
    ['mango', 'Mango, dried, sweetened'],
    ['black coffee', 'Coffee with cream and sugar'],
    ['garden salad no dressing', 'Garden salad with ranch dressing'],
    ['hot dog', 'Hot dog with chili, on bun'],
    ['cheeseburger', 'Hamburger, single patty, plain'],
    ['80/20 ground beef', 'Beef, ground, 93% lean meat / 7% fat, cooked'],
    ['grilled chicken breast', 'Chicken breast, fried, breaded'],
  ])('flags %s -> %s', (query, record) => {
    expect(foodIdentityViolations(query, record).length).toBeGreaterThan(0);
  });

  it.each([
    ['egg', 'Egg, whole, cooked, hard-boiled'],
    ['2 eggs', 'Egg, whole, cooked, scrambled'],
    ['coke', 'Coca-Cola'],
    ['diet coke', 'Diet Coke'],
    ['toast', 'Bread, white, toasted'],
    ['skim milk', 'Milk, nonfat (skim)'],
    ['2% milk', 'Milk, reduced fat, 2%'],
    ['1 cup cooked rice', 'Rice, white, cooked'],
    ['1/2 cup dry oats', 'Oats, dry, rolled'],
    ['mashed potatoes', 'Potatoes, mashed, with whole milk and butter'],
    ['breakfast burrito', 'Breakfast burrito with egg, cheese and sausage'],
    ['chili dog', 'Hot dog with chili, on bun'],
    ['garden salad no dressing', 'Garden salad, without dressing'],
    ['mozzarella', 'Cheese, mozzarella, whole milk'],
    ['french fries', 'Potatoes, french fried'],
    ['tuna', 'Tuna, light, canned in water, drained'],
    ['steak', 'Beef, top sirloin steak, cooked'],
    ['big mac', "McDonald's Big Mac"],
    ['sweet potato', 'Sweet potato, baked in skin'],
  ])('accepts %s -> %s', (query, record) => {
    expect(foodIdentityViolations(query, record)).toEqual([]);
  });
});
