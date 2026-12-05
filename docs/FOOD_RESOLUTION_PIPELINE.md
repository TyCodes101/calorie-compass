# MacroMesh Food Resolution Pipeline

## Architecture

The production path is:

`iOS LogChatView` -> `POST /api/meal-assistant` -> validated request -> OpenAI structured intent -> item-by-item provider lookup -> identity and serving guardrails -> pending review card -> explicit `/api/meals` save.

OpenAI understands the request. It does not supply trusted calories or macros. Nutrition providers and the verified catalog supply nutrition; an AI estimate is the last fallback and remains visibly estimated.

## Active iOS Route

`ios/CalorieCompass/LogChatView.swift` calls `BackendService.sendMealAssistant`, which posts to `api/meal-assistant` using `AppConfig.current.backendBaseURL`. TestFlight uses the production URL in `AppConfig`; local overrides use the bundle or launch environment value `CALORIE_COMPASS_BASE_URL`.

The response contains the assistant decision, itemized meal, totals, confidence, and `next_state`. iOS renders each source/confidence label in the review card. Nothing is saved until the explicit save action calls `/api/meals` with the pending meal id/version and idempotency key.

## Environment

Copy `.env.example` to `.env.local` for local development. Next.js loads `.env.local` from the application root (`C:\Users\tyler\calorie-compass`). Keep it ignored and untracked.

Required for the primary AI path:

- `OPENAI_API_KEY` (server-only)
- `OPENAI_MEAL_MODEL` (optional; defaults to `gpt-4.1-mini`)
- `OPENAI_FOOD_INTELLIGENCE_TIMEOUT_MS` (optional; defaults to 4500 ms)

Provider configuration:

- `USDA_FDC_API_KEY` is canonical; `FDC_API_KEY` remains a compatibility alias.
- `NUTRITIONIX_APP_ID` and `NUTRITIONIX_API_KEY` are optional. Missing or partial credentials report `nutritionix_not_configured` and are not retried.
- `FATSECRET_CLIENT_ID` and `FATSECRET_CLIENT_SECRET` are optional server-only credentials. `FATSECRET_SCOPE` defaults to `basic`; use `premier` or add `barcode` only when the account grants those entitlements. `FATSECRET_REGION` defaults to `US`.
- `CALORIE_API_KEY` is optional and server-only. A missing key disables only this provider. `CALORIE_API_ENABLED` defaults to true when a key is configured, and `CALORIE_API_TIMEOUT_MS` defaults to 3500 ms.
- Open Food Facts is enabled by default, requires no key, and uses a descriptive server-side user agent. Text and barcode candidates still pass the same identity, serving, and plausibility gates as every provider.
- UPC Database is disabled by default. When deliberately configured, it can recover barcode title/brand metadata only after every direct nutrition provider misses.
- `ALLOW_MOCK_MEAL_PARSER` defaults to false and is ignored in production. Tests set it explicitly through the test setup.
- `FOOD_PIPELINE_DEBUG` is development-only response tracing; production logs remain sanitized.

## Checker

Run from the repository root:

```bash
npm run check:food-pipeline
npm run check:food-pipeline -- --live
```

The default command only reports presence/configuration and never makes network calls. `--live` performs explicit health requests for configured providers. It never prints credential values or response bodies.

## Provider Priority and Labels

1. User-provided nutrition label or barcode.
2. Local verified catalog, including exact official restaurant and branded records.
3. USDA FoodData Central.
4. Open Food Facts community data for eligible packaged products.
5. FatSecret Platform when configured.
6. Calorie API when configured and its candidate passes identity, serving, and nutrition plausibility gates.
7. Configured commercial provider.
8. A cautious AI estimate only when no reliable provider match exists.

`Verified` is reserved for an exact authoritative record, `Matched` is used for strong database matches such as USDA, `Estimated` is used for AI or derived approximations, and `Needs Review` is used for ambiguity or identity/serving conflicts. An AI estimate can never become `Verified`.

## Choosing the Nutrition Source

| Food | Preferred evidence | When it is unavailable |
| --- | --- | --- |
| Generic ingredients | USDA Foundation Foods for suitable basic foods. Match raw versus cooked and use the matching edible weight. Use FNDDS for prepared foods and documented portions. | Use another appropriate USDA record or label the approximation. |
| Packaged food | The current label for the exact barcode, flavor, market, and serving. USDA Branded or a commercial barcode entry can supply the label data. | Scan the label or let the user confirm an identified item. A product name found from barcode metadata needs review. |
| Chain menu item | The restaurant's published nutrition for the item, preparation, size, and applicable market. | Show a reviewable estimate or ask about the one detail that would materially change it. |
| Independent restaurant or custom order | Nutrition published by the restaurant for that dish, or a portion and recipe supplied by the restaurant or user. | Use the menu to identify the dish. Show a range when the portion or recipe is uncertain. |

FoodData Central includes analytically derived Foundation Foods, compiled FNDDS records, and manufacturer label data in its Branded collection. MacroMesh retains the FDC ID and distinguishes a manufacturer label from a Foundation record in its source notes. [USDA data types](https://fdc.nal.usda.gov/data-documentation/)

A GTIN identifies a product variant. A registry or menu feed can supply identity without authoritative nutrition. Toast's menu data can include a calorie field and allows it to be empty. The FDA's U.S. menu labeling requirements generally apply to standard items at qualifying chains with 20 or more locations. [GS1 barcode FAQ](https://www.gs1us.org/faqs/gs1-company-prefix-barcodes-and-indentification) · [Toast MenuItem](https://doc.toasttab.com/openapi/menus/tag/Data-definitions/schema/MenuItem/) · [FDA menu labeling](https://www.fda.gov/food/nutrition-food-labeling-and-critical-foods/menu-labeling-requirements)

Cronometer separates common-food references from curated package labels. MacroFactor puts database matches and editable amounts on a review plate before saving. MyFitnessPal lets users replace a barcode match and report an inaccurate record. MacroMesh uses the same safeguards of visible provenance, editable portions, and a way to correct the selected food. [Cronometer data sources](https://support.cronometer.com/hc/en-us/articles/55829140616212-Data-Sources) · [MacroFactor food logging](https://help.macrofactorapp.com/en/articles/215-how-to-log-food-in-macrofactor) · [MyFitnessPal barcode corrections](https://support.myfitnesspal.com/hc/en-us/articles/360032270912-The-barcode-scanner-returned-the-wrong-item)

For commercial coverage, benchmark the existing FatSecret adapter first and compare it with Nutritionix on U.S. barcode and chain-menu misses. Edamam is another candidate where richer search or diet metadata is useful. Rank feeds by exact label and serving agreement, correct abstention, and permission to keep user-confirmed nutrition in meal history. Vendor coverage counts alone do not establish accuracy on MacroMesh's foods. [FatSecret barcode lookup](https://platform.fatsecret.com/docs/v3/food.find_id_for_barcode) · [Nutritionix API](https://docx.syndigo.com/developers/docs/nutritionix-api-guide) · [Edamam Food Database API](https://developer.edamam.com/food-database-api)

## Failure Behavior and Mock Policy

OpenAI failures have typed reasons such as `missing_api_key`, `timeout`, `rate_limited`, `invalid_json`, or `unsafe_schema`. Provider failures are recorded as not configured, no match, or unavailable. If a reliable match is not possible, the user gets clarification or an explicitly reviewable estimate. Production never silently substitutes `getMockParsedMeal`.

The mock parser exists for deterministic unit tests and may be enabled locally only with `ALLOW_MOCK_MEAL_PARSER=true` outside production.

## Observability

Each meal-assistant request gets an `x-macromesh-request-id` response header. Sanitized server logs record route version, AI attempt/result/reason, provider attempts/results, selected provider, estimate/mock usage, clarification, and duration. Raw keys, authorization headers, and raw meal text are not logged. Development may opt into a `pipeline_debug` response field with the same sanitized trace.

## Vercel Checklist

Set provider credentials only in the intended Vercel environments and redeploy after changing them. Preview does not need production credentials unless live preview verification is intentional. The iOS binary contains no provider credentials.

See [NUTRITION_PROVIDER_INTEGRATION.md](./NUTRITION_PROVIDER_INTEGRATION.md) for endpoint, scope, cache, deployment, rotation, and rollback details.

## Manual TestFlight QA

Verify restaurant, branded, generic, modifier, typo, multi-item, correction, macro-question, review, repeated-save, save-failure, and stale-state cases. Confirm every item remains itemized, source labels are honest, review stays visible, and repeated confirmation does not create a duplicate history entry.

## Known Limitations

Homemade meals and unfamiliar foods can still require estimates or clarification. Provider freshness and restaurant coverage depend on available data sources; the pipeline prevents silent substitution but cannot guarantee perfect nutrition for every food.

## December 5 draft verification

The synced food-reliability branch passes lint, typecheck, all 4,405 tests, the 827-test accuracy gate, and the food release checks. The production build was verified with migrations disabled. Offline regressions cover both condiment substitutions, both Premier Protein brand collisions, the liquid USDA serving basis, and the unrequested Snickers Minis format. An exact mini request remains an estimate when the catalog has no label receipt.

The prior live search measured 285 right, 85 empty and six critical across 376 queries. Two other sweep workflows overlapped that run. The available search log does not establish an Open Food Facts HTTP 429, so the cause of the higher empty count is unconfirmed. [Prior search run](https://github.com/TyCodes101/calorie-compass/actions/runs/47538213400/job/145730333469)

A fresh live result requires an isolated preview. On the existing preview, external lookup caching can upsert data into the shared production database, and chat with a guest session can create an account there. The current result is offline verification.

Phase 6 provider head-to-head remains deferred. The merge order is #96 first, then #102.
