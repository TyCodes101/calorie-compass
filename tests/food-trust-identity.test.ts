import { describe, expect, it } from 'vitest';

import { buildFoodIntentSpec } from '@/lib/nutrition/trust/intentSpec';
import { checkIdentity } from '@/lib/nutrition/trust/identityGate';
import { normalizeParsedMealResponse } from '@/lib/ai/normalize';
import type { ParsedFoodItem } from '@/lib/ai/types';

function candidate(name: string): ParsedFoodItem {
  return normalizeParsedMealResponse({
    needs_clarification: false, clarifying_question: null, meal_type: 'lunch', confidence_score: 0.9,
    items: [{ food_name: name, quantity: 1, unit: 'serving', calories: 200, protein: 20, carbs: 20, fat: 8,
      confidence_label: 'Matched', is_trusted: true, source_type: 'GENERIC_REFERENCE', source_name: 'Test database' }],
  }).items[0]!;
}

function codes(query: string, name: string) {
  return checkIdentity(buildFoodIntentSpec(query), candidate(name)).map(({ code }) => code);
}

describe('food identity, variant, and brand gate', () => {
  it.each([
    ['2 eggs', 'Egg salad sandwich'],
    ['an apple', 'Apple pie'],
    ['an apple', 'Apple juice'],
    ['banana', 'Banana bread'],
    ['peanut butter 2 tbsp', 'Peanut butter cups'],
    ['orange', 'Orange chicken'],
    ['orange', 'Orange juice'],
    ['corn', 'Corn dog'],
    ['potato', 'Potato chips'],
    ['milk 1 cup', 'Milkshake'],
    ['cream cheese', 'Cheesecake'],
    ['tuna 1 can', 'Tuna salad sandwich'],
    ['turkey 3 oz', 'Turkey sandwich'],
    ['rice 1 cup', 'Rice pudding'],
    ['cheese 1 slice', 'Cheese pizza'],
    ['strawberries', 'Strawberry shortcake'],
    ['pumpkin', 'Pumpkin pie'],
    ['carrots', 'Carrot cake'],
    ['lemon', 'Lemonade'],
    ['coconut', 'Coconut oil'],
    ['chocolate 1 oz', 'Chocolate milk'],
    ['oats', 'Oat milk'],
    ['almonds 1 oz', 'Almond milk'],
    ['beef 4 oz', 'Beef stew'],
    ['chicken', 'Chicken soup'],
    ['salmon', 'Salmon sushi'],
    ['broccoli', 'Broccoli cheddar soup'],
    ['plain yogurt', 'Yogurt parfait'],
    ['tomato', 'Tomato sauce'],
    ['this one had no cheese', 'Item with cheese'],
    ['I used half the dressing today', 'Salad with full dressing'],
  ])('rejects an added dish or different food for %s -> %s', (query, wrongName) => {
    expect(codes(query, wrongName)).toContain('ID');
  });

  it.each([
    ['Diet Coke 12 oz', 'Coca-Cola Classic'],
    ['Coke Zero', 'Coca-Cola Classic'],
    ['Coke', 'Diet Coke'],
    ['Sprite Zero', 'Sprite'],
    ['decaf latte', 'Regular latte'],
    ['unsweetened almond milk', 'Almond milk original'],
    ['fat-free Greek yogurt', 'Whole-milk Greek yogurt'],
    ['Greek yogurt plain', 'Honey Greek yogurt'],
    ['2% milk', 'Whole milk'],
    ['skim milk', 'Whole milk'],
    ['light mayo', 'Regular mayonnaise'],
    ['sugar-free Red Bull', 'Regular Red Bull'],
    ['brown rice', 'White rice'],
    ['whole wheat bread', 'White bread'],
    ['low sodium soy sauce', 'Regular soy sauce'],
    ['oat milk latte', 'Whole milk latte'],
    ['zero sugar Gatorade', 'Regular Gatorade'],
    ['unsweetened tea', 'Sweet tea'],
    ['reduced-fat cheddar', 'Cheddar cheese'],
    ['vanilla protein shake', 'Chocolate protein shake'],
    ['3 egg whites', 'Whole egg'],
  ])('flags a conflicting variant for %s -> %s', (query, wrongName) => {
    expect(codes(query, wrongName)).toContain('VAR');
  });

  it.each([
    ["Trader Joe's mandarin orange chicken", 'Generic mandarin orange chicken'],
    ['Chipotle chicken burrito bowl', 'Generic chicken burrito bowl'],
    ["McDonald's medium fries", 'Generic medium fries'],
    ['Starbucks grande latte', 'Generic grande latte'],
    ['Chick-fil-A nuggets', 'Generic chicken nuggets'],
    ['Fairlife chocolate milk', 'Generic chocolate milk'],
    ['Quest cookies and cream bar', 'Generic cookies and cream bar'],
    ['Premier Protein chocolate shake', 'Generic chocolate shake'],
    ['Subway 6 inch turkey', 'Generic turkey sandwich'],
    ["Domino's pepperoni pizza", 'Generic pepperoni pizza'],
    ['Taco Bell crunchwrap supreme', 'Generic crunchwrap'],
    ["Wendy's Baconator", 'Generic bacon cheeseburger'],
    ['Burger King Whopper', 'Generic hamburger'],
    ['Panda Express orange chicken', 'Generic orange chicken'],
    ['Panera mac and cheese', 'Generic mac and cheese'],
    ['Dunkin medium iced coffee', 'Generic iced coffee'],
    ['Coca-Cola Zero Sugar', 'Generic zero sugar cola'],
    ['KFC fried chicken breast', 'Generic fried chicken breast'],
    ['Chipotle steak bowl', 'Generic steak bowl'],
    ['Qdoba chicken burrito', 'Generic chicken burrito'],
  ])('flags brand substitution for %s -> %s', (query, wrongName) => {
    expect(codes(query, wrongName)).toContain('SUBST');
  });

  it.each([
    ['egg', 'Whole egg'],
    ['raw apple', 'Apple'],
    ['banana', 'Banana'],
    ['peanut butter', 'Peanut butter'],
    ['orange', 'Orange'],
    ['corn', 'Corn kernels'],
    ['baked potato', 'Baked potato'],
    ['tuna', 'Tuna'],
    ['turkey breast', 'Turkey breast'],
    ['cooked rice', 'Cooked rice'],
    ['cheddar cheese', 'Cheddar cheese'],
    ['strawberries', 'Strawberries'],
    ['pumpkin', 'Pumpkin'],
    ['carrots', 'Carrots'],
    ['lemon', 'Lemon'],
    ['coconut', 'Coconut meat'],
    ['dark chocolate', 'Dark chocolate'],
    ['rolled oats', 'Rolled oats'],
    ['almonds', 'Almonds'],
    ['beef', 'Cooked beef'],
  ])('accepts matching identity %s -> %s', (query, name) => {
    expect(codes(query, name)).not.toContain('ID');
  });
});
