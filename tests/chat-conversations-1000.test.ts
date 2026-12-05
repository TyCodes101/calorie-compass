import { describe, expect, it } from 'vitest';
import { chatConversations, gradeTurn, worstOutcome } from './fixtures/chat-conversations-1000.mjs';

type Expect = { kind: string; items?: Array<{ re: string; min: number; max: number; src?: string }> };
type Convo = { id: string; category: string; turns: Array<{ text: string; expect: Expect }> };
const corpus = chatConversations as Convo[];

const item = (food_name: string, calories: number, confidence_label = 'Verified', extra: Record<string, unknown> = {}) => ({
  food_name, calories, confidence_label, quantity: 1, unit: 'serving', protein: 0, carbs: 0, fat: 0, ...extra,
});
const body = (items: unknown[], asked = false) => ({ meal: { items }, should_ask_clarification: asked, next_state: { pendingClarification: asked ? 'q' : null } });

describe('1,000 chat conversation corpus', () => {
  it('has exactly 1,000 unique conversations covering every category', () => {
    expect(corpus).toHaveLength(1000);
    const keys = new Set(corpus.map((c) => c.turns.map((t) => t.text.toLowerCase()).join(' -> ')));
    expect(keys.size).toBe(1000);
    const categories = new Set(corpus.map((c) => c.category));
    for (const cat of ['generic_quantity', 'brand', 'restaurant', 'restaurant_build', 'slang', 'typo', 'emoji', 'lookalike', 'multi_item', 'homemade', 'absurd',
      'multi_turn_count_fix', 'multi_turn_size_fix', 'multi_turn_double', 'multi_turn_clarify', 'multi_turn_swap', 'multi_turn_add']) {
      expect(categories.has(cat), cat).toBe(true);
    }
    expect(corpus.filter((c) => c.turns.length > 1).length).toBeGreaterThanOrEqual(150);
  });

  it('gives every expected food a valid regex, a sane range and a source', () => {
    for (const c of corpus) {
      for (const t of c.turns) {
        for (const e of t.expect.items ?? []) {
          expect(() => new RegExp(e.re, 'i'), `${c.id} ${e.re}`).not.toThrow();
          expect(e.min, `${c.id} ${t.text}`).toBeGreaterThanOrEqual(0);
          expect(e.max, `${c.id} ${t.text}`).toBeGreaterThan(e.min);
          expect(e.src, `${c.id} ${t.text}`).toMatch(/^(USDA|LABEL|CHAIN|water)/);
        }
      }
    }
  });
});

describe('strict chat grader', () => {
  const log = { kind: 'log', items: [{ re: 'big mac', min: 500, max: 680 }] };

  it('counts a trusted wrong portion as confidently wrong but an off estimate as a review', () => {
    expect(gradeTurn(log, body([item('Big Mac', 1180)])).outcome).toBe('confidently_wrong');
    expect(gradeTurn(log, body([item('Big Mac', 1180, 'Estimated')])).outcome).toBe('estimate_off');
    expect(gradeTurn(log, body([item('Big Mac', 590)])).outcome).toBe('right_trusted');
    expect(gradeTurn(log, body([item('Big Mac', 590, 'Estimated')])).outcome).toBe('right_estimated');
  });

  it('flags a trusted look-alike and a trusted extra food', () => {
    const candy = { kind: 'log', items: [{ re: 'mike.?(and|&|n).?ike|jersey mike', min: 100, max: 500, not: 'jersey mike' }] };
    expect(gradeTurn(candy, body([item("Jersey Mike's Turkey Sub", 300)])).issues.map((i: { code: string }) => i.code)).toContain('WRONG_FOOD_CONFIDENT');
    expect(gradeTurn(log, body([item('Big Mac', 590), item('Fries', 320)])).outcome).toBe('confidently_wrong');
  });

  it('requires Estimated or a question for homemade dishes and absurd amounts', () => {
    const homemade = { kind: 'estimate', re: 'lasagna', plausible: [80, 2500] };
    expect(gradeTurn(homemade, body([item('Lasagna with meat', 400)])).outcome).toBe('confidently_wrong');
    expect(gradeTurn(homemade, body([item('Lasagna', 600, 'Estimated')])).outcome).toBe('right_estimated');
    expect(gradeTurn(homemade, body([], true)).outcome).toBe('asked_ok');
    expect(gradeTurn({ kind: 'absurd' }, body([item('Egg', 14400)])).outcome).toBe('confidently_wrong');
    expect(gradeTurn({ kind: 'absurd' }, body([item('Egg', 14400, 'Verified', { review_status: 'required' })])).outcome).toBe('right_estimated');
    expect(gradeTurn({ kind: 'absurd' }, body([], true)).outcome).toBe('asked_ok');
  });

  it('treats a corrected-away food still logged as a double log', () => {
    const swap = { kind: 'log', items: [{ re: 'salmon', min: 230, max: 450 }], mustNotRe: 'chicken' };
    expect(gradeTurn(swap, body([item('Salmon', 350), item('Chicken breast', 280)])).issues.map((i: { code: string }) => i.code)).toContain('DOUBLE_LOG');
  });

  it('flags a brand the person never named on a vague message', () => {
    const vague = { kind: 'vague', said: 'protein bar' };
    expect(gradeTurn(vague, body([item('Nutrition bar (Snickers Marathon Protein Bar)', 249, 'Matched')])).outcome).toBe('confidently_wrong');
    expect(gradeTurn(vague, body([item('Protein bar', 200, 'Estimated')])).outcome).toBe('right_estimated');
    expect(gradeTurn({ kind: 'vague', said: 'soda' }, body([item('Soda, cola', 150, 'Matched')])).outcome).toBe('right_trusted');
  });

  it('uses the worst turn for a conversation', () => {
    expect(worstOutcome(['right_trusted', 'confidently_wrong', 'asked_ok'])).toBe('confidently_wrong');
    expect(worstOutcome(['asked_ok', 'right_estimated'])).toBe('asked_ok');
  });
});
