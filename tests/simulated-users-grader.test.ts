import { describe, expect, it } from 'vitest';

import { gradeMeal, simulatedUsers } from './fixtures/simulated-users.mjs';

const item = (food_name: string, calories: number, confidence_label = 'Matched', review_status: string | null = null) => ({
  food_name, calories, confidence_label, review_status,
});

describe('simulated users grader', () => {
  it('covers 103 distinct people', () => {
    expect(simulatedUsers).toHaveLength(103);
    expect(new Set(simulatedUsers.map((user: { id: string }) => user.id)).size).toBe(103);
  });

  it('fails a meal that should have prompted, and a multi-food meal collapsed into one item', () => {
    const minus = { text: '-3 eggs', mustAsk: true, items: [['egg', 150, 260]] };
    expect(gradeMeal(minus, { meal: { items: [item('Eggs', 210)] } }).outcome).toBe('wrong');
    expect(gradeMeal(minus, { should_ask_clarification: true, meal: { items: [] } }).outcome).toBe('clarified_ok');
    const plate = { text: 'turkey, stuffing and pie', minItems: 3, items: [['turkey|stuffing|pie', 300, 1500]] };
    const collapsed = gradeMeal(plate, { meal: { items: [item('Turkey stuffing pie', 900)] } });
    expect(collapsed.outcome).toBe('wrong');
    expect(collapsed.issues.map((issue: { code: string }) => issue.code)).toContain('COLLAPSED');
  });

  it('passes the right food at a sane portion', () => {
    const meal = { text: 'banana', items: [['banana', 80, 135]] };
    expect(gradeMeal(meal, { meal: { items: [item('Banana, raw', 105)] } }).outcome).toBe('right_confident');
  });

  it('fails a confident wrong food, a missing food, and a confident 2x portion', () => {
    const meal = { text: 'big mac and fries', items: [['big mac', 520, 640], ['fries', 280, 400]] };
    const wrong = gradeMeal(meal, { meal: { items: [item('Big Mac', 590), item('Apple pie', 230)] } });
    expect(wrong.outcome).toBe('wrong');
    expect(wrong.issues.map((issue: { code: string }) => issue.code)).toEqual(expect.arrayContaining(['MISSING', 'EXTRA_CONFIDENT']));
    const doubled = gradeMeal({ text: 'banana', items: [['banana', 80, 135]] }, { meal: { items: [item('Banana', 210)] } });
    expect(doubled.issues[0].code).toBe('PORTION_CONFIDENT');
  });

  it('treats an honest Needs Review portion as a soft miss, and a question on a vague meal as fine', () => {
    const soft = gradeMeal({ text: 'banana', items: [['banana', 80, 135]] }, { meal: { items: [item('Banana', 210, 'Needs Review', 'required')] } });
    expect(soft.outcome).toBe('right_with_review');
    const asked = gradeMeal({ text: 'some pasta', clarify: true, items: [['pasta', 150, 700]] }, { should_ask_clarification: true, meal: { items: [] } });
    expect(asked.outcome).toBe('clarified_ok');
  });
});
