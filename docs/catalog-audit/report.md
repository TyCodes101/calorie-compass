# Catalog audit

## Baseline

| Revision | Rows | Rows with a source URL |
|---|---:|---:|
| Main (`0d6a86d`) | 107 | 0 |
| Food reliability PR #96 (`25e24f8`) | 119 | 8 |

A URL alone leaves the document hash, retrieval date, and printed line unverified. The audit uses the PR #96 catalog as the landing baseline.

## Matching paths

| Entry point | Catalog path | What can give a generic query a chain result |
|---|---|---|
| Food Search | `buildFoodSearchResults` scores `getCatalogFoods` via `catalogSearchScore` in `lib/food-search.ts` | The independent scorer consumes raw catalog aliases and canonical names. The catalog matcher alone cannot enforce scoping here. |
| Nutrition provider | `localVerifiedCatalogProvider` calls `findCatalogFoodMatch` | Alias containment awards 82 points. The restaurant-brand allowlist is a separate filter applied after matching. |
| Meal assistant | `runMealAssistant` uses `getTrustedCatalogEstimate` and shared nutrition lookup | The assistant has both scored catalog lookups and direct row-ID lookups. Direct lookups bypass the scorer and rely on the caller's brand detection. `scaleCatalogFood` supplies trust and source metadata to these results. |
| Menu scan | `findOfficialDish` calls `findCatalogFoodMatch(cleanedName, chain)` | The identified chain is explicit context. Dish overlap or an exact alias qualifies the row. Menu scan assigns its own Verified label. |

Audit coverage must include all four paths. The Food Search scorer and direct chat lookups require specific verification during landing because they bypass the shared scorer.

## Baseline verification

- Lint and typecheck passed.
- Full Vitest suite passed with 4,040 tests in 140 files.
- Accuracy gate passed with 466 tests in 11 files.

<!-- generated quality findings -->

## Data-quality findings

Audited 119 catalog rows. 0 blocking findings.

| Check | Rows |
|---|---:|
| `ALIAS_GENERIC` | 66 |
| `ALIAS_SHARED` | 18 |
| `LABEL_MATH_POLYOL_SUSPECT` | 1 |
| `NO_RECEIPT` | 119 |
| `UNVERIFIED_BADGE` | 101 |
