# Food reliability preview verification

The first #96 preview used the isolated database before its smoke test. [Isolation probe](https://github.com/TyCodes101/calorie-compass/actions/runs/47577814341/job/145855090449)

The adversarial run uses the same provider behavior as the app, with an additional preview-only safeguard for uncached USDA calls. Across preview instances, requests reserve a database slot at least 12.2 seconds apart, and each deployment can reserve at most 390 calls. The primary Food Search lookup can once wait up to six seconds for a nearby slot. Other lookups fall through immediately when a slot is unavailable. A successful reservation is required for every outbound call. Production and cache hits use their existing paths. The run must still meet the accuracy bars.

## First isolated adversarial cycle

Search hit its two-hour limit after 313 of 376 cases. The partial results recorded 224 right, 84 empty, one flagged critical and four transport timeouts. The critical was a Premier Nutrition Corporation record that did not identify the Premier Protein brand on its label. The same query was right on the saved production baseline. The grader counted “snickers bar” as right while the first result was a pumpkin Snickers variant. The search log did not establish an Open Food Facts 429. [Search](https://github.com/TyCodes101/calorie-compass/actions/runs/47578872665/job/145858484920)

Chat completed 127 cases with zero confidently wrong and 86 transport timeouts. Both jobs passed the database probe before running. The run left two of the earlier sauce cases unobserved when search timed out. [Chat](https://github.com/TyCodes101/calorie-compass/actions/runs/47578872665/job/145858484909)

The follow-up rejects unrequested Snickers variants and requires the Premier Protein product brand in the returned name or brand field. It also removes the retry wait from the preview quota gate while keeping the outbound limit. The reason for all transport timeouts remains unverified. A fresh isolated cycle must pass before catalog landing.

## Second isolated adversarial cycle

The reviewed code passed lint, typecheck, 4,503 tests, 830 accuracy-gate cases, food release checks, build with migrations disabled, and the secret scan. Its preview passed the database probe and smoke before this opt-in. [Pre-sweep smoke](https://github.com/TyCodes101/calorie-compass/actions/runs/47602339101)

Compare search with the saved main run, including the full six-query replay and checks for transport errors and rate limits. Confirm chat coverage before counting zero confidently wrong as a pass. Run simulations after both adversarial jobs finish and the daily budget permits.

The second search completed all 376 cases with 249 right, 126 empty, one flagged critical and zero transport errors. The six original critical cases returned three right or Estimated results and three empty results. The search grader flagged Reese’s Pieces candy because the printed USDA name split the product phrase with a comma. A Reese’s Pieces cookie appeared immediately below. The follow-up preserves the candy name in display text and excludes a different preparation unless it was requested. The 126 empties exceeded the 110 ceiling. The log did not establish an Open Food Facts 429. [Second search](https://github.com/TyCodes101/calorie-compass/actions/runs/47602742191/job/145934431196)

## Third isolated adversarial cycle

The candidate includes the main meal-contract integration, the original-message amount guard and the optional product-brand field. The merged code passed 4,623 tests and 832 accuracy cases. The expanded suite from main has 436 search and 167 chat cases. The isolated preview passed its guard and smoke before opt-in. [Pre-sweep smoke](https://github.com/TyCodes101/calorie-compass/actions/runs/47615969677)

Second chat passed all 127 cases with zero independently flagged confident errors and zero transport errors. The third run checks the updated trust pipeline and the Reese’s Pieces regression on the same isolated setup. [Second chat](https://github.com/TyCodes101/calorie-compass/actions/runs/47602742191/job/145934430979)

Third search completed 436 cases with 310 right, 125 empty, one critical query and zero transport errors. The threshold is 110 empties. The remaining wrong query, “100 Grand Bar,” was parsed as 100 servings. Item-level safety corrected portions while the search summary retained macro totals for the inflated count. This follow-up keeps the number in the product name and updates the entire search summary when the portion changes. The older search baseline was right on this query. The expanded run did not establish an Open Food Facts 429. [Third search](https://github.com/TyCodes101/calorie-compass/actions/runs/47616281910/job/145977027774)

Third chat completed 167 cases with zero confidently wrong and zero transport errors. The search still fell short of release. The portion follow-up passed 4,626 local tests, 833 accuracy cases, and isolated smoke. The simulation on that follow-up checks chat transport and trust independently of the search gate. [Third chat](https://github.com/TyCodes101/calorie-compass/actions/runs/47616281910/job/145977027824) · [Portion-fix smoke](https://github.com/TyCodes101/calorie-compass/actions/runs/47619834804)

## Additional isolated search

The expanded third run had 100 empties in the original query set and 25 in the 60 new cases. This candidate allows the primary search request to wait once, for at most ten seconds, for the next USDA slot. The reservation interval remains 12.2 seconds, and chat and secondary USDA lookups still fall through immediately when a slot is unavailable. The search threshold remains 110 empty results and zero critical errors.