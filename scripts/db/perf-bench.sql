\timing off
-- History page: 50 newest meals for one user, then their items (what Prisma's include runs)
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, SUMMARY ON)
SELECT * FROM "FoodItem" WHERE "mealId" IN (SELECT id FROM "Meal" WHERE "userId"='u777' ORDER BY date DESC, "createdAt" DESC, id DESC LIMIT 51);
-- Recent meals by createdAt (lib/history.ts, insights)
EXPLAIN (ANALYZE, COSTS OFF, SUMMARY ON)
SELECT id FROM "Meal" WHERE "userId"='u777' ORDER BY "createdAt" DESC LIMIT 40;
