import type { ParsedFoodItem, ParsedMealResponse } from '@/lib/ai/types';
import type { FoodPipelineTrace } from '@/lib/ai/foodPipelineTrace';

export const foodFailureCodes = ['ID', 'VAR', 'PREP', 'BRAND', 'MOD', 'QTY', 'UNIT', 'BASIS', 'SPLIT', 'DROP', 'HALLUC', 'SUBST', 'MEM', 'ISO'] as const;
export type FoodFailureCode = (typeof foodFailureCodes)[number];

export type FoodIntentSpec = {
  rawText: string;
  normalizedText: string;
  headFood: string | null;
  brand: string | null;
  restaurant: string | null;
  quantity: number;
  unit: string | null;
  modifiers: string[];
};

export type TrustViolation = {
  code: FoodFailureCode | 'SOURCE_DISAGREE';
  reason: string;
};

export type TrustDecision = {
  item: ParsedFoodItem;
  action: 'passed' | 'demoted' | 'rejected';
  violations: TrustViolation[];
};

export type FoodTrustOptions = {
  userText?: string;
  spec?: FoodIntentSpec;
  comparisonResponses?: ParsedMealResponse[];
  trace?: FoodPipelineTrace;
};
