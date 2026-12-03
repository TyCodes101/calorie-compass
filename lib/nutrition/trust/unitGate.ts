import type { ParsedFoodItem } from '@/lib/ai/types';
import type { FoodIntentSpec, TrustViolation } from './types';

export function checkUnit(_spec: FoodIntentSpec, _item: ParsedFoodItem): TrustViolation[] {
  // Unit and serving basis rules are added in Phase 6.
  void _spec;
  void _item;
  return [];
}
