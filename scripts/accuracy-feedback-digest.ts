/**
 * Weekly food accuracy digest from production feedback.
 *   DATABASE_URL=... npx tsx scripts/accuracy-feedback-digest.ts [days=7]
 * Writes docs/benchmarks/feedback/YYYY-WW.md and tests/fixtures/corpus/feedback/YYYY-WW.json.
 * Reads only AppEvent rows (food_reported, meal_corrected, food_report_note counts).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { PrismaClient } from '@prisma/client';

import { buildFeedbackDigest, renderFeedbackDigest } from '../lib/nutrition/trust/feedbackDigest';

async function main() {
  if (!process.env.DATABASE_URL) {
    console.log('DATABASE_URL is not set; nothing to digest.');
    return;
  }
  const days = Number(process.argv[2] ?? 7);
  const to = new Date();
  const from = new Date(to.getTime() - days * 86400000);
  const prisma = new PrismaClient();
  try {
    const rows = await prisma.appEvent.findMany({
      where: { name: { in: ['food_reported', 'meal_corrected', 'food_report_note'] }, createdAt: { gte: from, lt: to } },
      select: { name: true, props: true, occurredAt: true },
      take: 50000,
    });
    const saved = await prisma.foodItem.groupBy({
      by: ['nutritionSourceType'],
      where: { createdAt: { gte: from, lt: to } },
      _count: { _all: true },
    });
    const mealsSavedByLabel: Record<string, number> = {};
    for (const row of saved) {
      const label = row.nutritionSourceType === 'AI_ESTIMATE' ? 'estimate' : row.nutritionSourceType ? 'verified' : 'review';
      mealsSavedByLabel[label] = (mealsSavedByLabel[label] ?? 0) + row._count._all;
    }
    const digest = buildFeedbackDigest(
      rows.map((row) => ({ name: row.name, occurredAt: row.occurredAt, props: (row.props ?? {}) as Record<string, unknown> })),
      { from, to, mealsSavedByLabel },
    );
    const docDir = join(process.cwd(), 'docs/benchmarks/feedback');
    const caseDir = join(process.cwd(), 'tests/fixtures/corpus/feedback');
    mkdirSync(docDir, { recursive: true });
    mkdirSync(caseDir, { recursive: true });
    const markdown = renderFeedbackDigest(digest);
    writeFileSync(join(docDir, `${digest.week}.md`), markdown);
    writeFileSync(join(caseDir, `${digest.week}.json`), `${JSON.stringify(digest.draftCases, null, 1)}\n`);
    console.log(markdown);
    if (process.env.GITHUB_STEP_SUMMARY) writeFileSync(process.env.GITHUB_STEP_SUMMARY, markdown, { flag: 'a' });
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : 'digest failed');
  process.exit(1);
});
