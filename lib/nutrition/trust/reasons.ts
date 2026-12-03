import type { FoodFailureCode } from './types';

const reasonCopy: Record<FoodFailureCode | 'SOURCE_DISAGREE', string> = {
  ID: 'This may be a different food. Check the match before saving.',
  VAR: 'This food version may differ. Check it before saving.',
  PREP: 'The preparation is unclear. Check it before saving.',
  BRAND: 'The exact brand is not confirmed. Check before saving.',
  MOD: 'Some requested details are not confirmed. Check before saving.',
  QTY: 'Check the amount before saving.',
  UNIT: 'Check the serving unit before saving.',
  BASIS: 'Nutrition values look inconsistent. Check it before saving.',
  SOURCE_DISAGREE: 'Sources disagree on this one. Check the label if you have it.',
  SPLIT: 'Check that all foods and portions are included.',
  DROP: 'One of the foods you mentioned may be missing.',
  HALLUC: 'This may include a food you did not mention.',
  SUBST: 'The exact product is not confirmed. Check before saving.',
  MEM: 'A saved preference may not fit. Check before saving.',
  ISO: 'This saved food could not be confirmed for your account.',
};

export function foodTrustReason(code: FoodFailureCode | 'SOURCE_DISAGREE') {
  return reasonCopy[code];
}
