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
