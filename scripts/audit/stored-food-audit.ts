/**
 * Read-only audit of food rows already stored in the database.
 *   DATABASE_URL=... npx tsx scripts/audit/stored-food-audit.ts [out.md]
 * Runs every query inside a READ ONLY transaction, so it cannot change data even by mistake.
 * Reports counts and row ids only: no user ids and no names of anyone's custom or learned foods.
 */
import { writeFileSync } from 'node:fs';

import { PrismaClient } from '@prisma/client';

import {
  auditRows,
  learnedFoodProblems,
  renderAudit,
  storedFoodProblems,
} from '../../lib/nutrition/trust/storedFoodAudit';

const learnedPrefix = 'Learned food:';
const customPrefix = 'Custom food:';

async function main() {
  if (!process.env.DATABASE_URL) {
    console.log('DATABASE_URL is not set; nothing to audit.');
    return;
  }
  const prisma = new PrismaClient();
  try {
    const report = await prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe('SET TRANSACTION READ ONLY');
      const select = { id: true, foodName: true, quantity: true, unit: true, calories: true, protein: true, carbs: true, fat: true, fiber: true } as const;
      const toRow = (item: { id: string; foodName: string; quantity: number; unit: string; calories: number; protein: number; carbs: number; fat: number; fiber: number }) => ({
        ...item,
        name: item.foodName,
      });

      const learnedMeals = await tx.reusableMeal.findMany({
        where: { rawText: { startsWith: learnedPrefix } },
        select: { rawText: true, items: { select } },
      });
      const learned = learnedMeals.flatMap((meal) => meal.items.map((item) => ({
        ...toRow(item),
        matchKey: (meal.rawText ?? '').slice(learnedPrefix.length).trim(),
      })));

      const customMeals = await tx.reusableMeal.findMany({
        where: { rawText: { startsWith: customPrefix } },
        select: { items: { select } },
      });
      const custom = customMeals.flatMap((meal) => meal.items.map(toRow));

      const cached = await tx.cachedNutritionFood.findMany({
        select: { id: true, name: true, servingQuantity: true, servingUnit: true, calories: true, protein: true, carbs: true, fat: true, fiber: true },
      });

      const since = new Date(Date.now() - 30 * 86_400_000);
      const logged = await tx.foodItem.findMany({ where: { createdAt: { gte: since } }, select: { ...select, nutritionSourceName: true } });

      const cacheByNamespace = await tx.externalLookupCache.groupBy({ by: ['namespace'], _count: { _all: true } });
      const expired = await tx.externalLookupCache.count({ where: { expiresAt: { lt: new Date() } } });

      const sections = [
        auditRows('Learned foods (corrections reused on later logs)', learned, learnedFoodProblems),
        auditRows('Custom foods', custom, storedFoodProblems),
        auditRows('Legacy CachedNutritionFood rows', cached.map((row) => ({ ...row, quantity: row.servingQuantity, unit: row.servingUnit })), storedFoodProblems),
        auditRows('Foods logged in the last 30 days', logged.map(toRow), storedFoodProblems),
      ];

      const loggedBySource = new Map<string, number>();
      const flaggedLogged = new Set(sections[3].flagged.map((entry) => entry.id));
      for (const item of logged) {
        if (!flaggedLogged.has(item.id)) continue;
        const source = item.nutritionSourceName ?? 'unknown';
        loggedBySource.set(source, (loggedBySource.get(source) ?? 0) + 1);
      }
      const extra = [
        `Flagged logged foods by source: ${[...loggedBySource].sort((a, b) => b[1] - a[1]).map(([source, count]) => `${source} ${count}`).join(', ') || 'none'}`,
        `ExternalLookupCache rows by namespace: ${cacheByNamespace.map((row) => `${row.namespace} ${row._count._all}`).join(', ') || 'none'}; expired ${expired}`,
      ];
      return renderAudit(sections, extra);
    });

    console.log(report);
    const out = process.argv[2];
    if (out) writeFileSync(out, report);
    if (process.env.GITHUB_STEP_SUMMARY) writeFileSync(process.env.GITHUB_STEP_SUMMARY, report, { flag: 'a' });
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : 'audit failed');
  process.exit(1);
});
