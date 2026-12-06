import type { MealIrItem } from '@/lib/nutrition/ir/mealIr';

const stop = new Set(['and', 'with', 'the', 'a', 'an', 'of', 'or', 'in', 'on', 'from', 'my', 'some', 'plain', 'regular', 'raw', 'cooked', 'nfs', 'ns', 'as', 'to', 'type', 'made']);

function tokens(text: string) {
  return new Set(text.toLowerCase().replace(/[^a-z0-9\s]+/g, ' ').split(/\s+/)
    .filter((word) => word.length > 1 && !stop.has(word))
    .map((word) => word.replace(/(?:ies)$/, 'y').replace(/(?<=[a-z]{3})(?:es|s)$/, '')));
}

function overlap(a: Set<string>, b: Set<string>) {
  let shared = 0;
  for (const word of a) {
    if (b.has(word) || (word.length >= 4 && [...b].some((other) => other.length >= 4 && (other.startsWith(word) || word.startsWith(other))))) shared += 1;
  }
  return shared;
}

/** The IR item the person described for this logged item, if their words name it. */
export function irItemFor(item: { food_name: string }, irItems: MealIrItem[]) {
  const name = tokens(item.food_name);
  let best: { ir: MealIrItem; score: number } | null = null;
  for (const ir of irItems) {
    const head = tokens([ir.food?.value, ir.brand?.value].filter(Boolean).join(' '));
    const score = overlap(head, name);
    if (score > 0 && (!best || score > best.score)) best = { ir, score };
  }
  return best?.ir ?? null;
}
