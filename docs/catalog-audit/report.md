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

## Offline scope measurement

The table exercises Food Search and the local chat fallback/provider against PR #96 at `25e24f8`, with remote lookup and model responses stubbed out. Six generic queries reached a chain in the top Food Search result. On the main baseline, 22 reached a branded top result, including an Estimated latte. Menu scan returned zero items without chain context across all 29 queries. With an identified Chipotle menu, "white rice" resolved to the Chipotle row.

Fluid-ounce servings are held back. Catalog scaling can preserve a same-unit fluid-ounce serving, but a chat path calls scaling with quantity 1 and the row's serving unit. A 16 fl oz row would be reduced to 1 fl oz. An offline slice cannot certify volume-only rows across all consumers.

The shared scope module covers brand and signature cues. Landing must also verify the independent Food Search scorer against generic variations such as "grande latte" and "slider." Removing aliases alone may still permit canonical-name and token matches.

| Query | Food Search top branded result | Shared matcher top branded row | Chat catalog/provider branded items |
|---|---|---|---|
| fries | — | Chick-fil-A Waffle Fries | — |
| french fries | — | Chick-fil-A Waffle Fries | — |
| chicken | — | Chipotle chicken | Chipotle chicken |
| cheese | — | Chipotle cheese | Chipotle cheese |
| lettuce | — | Chipotle lettuce | Chipotle lettuce |
| white rice | — | Chipotle white rice | Chipotle white rice |
| drink | — | McDonald's Soft Drink | McDonald's Soft Drink |
| coke | — | McDonald's Soft Drink | — |
| sprite | — | McDonald's Soft Drink | McDonald's Soft Drink |
| latte | — | Starbucks Caffe Latte Tall | Starbucks Caffe Latte Tall |
| grande latte | Starbucks Caffe Latte Grande (Restaurant verified) | Starbucks Caffe Latte Grande | Starbucks Caffe Latte Grande |
| chicken sandwich | — | Chick-fil-A Chicken Sandwich | Chick-fil-A Chicken Sandwich |
| spicy chicken sandwich | — | Wendy's Spicy Chicken Sandwich | Wendy's Spicy Chicken Sandwich |
| cheeseburger | — | McDonald's Cheeseburger | McDonald's Cheeseburger |
| hamburger | — | — | — |
| bacon cheeseburger | — | Wendy's Jr. Bacon Cheeseburger | Wendy's Jr. Bacon Cheeseburger |
| pepperoni pizza | — | Domino's Pepperoni Pizza Slice | Domino's Pepperoni Pizza Slice |
| slider | White Castle Original Slider (Restaurant verified) | White Castle Original Slider | White Castle Original Slider |
| nuggets | — | Chick-fil-A Nuggets 8 Count | Chick-fil-A Nuggets 8 Count |
| 8 count nuggets | — | Chick-fil-A Nuggets 8 Count | — |
| orange chicken | — | Panda Express Orange Chicken | Panda Express Orange Chicken |
| turkey sub | Jersey Mike's Turkey Sub Regular (Restaurant verified) | Jersey Mike's Turkey Sub Regular | Jersey Mike's Turkey Sub Regular |
| meatball sub | Subway Meatball Marinara 6-Inch (Restaurant verified) | Subway Meatball Marinara 6-Inch | Subway Meatball Marinara 6-Inch |
| mac and cheese | Panera Mac and Cheese (Restaurant verified) | Panera Mac and Cheese | Panera Mac and Cheese |
| grilled chicken | — | — | — |
| famous bowl | KFC Famous Bowl (Restaurant verified) | KFC Famous Bowl | KFC Famous Bowl |
| medium latte | — | Dunkin' Medium Latte | Dunkin' Medium Latte |
| chips | — | Quest BBQ Protein Chips | — |
| cookies | — | Quest Cookies & Cream Protein Bar | — |

## Batch parser replay

Replayed the In-N-Out extracted text from workflow run 47555133247. With that run's source configuration, the batch parser matched the upstream 30,960-byte candidates file byte for byte. Under the merged source configuration, the batch compiler produced 10 candidate rows and marked 7 as requiring scoping. No second live request was needed.

<!-- generated quality findings -->

## Data-quality findings

Audited 119 catalog rows. 1 blocking findings.

| Check | Rows |
|---|---:|
| `ALIAS_GENERIC` | 64 |
| `ALIAS_SHARED` | 18 |
| `LABEL_MATH_POLYOL_SUSPECT` | 1 |
| `NO_RECEIPT` | 119 |
| `SOURCE_DRIFT` | 1 |
| `UNVERIFIED_BADGE` | 101 |
