import type { ParsedFoodItem } from '@/lib/ai/types';
import type { FoodIntentSpec, TrustViolation } from './types';

export function checkIdentity(_spec: FoodIntentSpec, _item: ParsedFoodItem): TrustViolation[] {
  // Identity rules are added in Phase 4 after the initial firewall is wired.
  void _spec;
  void _item;
  return [];
}
