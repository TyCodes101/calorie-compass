# Load test (2026-12-04)

Two parts: the plain backend routes, load-tested locally, and the AI logging route, measured from the simulated-user runs against preview deployments. AI routes were not load-tested directly, because every request spends real OpenAI money and previews share the production database.

## Backend routes (History, Today, save, edit, delete)

**Setup:** a production build (`next build && next start`) on a 4-core container with Postgres 16 holding 2,000 users, 600,000 meals and 1.8 million food items (`scripts/db/perf-seed.sql`, with the migration from this PR). `scripts/load/backend-load-test.mjs` runs N virtual users, each signed in as its own seeded user from its own IP, with about one action per second each: 35% History (30% of those also load an older page), 35% Today, 30% save a meal (half then edit it), then delete it. Rate limiting ran through the Postgres counter store, as in production.

| Concurrent users | Requests/s | History p50 / p95 | Today p50 / p95 | Save p50 / p95 | Errors |
| --- | --- | --- | --- | --- | --- |
| 100 | 144 | 13 / 28 ms | 10 / 29 ms | 23 / 60 ms | none |
| 300 | 257 | 222 / 753 ms | 294 / 772 ms | 646 / 1,248 ms | none |

- At 100 concurrently active people (which already means thousands of daily users), every route answers in well under 100 ms at p95.
- At 300 the single server process tops out at about 250 requests a second. During that run the Node process was at 220% CPU while Postgres sat at 10 to 20% per connection, so the limit is the app server, not the database. On Vercel each function instance has its own CPU and instances are added as traffic grows, so this isn't a ceiling in production.
- Rate limits behaved: with no think time, one user saving nonstop got 429 after 60 writes a minute, as configured. With realistic pacing, nobody hit a limit.
- Prisma held 9 connections (its default for 4 CPUs). On Vercel each instance opens its own pool, so `DATABASE_URL` must be Neon's **pooled** (`-pooler`) string, which accepts up to 10,000 client connections. Migrations use `DATABASE_URL_UNPOOLED`.

Reproduce:

```bash
psql "$LOCAL_URL" -f scripts/db/perf-seed.sql
# map seeded users to guest sessions (local throwaway database only)
psql "$LOCAL_URL" -c "UPDATE \"User\" SET email = (substr(md5(id),1,8)||'-'||substr(md5(id),9,4)||'-4'||substr(md5(id),14,3)||'-a'||substr(md5(id),18,3)||'-'||substr(md5(id),21,12))||'@guest.caloriecompass.local' WHERE id LIKE 'u%'"
DATABASE_URL="$LOCAL_URL" npx next build && DATABASE_URL="$LOCAL_URL" npx next start -p 3456 &
LOAD_USERS=100 LOAD_SECONDS=30 LOAD_THINK_MS=1000 node scripts/load/backend-load-test.mjs
```

The script refuses any host other than localhost unless `LOAD_ALLOW_REMOTE=yes`.

## AI meal logging (`/api/meal-assistant`)

From the last eight simulated-user runs (141 meals each, 4 at a time, real OpenAI and nutrition lookups):

| | p50 | p95 |
| --- | --- | --- |
| Time to log one described meal | 9.0 to 10.6 s | 15 to 23 s |

- This is the slowest thing in the app by far, and it was already this slow before this PR's changes.
- Each request makes about 3 gpt-4.1-mini calls, and each call takes about 3 to 7 seconds (`openai.intent` timings in the logs) even though it returns only 35 to 200 tokens. The calls run one after another, so their latency adds up.
- Cost isn't the issue: about $0.0012 per meal message.
- Fixing it is food-pipeline work (`lib/ai/runMealAssistant.ts`), which this PR stays out of. Options worth measuring there: run independent calls in parallel, stream the reply, and check whether the structured-output schema or prompt size explains the per-call time.
