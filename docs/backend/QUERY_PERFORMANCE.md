# Query performance

## Foreign key indexes (migration `20261204020000_foreign_key_indexes`)

Postgres does not index foreign key columns automatically, and the original schema never declared them. Every Prisma `include: { items: true }` (History, Today, insights, repeat meals, export) ran `WHERE "mealId" IN (...)` against **all users'** food items with a sequential scan, and every meal delete scanned the whole `FoodItem` table to cascade.

Measured on a local PostgreSQL 16 with synthetic data (2,000 users, 600,000 meals, 1.8 million food items, `scripts/db/perf-seed.sql` and `scripts/db/perf-bench.sql`):

| Query | Before | After |
| --- | --- | --- |
| One History page (50 meals and their items) | 229 ms (seq scan of 1.8M rows) | 0.9 ms |
| Delete one meal (cascade to items) | 108 ms | 0.7 ms |
| 40 newest meals by `createdAt` | 0.9 ms (bitmap scan of all the user's meals) | 0.08 ms |

The "before" cost grows with the whole user base, not with one user's data, so it gets worse with every new user.

Indexes added, all additive:

- `FoodItem(mealId)` and `FoodItem(catalogFoodId)`
- `ReusableMeal(sourceMealId)` (meal delete sets it to null)
- `ReusableMealItem(catalogFoodId)`
- `Meal(userId, createdAt)` for the recent-meals and insights queries that sort by `createdAt`

`CREATE INDEX` without `CONCURRENTLY` briefly blocks writes to each table while it builds. At current production size that is well under a second; if a table ever reaches millions of rows before this ships, build the indexes concurrently by hand first and then mark the migration applied with `prisma migrate resolve --applied`.

## Reproduce

```bash
# Throwaway local Postgres only.
export DATABASE_URL=postgresql://postgres@127.0.0.1:55432/cc DATABASE_URL_UNPOOLED=$DATABASE_URL
npx prisma migrate deploy
psql "$DATABASE_URL" -f scripts/db/perf-seed.sql
psql "$DATABASE_URL" -f scripts/db/perf-bench.sql
```

## Function region

The Neon database lives in `us-east-1`. Production logs on 2026-12-04 showed functions running in `iad1`, `sfo1` and `pdx1`. A function on the west coast pays a cross-country round trip for every query. A cold one there also hit `Timed out fetching a new connection from the connection pool` on `GET /` at 02:41 UTC; earlier it hit `Can't reach database server`.

`vercel.json` pins functions to `iad1` (Washington, D.C.), the same area as the database. Static pages and the CDN are still served worldwide. If the database ever moves, change this region to match.
