import { validateNutritionFacts } from '@/lib/nutrition/providers/nutritionPlausibility';
import { hasImpossibleMacros } from '@/lib/nutrition/trust/macroCheck';
import { isPlausibleLearnedFood, learnedFoodMatchKey, shouldRememberUnderLoggedName } from '@/lib/nutrition/learnedFoods';

/**
 * Read-only checks for food rows already stored in the database. Pure, so the audit script and tests
 * share them. Every problem names a row id and a reason, never a person's food name, so a report can
 * sit in a CI log without leaking anyone's diary.
 */
export type StoredFoodRow = {
  id: string;
  name: string;
  quantity: number;
  unit: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
};

export type StoredFoodProblem =
  | 'impossible_macros'
  | 'zero_calories_with_macros'
  | 'implausible_numbers'
  | 'over_5000_kcal'
  | 'no_serving'
  | 'remembered_under_other_food';

export function storedFoodProblems(row: StoredFoodRow): StoredFoodProblem[] {
  const problems = new Set<StoredFoodProblem>();
  if (!(row.quantity > 0)) problems.add('no_serving');
  if (row.calories > 5_000) problems.add('over_5000_kcal');
  if (row.calories <= 0 && row.protein + row.carbs + row.fat > 5) problems.add('zero_calories_with_macros');
  if (hasImpossibleMacros(row)) problems.add('impossible_macros');
  const per100g = row.quantity === 100 && /^(?:g|grams?)$/i.test(row.unit.trim());
  if (!validateNutritionFacts(row, { basis: per100g ? 'per_100g' : 'serving' }).valid) problems.add('implausible_numbers');
  return [...problems];
}

/** A learned food: the stored row plus the name it is remembered under ("Learned food: <key>"). */
export function learnedFoodProblems(row: StoredFoodRow & { matchKey: string }): StoredFoodProblem[] {
  const problems = new Set(storedFoodProblems(row));
  if (!isPlausibleLearnedFood(row)) problems.add('implausible_numbers');
  // Saved under a name whose food is a different kind of thing ("milkshake" -> a protein shake).
  if (!shouldRememberUnderLoggedName(row.matchKey, learnedFoodMatchKey(row.name))) problems.add('remembered_under_other_food');
  return [...problems];
}

export type AuditSection = {
  title: string;
  scanned: number;
  flagged: Array<{ id: string; problems: StoredFoodProblem[] }>;
};

export function auditRows<T extends { id: string }>(title: string, rows: T[], check: (row: T) => StoredFoodProblem[]): AuditSection {
  const flagged = rows
    .map((row) => ({ id: row.id, problems: check(row) }))
    .filter((entry) => entry.problems.length > 0);
  return { title, scanned: rows.length, flagged };
}

export function renderAudit(sections: AuditSection[], extra: string[] = []) {
  const lines = ['# Stored food data audit', '', `Run ${new Date().toISOString()}. Read-only; nothing was changed.`, ''];
  for (const section of sections) {
    const counts = new Map<StoredFoodProblem, number>();
    for (const entry of section.flagged) for (const problem of entry.problems) counts.set(problem, (counts.get(problem) ?? 0) + 1);
    lines.push(`## ${section.title}`, '', `Scanned ${section.scanned}, flagged ${section.flagged.length}.`);
    for (const [problem, count] of [...counts].sort((left, right) => right[1] - left[1])) lines.push(`- ${problem}: ${count}`);
    if (section.flagged.length) {
      lines.push('', 'Row ids (first 50):', '', ...section.flagged.slice(0, 50).map((entry) => `- ${entry.id} (${entry.problems.join(', ')})`));
    }
    lines.push('');
  }
  if (extra.length) lines.push('## Other', '', ...extra, '');
  return lines.join('\n');
}
