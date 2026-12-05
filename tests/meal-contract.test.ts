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
