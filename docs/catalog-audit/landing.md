# Catalog landing plan

PR #96 remained open when the plan was generated against `25e24f8`. The draft includes the audited data and a deterministic landing command. The remaining runtime integration and the preview sweep are required after #96 lands.

| Measure | PR #96 catalog | Staged plan |
|---|---:|---:|
| Active catalog rows | 119 | 127 |
| Rows with a source URL | 8 | 16 |
| Complete receipts | 0 | 10 |
| Restaurant chains with complete receipts | 0 | 1 |
| Legacy rows assigned to Estimated | 0 | 117 |
| Generic or conflicting alias strings removed | 0 | 121 |
| Unverified badge findings | 101 | 0 in the staged data |
| Candidate queries | — | 5 exact hits, 3 generic misses |

Some legacy rows await receipt-backed data. The USDA archive scan covered 447,650 publisher records. It found a strawberry Chobani yogurt record, but the catalog only says “1 container” and lacks a package weight or GTIN. Chobani publishes more than one strawberry Greek yogurt product. The audit left the record unresolved. [USDA audit run](https://github.com/TyCodes101/calorie-compass/actions/runs/47561499841) · [Chobani strawberry cup](https://www.chobani.com/products/yogurt/greek/strawberry-cup) · [Chobani strawberry blended](https://chobani.com/products/yogurt-greek-strawberry?view=away-from-home)

## Preview the data transformation

```sh
node scripts/catalog/land.mjs --input=tests/fixtures/chain-catalog/catalog-96.json --out=tmp/catalog-review
```

The test stages the exact PR #96 catalog in a temporary directory, runs the command twice, compares the resulting files, and runs the quality gate against the staged rows. The branch command is `node scripts/catalog/land.mjs --apply` after #96 merges into main and main has been merged into this branch. The command validates the reviewed input hash before writing the three files.

## Runtime integration after PR #96

- Call `isChainScopedMatch` from the shared catalog matcher. Give menu scan its independently resolved restaurant context and require a receipt before displaying “Verified.”
- Apply the same guard to Food Search's independent scorer using the original query. That scorer lives in `lib/food-search.ts`, a file outside the authorized edit set for this draft. The owner of that path must add the guard before serving these candidates.
- Check receipt and estimate status in both `scaleCatalogFood` and `localVerifiedCatalogProvider`. Search derives its badge from the scaled item's trust and source fields. The meal assistant also scales catalog rows by ID, bypassing the matcher. iOS meal review recognizes `AI_ESTIMATE` as Estimated. An untrusted item without estimate metadata renders as Needs Review. Preserve the existing optional fields and supply a plain assumption sentence for estimates.
- Exercise generic queries and explicit chain queries through Food Search, chat item resolution, and menu scan. The staged data result does not establish runtime scoping or badges.
- Run the preview adversarial search and chat checks, then the user simulations. Wait for each run to finish before starting the next.

No existing test expectations were changed in the draft. The monthly refresh schedule awaits landing.
## Draft verification

| Check | Result |
|---|---|
| Lint and TypeScript | Passed |
| Full Vitest suite | 4,148 tests passed |
| Accuracy gate | 572 tests passed |
| Food release checks | Passed |
| Main-branch catalog and candidate audit | Passed |
| Exact PR #96 snapshot before landing | Found the expected In-N-Out source drift |
| Staged catalog quality and repeat application | Passed |
| Production build | Passed with migration deployment disabled |
| Tracked-file secret scan | Passed |
| Live adversarial search, chat and simulations | Deferred until Phase 8 lands |

## Continuation staged on the current PR #96 catalog

The food-reliability branch has an offline-verified local continuation. The no-database-write constraint blocks a live test on the existing shared preview. The staged plan still targets the exact catalog at `25e24f80`. Landing is one command plus one patch after #96 is fixed. The receipt and chat/menu hooks and live gates are required before serving the staged rows.

```sh
git apply --check docs/catalog-audit/food-search-scope.patch
git apply docs/catalog-audit/food-search-scope.patch
node scripts/catalog/land.mjs --apply
```

The patch filters catalog rows using the original query before aliases, names or tokens are scored. A replay verifies that an AI rewrite naming In-N-Out does not authorize the generic words “French fries.” The in-place command checks the latest PR #96 head through GitHub and accepts it when merged or present in the draft branch's ancestry. The reviewed input hash still applies.

## Next USDA archive review

The previous Actions run covered Foundation, SR Legacy, FNDDS and Branded archives. Its matcher compared generic foods only when the catalog had a compatible 100 g reference. The continuation can now pair a reviewed description and preparation with a publisher portion and preserve the portion ID, nutrient IDs and JSON paths. Confirmed rows retain their existing nutrition within the requested rounding range. The test covers a correction, retention inside rounding, and ambiguity.

The ready-to-run rules cover large eggs, cooked white rice, grilled chicken breast without skin, oatmeal cooked with water, and unsweetened almond milk. Banana, apple, corn on the cob, rice cake and bagel need a defensible size. Dry oats, cooked pasta, butter, bread, cheese, Greek yogurt, protein bars and whey powder need a definite preparation or product. No additional receipt has been established from the staged code. [USDA FoodData Central downloads](https://fdc.nal.usda.gov/download-datasets/)

## Continuation verification

| Check | Result |
|---|---|
| Food-reliability branch | 4,405 tests and 827 accuracy-gate cases passed |
| Catalog draft | 4,156 tests and 580 accuracy-gate cases passed |
| Both branches | Lint, typecheck, release-food tests, build with migrations disabled, and secret scan passed |
| Staged catalog | 10 In-N-Out receipts, 117 estimated legacy rows and no unverified badge findings in the staged data |
| Shared previews | Live gates and runtime landing deferred because the preview request paths can write to the shared production database |
| Public archives and chain terms | Extended CI workflows prepared and tested offline. Publisher evidence still pending |
