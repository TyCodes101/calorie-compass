/**
 * Production food fixes, live in about a minute with no deploy (see lib/nutrition/trust/hotfixes.ts).
 *
 *   DATABASE_URL=... npx tsx scripts/food-hotfix.ts list
 *   DATABASE_URL=... npx tsx scripts/food-hotfix.ts add block "puffed brown rice" --query "brown rice" --note "rice swap -> rice cakes"
 *   DATABASE_URL=... npx tsx scripts/food-hotfix.ts add review "id:fdc-2345678" --note "report 2026-12-06"
 *   DATABASE_URL=... npx tsx scripts/food-hotfix.ts add replace "brown rice cooked" --per100g 123,2.7,25.6,1 --source "USDA SR Legacy 169704" --note "..."
 *   DATABASE_URL=... npx tsx scripts/food-hotfix.ts off <id>
 *
 * --expires-days N makes a fix lapse on its own (for a stopgap until a code fix ships).
 * Every fix needs a note saying what was wrong and where the report came from.
 */
import { PrismaClient } from '@prisma/client';

import { parseHotfixRows } from '../lib/nutrition/trust/hotfixes';

function flag(args: string[], name: string) {
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? args[index + 1] ?? null : null;
}

async function main() {
  const [command, ...args] = process.argv.slice(2);
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set.');
  const prisma = new PrismaClient();
  try {
    if (command === 'list') {
      const rows = await prisma.foodHotfix.findMany({ orderBy: { createdAt: 'desc' }, take: 200 });
      for (const row of rows) {
        console.log([row.id, row.active ? 'on ' : 'off', row.action.padEnd(7), JSON.stringify(row.recordMatch), row.queryMatch ? `query=${JSON.stringify(row.queryMatch)}` : '', row.note].join('  '));
      }
      return;
    }
    if (command === 'off') {
      const id = args[0];
      if (!id) throw new Error('Usage: off <id>');
      await prisma.foodHotfix.update({ where: { id }, data: { active: false } });
      console.log(`Turned off ${id}.`);
      return;
    }
    if (command === 'add') {
      const [action, recordMatch] = args;
      const note = flag(args, 'note');
      if (!action || !recordMatch || !note) throw new Error('Usage: add <block|review|replace> "<record words or id:...>" --note "..."');
      const per100g = flag(args, 'per100g');
      const numbers = per100g?.split(',').map(Number);
      const replacement = numbers && numbers.length === 4
        ? { kcal: numbers[0], proteinG: numbers[1], carbsG: numbers[2], fatG: numbers[3], ...(flag(args, 'source') ? { sourceName: flag(args, 'source') } : {}) }
        : null;
      const row = { id: 'new', action, recordMatch, queryMatch: flag(args, 'query'), replacement, note };
      const [parsed] = parseHotfixRows([row]);
      if (!parsed || parsed.action !== action) throw new Error('That fix would not apply as written. Check the action, words and --per100g kcal,protein,carbs,fat.');
      const days = Number(flag(args, 'expires-days') ?? 0);
      const created = await prisma.foodHotfix.create({
        data: {
          action,
          recordMatch,
          queryMatch: row.queryMatch,
          replacement: replacement ?? undefined,
          note,
          reportRef: flag(args, 'report'),
          expiresAt: days > 0 ? new Date(Date.now() + days * 86400000) : null,
        },
      });
      console.log(`Added ${created.id}. Live within about a minute.`);
      return;
    }
    throw new Error('Commands: list, add, off');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : 'food-hotfix failed');
  process.exit(1);
});
