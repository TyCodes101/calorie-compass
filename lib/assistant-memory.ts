import { z } from 'zod';

import { parsedFoodItemSchema, type ParsedFoodItem } from '@/lib/ai/types';
import type { RecentMealQuickLog } from '@/lib/history';
import type { FavoriteMealSummary } from '@/lib/reusable-meals';

export const assistantMemoryStorageKey = 'calorie-compass.assistant-memory';
const mealTypeSchema = z.enum(['breakfast', 'lunch', 'dinner', 'snack']);

export const assistantMemoryMealSchema = z.object({
  id: z.string(),
  title: z.string(),
  rawText: z.string().nullable().default(null),
  mealType: mealTypeSchema,
  totalCalories: z.number().nonnegative().default(0),
  confidenceScore: z.number().min(0).max(1).default(0.82),
  source: z.enum(['saved', 'favorite', 'recent', 'draft']).default('saved'),
  createdAt: z.string().nullable().default(null),
  lastUsedAt: z.string().nullable().default(null),
  count: z.number().int().positive().default(1),
  items: z.array(parsedFoodItemSchema).default([]),
});

const assistantMemoryNamedStatSchema = z.object({
  name: z.string(),
  count: z.number().int().positive().default(1),
  lastUsedAt: z.string().nullable().default(null),
});

const assistantMemoryServingSchema = z.object({
  foodName: z.string(),
  quantity: z.number().positive(),
  unit: z.string().nullable().default(null),
  count: z.number().int().positive().default(1),
  lastUsedAt: z.string().nullable().default(null),
});

const assistantMemoryCorrectionSchema = z.object({
  text: z.string(),
  count: z.number().int().positive().default(1),
  firstUsedAt: z.string().nullable().default(null),
  lastUsedAt: z.string().nullable().default(null),
});

const assistantMemoryMealTimingSchema = z.object({
  mealType: mealTypeSchema,
  averageHour: z.number().min(0).max(23).nullable().default(null),
  lastHour: z.number().min(0).max(23).nullable().default(null),
  count: z.number().int().nonnegative().default(0),
});

export const assistantMemorySchema = z.object({
  version: z.literal(1).default(1),
  syncStatus: z.literal('local').default('local'),
  updatedAt: z.string().nullable().default(null),
  recurringMeals: z.array(assistantMemoryMealSchema).default([]),
  recurringFoods: z.array(assistantMemoryNamedStatSchema).default([]),
  commonRestaurants: z.array(assistantMemoryNamedStatSchema).default([]),
  commonBrands: z.array(assistantMemoryNamedStatSchema).default([]),
  preferredServingSizes: z.array(assistantMemoryServingSchema).default([]),
  commonCorrections: z.array(assistantMemoryCorrectionSchema).default([]),
  correctionSignals: z.array(assistantMemoryCorrectionSchema).default([]),
  mealTiming: z.array(assistantMemoryMealTimingSchema).default([]),
});

export type AssistantMemoryMeal = z.infer<typeof assistantMemoryMealSchema>;
export type AssistantMemorySnapshot = z.infer<typeof assistantMemorySchema>;

export function assistantMemoryStorageKeyForScope(scopeId: string) {
  return `${assistantMemoryStorageKey}:${encodeURIComponent(scopeId.trim())}`;
}

type AssistantMemorySeedInput = {
  favoriteMeals?: FavoriteMealSummary[];
  recentMeals?: RecentMealQuickLog[];
};

type AssistantMemoryMealInput = {
  title: string;
  rawText?: string | null;
  mealType: 'breakfast' | 'lunch' | 'dinner' | 'snack';
  items: ParsedFoodItem[];
  confidenceScore?: number | null;
  source?: AssistantMemoryMeal['source'];
  occurredAt?: string | null;
};

function normalizeText(text: string) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function sumCalories(items: ParsedFoodItem[]) {
  return items.reduce((sum, item) => sum + Number(item.calories || 0), 0);
}

function titleFromItems(items: ParsedFoodItem[]) {
  if (!items.length) {
    return 'Meal';
  }

  if (items.length === 1) {
    return items[0]?.food_name ?? 'Meal';
  }

  return items.slice(0, 3).map((item) => item.food_name).join(', ');
}

function stableMealId(input: AssistantMemoryMealInput) {
  const text = normalizeText(input.rawText || input.title || titleFromItems(input.items));
  const mealType = input.mealType;
  return `${mealType}:${text || 'meal'}`;
}

function rankByUsage<T extends { count: number; lastUsedAt: string | null }>(entries: T[]) {
  return [...entries].sort((left, right) => {
    if (right.count !== left.count) {
      return right.count - left.count;
    }

    return (Date.parse(right.lastUsedAt || '') || 0) - (Date.parse(left.lastUsedAt || '') || 0);
  });
}

function upsertNamedStat(
  entries: AssistantMemorySnapshot['recurringFoods'],
  name: string,
  occurredAt: string | null | undefined,
  limit: number,
) {
  const normalizedTarget = normalizeText(name);
  if (!normalizedTarget) {
    return entries;
  }

  const nextEntries = [...entries];
  const index = nextEntries.findIndex((entry) => normalizeText(entry.name) === normalizedTarget);

  if (index >= 0) {
    nextEntries[index] = {
      ...nextEntries[index],
      name: nextEntries[index]?.name ?? name,
      count: nextEntries[index].count + 1,
      lastUsedAt: occurredAt ?? nextEntries[index].lastUsedAt,
    };
  } else {
    nextEntries.push({
      name,
      count: 1,
      lastUsedAt: occurredAt ?? null,
    });
  }

  return rankByUsage(nextEntries).slice(0, limit);
}

function upsertServingPreference(
  entries: AssistantMemorySnapshot['preferredServingSizes'],
  item: ParsedFoodItem,
  occurredAt: string | null | undefined,
  limit: number,
) {
  const normalizedTarget = normalizeText(item.food_name);
  if (!normalizedTarget) {
    return entries;
  }

  const nextEntries = [...entries];
  const index = nextEntries.findIndex((entry) => normalizeText(entry.foodName) === normalizedTarget);

  if (index >= 0) {
    const previous = nextEntries[index];
    nextEntries[index] = {
      ...previous,
      quantity: item.quantity,
      unit: item.unit ?? previous.unit,
      count: previous.count + 1,
      lastUsedAt: occurredAt ?? previous.lastUsedAt,
    };
  } else {
    nextEntries.push({
      foodName: item.food_name,
      quantity: item.quantity,
      unit: item.unit ?? null,
      count: 1,
      lastUsedAt: occurredAt ?? null,
    });
  }

  return rankByUsage(nextEntries).slice(0, limit);
}

function sourceIdentity(item: ParsedFoodItem) {
  const sourceName = item.source_name?.trim() ?? '';
  if (!sourceName) return null;

  const identity = sourceName
    .replace(/\s+(?:official\s+nutrition|nutrition\s+reference|nutrition\s+facts|product\s+database|community\s+database|database\s+match).*$/i, '')
    .trim();
  const normalized = normalizeText(identity);
  const infrastructureNames = [
    'ai',
    'calorie api',
    'fatsecret',
    'fooddata central',
    'generic',
    'local catalog',
    'nutrition catalog',
    'open food facts',
    'provider database',
    'usda',
  ];

  if (!identity || identity.length > 60 || infrastructureNames.some((name) => normalized === name || normalized.startsWith(`${name} `))) {
    return null;
  }

  return identity;
}

function learnedSourceIdentities(items: ParsedFoodItem[]) {
  const restaurants = new Set<string>();
  const brands = new Set<string>();

  for (const item of items) {
    const identity = sourceIdentity(item);
    if (!identity) continue;

    if (item.source_type === 'OFFICIAL_RESTAURANT') {
      restaurants.add(identity);
    } else if (item.source_type !== 'AI_ESTIMATE' && item.is_trusted !== false) {
      brands.add(identity);
    }
  }

  return { restaurants: [...restaurants], brands: [...brands] };
}

function rememberMealTiming(
  entries: AssistantMemorySnapshot['mealTiming'],
  mealType: AssistantMemoryMealInput['mealType'],
  occurredAt: string | null | undefined,
) {
  const nextEntries = [...entries];
  const hour = occurredAt ? new Date(occurredAt).getUTCHours() : new Date().getHours();
  const index = nextEntries.findIndex((entry) => entry.mealType === mealType);

  if (index >= 0) {
    const current = nextEntries[index];
    const nextCount = current.count + 1;
    const runningAverage = current.averageHour === null ? hour : Number(((current.averageHour * current.count + hour) / nextCount).toFixed(1));
    nextEntries[index] = {
      mealType,
      averageHour: runningAverage,
      lastHour: hour,
      count: nextCount,
    };
  } else {
    nextEntries.push({
      mealType,
      averageHour: hour,
      lastHour: hour,
      count: 1,
    });
  }

  return nextEntries.sort((left, right) => left.mealType.localeCompare(right.mealType));
}

export function createEmptyAssistantMemory(): AssistantMemorySnapshot {
  return assistantMemorySchema.parse({
    version: 1,
    syncStatus: 'local',
    updatedAt: null,
    recurringMeals: [],
    recurringFoods: [],
    commonRestaurants: [],
    commonBrands: [],
    preferredServingSizes: [],
    commonCorrections: [],
    correctionSignals: [],
    mealTiming: [],
  });
}

export function parseAssistantMemory(raw: string | null | undefined): AssistantMemorySnapshot {
  if (!raw) {
    return createEmptyAssistantMemory();
  }

  try {
    return assistantMemorySchema.parse(JSON.parse(raw));
  } catch {
    return createEmptyAssistantMemory();
  }
}

export function rememberAssistantMeal(memory: AssistantMemorySnapshot, input: AssistantMemoryMealInput): AssistantMemorySnapshot {
  const occurredAt = input.occurredAt ?? new Date().toISOString();
  const normalizedTitle = (input.rawText ?? input.title ?? titleFromItems(input.items)).trim();
  const mealId = stableMealId(input);
  const recurringMeals = [...memory.recurringMeals];
  const mealIndex = recurringMeals.findIndex((entry) => entry.id === mealId);
  const totalCalories = Math.round(sumCalories(input.items));

  if (mealIndex >= 0) {
    const current = recurringMeals[mealIndex];
    recurringMeals[mealIndex] = {
      ...current,
      title: normalizedTitle || current.title,
      rawText: input.rawText ?? current.rawText,
      mealType: input.mealType,
      totalCalories: totalCalories || current.totalCalories,
      confidenceScore: input.confidenceScore ?? current.confidenceScore,
      source: input.source ?? current.source,
      lastUsedAt: occurredAt,
      count: current.count + 1,
      items: input.items.length ? input.items : current.items,
    };
  } else {
    recurringMeals.push({
      id: mealId,
      title: normalizedTitle || titleFromItems(input.items),
      rawText: input.rawText ?? null,
      mealType: input.mealType,
      totalCalories,
      confidenceScore: input.confidenceScore ?? 0.82,
      source: input.source ?? 'saved',
      createdAt: occurredAt,
      lastUsedAt: occurredAt,
      count: 1,
      items: input.items,
    });
  }

  let nextMemory: AssistantMemorySnapshot = {
    ...memory,
    updatedAt: occurredAt,
    recurringMeals: rankByUsage(recurringMeals).slice(0, 16),
    mealTiming: rememberMealTiming(memory.mealTiming, input.mealType, occurredAt),
  };

  for (const item of input.items) {
    nextMemory = {
      ...nextMemory,
      recurringFoods: upsertNamedStat(nextMemory.recurringFoods, item.food_name, occurredAt, 24),
      preferredServingSizes: upsertServingPreference(nextMemory.preferredServingSizes, item, occurredAt, 24),
    };
  }

  const { restaurants, brands } = learnedSourceIdentities(input.items);

  for (const restaurant of restaurants) {
    nextMemory = {
      ...nextMemory,
      commonRestaurants: upsertNamedStat(nextMemory.commonRestaurants, restaurant, occurredAt, 12),
    };
  }

  for (const brand of brands) {
    nextMemory = {
      ...nextMemory,
      commonBrands: upsertNamedStat(nextMemory.commonBrands, brand, occurredAt, 12),
    };
  }

  return nextMemory;
}

export function rememberAssistantCorrection(memory: AssistantMemorySnapshot, text: string, occurredAt = new Date().toISOString()): AssistantMemorySnapshot {
  const trimmed = text.trim();
  if (!trimmed) {
    return memory;
  }

  const normalized = normalizeText(trimmed);
  const isStandingPreference = /\bmy usual\b|\balways\s+(?:use|want|prefer|order|drink|eat|mean)\b|\bwhen i say\b/i.test(trimmed);
  const day = (value: string | null | undefined) => value?.slice(0, 10) ?? null;
  const nextCorrections = [...memory.commonCorrections];
  const index = nextCorrections.findIndex((entry) => normalizeText(entry.text) === normalized);
  const nextSignals = [...memory.correctionSignals];
  const signalIndex = nextSignals.findIndex((entry) => normalizeText(entry.text) === normalized);

  if (index >= 0) {
    if (day(nextCorrections[index]?.lastUsedAt) === day(occurredAt)) return memory;
    nextCorrections[index] = {
      ...nextCorrections[index],
      count: nextCorrections[index].count + 1,
      lastUsedAt: occurredAt,
    };
    return { ...memory, updatedAt: occurredAt, commonCorrections: rankByUsage(nextCorrections).slice(0, 16) };
  }

  if (!isStandingPreference && signalIndex < 0) {
    nextSignals.push({ text: trimmed, count: 1, firstUsedAt: occurredAt, lastUsedAt: occurredAt });
    return { ...memory, updatedAt: occurredAt, correctionSignals: rankByUsage(nextSignals).slice(0, 32) };
  }

  if (!isStandingPreference && signalIndex >= 0) {
    const previous = nextSignals[signalIndex]!;
    if (day(previous.lastUsedAt) === day(occurredAt)) return memory;
    nextSignals.splice(signalIndex, 1);
    nextCorrections.push({ text: previous.text, count: 2, firstUsedAt: previous.firstUsedAt, lastUsedAt: occurredAt });
  } else {
    if (signalIndex >= 0) nextSignals.splice(signalIndex, 1);
    nextCorrections.push({
      text: trimmed,
      count: 1,
      firstUsedAt: occurredAt,
      lastUsedAt: occurredAt,
    });
  }

  return {
    ...memory,
    updatedAt: occurredAt,
    commonCorrections: rankByUsage(nextCorrections).slice(0, 16),
    correctionSignals: nextSignals,
  };
}

export function seedAssistantMemoryFromSavedMeals(input: AssistantMemorySeedInput): AssistantMemorySnapshot {
  let nextMemory = createEmptyAssistantMemory();

  for (const meal of input.favoriteMeals ?? []) {
    if (!meal.items?.length) {
      continue;
    }

    nextMemory = rememberAssistantMeal(nextMemory, {
      title: meal.title,
      rawText: meal.rawText,
      mealType: meal.mealType,
      items: meal.items,
      confidenceScore: meal.confidenceScore ?? 0.82,
      source: 'favorite',
      occurredAt: meal.lastUsedAt ?? new Date().toISOString(),
    });
  }

  for (const meal of input.recentMeals ?? []) {
    if (!meal.items.length) {
      continue;
    }

    nextMemory = rememberAssistantMeal(nextMemory, {
      title: meal.title,
      rawText: meal.rawText,
      mealType: meal.mealType as 'breakfast' | 'lunch' | 'dinner' | 'snack',
      items: meal.items,
      confidenceScore: meal.confidenceScore ?? 0.82,
      source: 'recent',
      occurredAt: meal.date ?? meal.createdAt,
    });
  }

  return nextMemory;
}

export function mergeAssistantMemorySnapshots(base: AssistantMemorySnapshot, seed: AssistantMemorySnapshot | null | undefined): AssistantMemorySnapshot {
  if (!seed) {
    return base;
  }

  let nextMemory = base;
  const existingMealIds = new Set(base.recurringMeals.map((entry) => entry.id));
  const existingCorrections = new Set(base.commonCorrections.map((entry) => normalizeText(entry.text)));

  for (const meal of seed.recurringMeals) {
    if (existingMealIds.has(meal.id) || !meal.items.length) {
      continue;
    }

    existingMealIds.add(meal.id);
    nextMemory = rememberAssistantMeal(nextMemory, {
      title: meal.title,
      rawText: meal.rawText,
      mealType: meal.mealType,
      items: meal.items,
      confidenceScore: meal.confidenceScore,
      source: meal.source,
      occurredAt: meal.lastUsedAt ?? meal.createdAt ?? undefined,
    });
  }

  for (const correction of seed.commonCorrections) {
    const normalized = normalizeText(correction.text);
    if (!normalized || existingCorrections.has(normalized)) {
      continue;
    }

    existingCorrections.add(normalized);
    nextMemory = {
      ...nextMemory,
      commonCorrections: rankByUsage([...nextMemory.commonCorrections, correction]).slice(0, 16),
    };
  }

  return nextMemory;
}
