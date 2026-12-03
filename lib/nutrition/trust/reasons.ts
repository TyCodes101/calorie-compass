import type { FoodFailureCode } from './types';

const reasonCopy: Record<FoodFailureCode | 'SOURCE_DISAGREE', string> = {
  ID: 'The food match may be different from what you entered. Check it before saving.',
  VAR: 'The database found a different food version. Check it before saving.',
  PREP: 'The preparation may differ. Check it before saving.',
  BRAND: 'The exact brand was not confirmed. Check this match before saving.',
  MOD: 'A requested food detail could not be confirmed. Check this match before saving.',
  QTY: 'Check the amount before saving.',
  UNIT: 'Check the serving unit before saving.',
  BASIS: 'The nutrition values do not look consistent. Review them before saving.',
  SOURCE_DISAGREE: 'Sources disagree on this one. Check the label if you have it.',
  SPLIT: 'Check that all meal items and portions are included.',
  DROP: 'One of the foods you mentioned may be missing.',
  HALLUC: 'This match may include an item you did not mention.',
  SUBST: 'The exact product was not confirmed. Check this match before saving.',
  MEM: 'A saved preference may not fit this meal. Check it before saving.',
  ISO: 'This saved food could not be confirmed for this account.',
};

export function foodTrustReason(code: FoodFailureCode) {
  return reasonCopy[code];
}
