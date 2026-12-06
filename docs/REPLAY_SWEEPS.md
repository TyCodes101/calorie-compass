# Replay sweeps: accuracy runs without OpenAI charges

Live sweeps (chat1000, adversarial, simulate-users) used to run against a Vercel deployment, so every
message spent real OpenAI money (a full chat1000 is about $2-3, and the nightly prod sweep ran every day).

`Replay Sweeps` (`.github/workflows/replay-sweeps.yml`) runs the app inside GitHub Actions instead and puts
`lib/testing/replay-fetch.ts` in front of every outbound call:

- **Hit**: the request (method, host, path, body; credentials and per-guest ids removed) was seen before.
  The stored answer comes back instantly. $0.
- **Miss, free provider** (USDA, FatSecret, Open Food Facts, CalorieAPI, UPC Database, Nutritionix):
  goes live and is recorded. Throttled or failed answers are never stored.
- **Miss, OpenAI**: goes live only inside the run's `live_budget_usd` (default **0**). Past it the call
  throws, the job fails, and the report lists the blocked requests, so a degraded run is never graded.

The store lives in the Actions cache (`replay-store-v1-*`). The nightly run touches it every day, so it
isn't evicted. Each run saves an updated copy.

## How to run

Actions → Replay Sweeps → Run workflow:

| Want | suite | live_budget_usd |
| --- | --- | --- |
| Free rerun of chat1000 | `chat1000` | `0` |
| First recording, or after a prompt change | `chat1000` | `3` |
| Free adversarial chat + search | `adversarial` | `0` |
| Re-record everything (fresh provider data) | any, `refresh` on | enough for the suite |

A run that only changes matching, grading, or trust logic reuses the stored model answers and costs
nothing. A change to a prompt, model, or anything the model sees misses and needs a small budget once.

## Safety

- Replay can't turn on in production: `replayModeFromEnv` refuses when `VERCEL` or `VERCEL_ENV` is set.
- Rate limits are skipped only while replay is active off Vercel (one runner IP sends every request).
- API keys in query strings are dropped from keys and from the store. The FatSecret OAuth token is never
  stored; replay hands the app a placeholder token.

## Secrets (only needed to record)

Replay-only runs work with no secrets. To record, the repository needs these Actions secrets, copied from
the Vercel production values: `OPENAI_API_KEY`, `USDA_FDC_API_KEY`, `FATSECRET_CLIENT_ID`,
`FATSECRET_CLIENT_SECRET`, `FATSECRET_SCOPE`, `CALORIE_API_KEY`, `OPENAI_FOOD_SEARCH_MODEL`,
`OPEN_FOOD_FACTS_CONTACT`.

The live sweeps in `simulate-users.yml` still exist for checking a real deployment end to end, and they
still cost money.
