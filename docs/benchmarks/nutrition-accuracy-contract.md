# MacroMesh nutrition accuracy contract

## What counts

A semantic case pairs user intent with frozen source evidence, an expected outcome, and an adjudication rule. Change the food variant, serving interpretation, provider condition, or expected workflow to create a new case. Capitalization, punctuation, filler, and equivalent phrasing belong in a separate metamorphic suite. Count each semantic case once in the headline denominator.

An independent reference comes from a published label, menu, dataset record, or held-out reviewer annotation. Record its stable identifier, version or retrieval date, preparation, serving mass and units, nutrient basis, and applicable rounding. Synthetic inputs can establish deterministic behavior against hand-calculated answers. They do not measure the accuracy of a provider's food records. Split development and holdout by underlying food family and source record before tuning. Freeze prompts, expectations, source evidence, scoring, and category minima in a versioned commit. Resolve disputes against source evidence and record the rationale. Any changed expectation requires a new version and a comparable rerun of the previous version.

## Scoring

- A fully resolved case requires the correct item count, canonical identity and variant, brand or restaurant when applicable, preparation, modifiers, visible amount and unit, source identifier, label, provider basis, and scale factor. Score calories, protein, carbs, and fat and include fiber, sugar, and sodium only when present in the reference. Use the source's serving and label precision. For v1 compare against the hand-calculated fixture values at the API's two-decimal serialization precision. In the ounces fixture, the stated source mass of 113.398 g serializes as 113.40 g.
- A clarification passes when a material detail is missing and the question targets that detail without presenting unsupported nutrition as resolved. A review or estimate passes only when a suitably sourced exact result is unavailable, the relevant assumption is visible and editable, and the label reflects the evidence. Report clarification and estimate safety separately from exact nutrition.
- For an outage case, inject the failure and require the warranted structured fallback, visible review or estimate, or an appropriate question. Outages in live canaries are reported as unavailable. Missing results on exact cases count as failures. An unsupported-conversion case in v1 requires the resolver to return no candidate because the synthetic source supplies no conversion and the test supplies no fallback.
- Full end-to-end cases also require correct review state and explicit save, preservation of source and basis through persistence, a correction to the intended item only, no duplicate on retry, matching history and dashboard totals, and user isolation. Count the case as passed only when every applicable check passes.
- Critical errors include an incompatible identity, serving, modifier, or nutrient basis shown as Verified or Matched, a trusted materially wrong nutrient total, a duplicate correction, incorrect saved or dashboard totals after a successful update, and user-data leakage. A release corpus must have zero critical silent errors.

The broad target is at least 99.9% unrounded raw correctness, calculated as passed divided by all frozen eligible cases, with explicit per-category minima and no skips. Report counts by category, severity, and source. Publish a one-sided exact 95% binomial error bound only for an independently sampled, representative evaluation with the sampling design documented. For zero failures in n such observations, the upper error bound is 1 − 0.05^(1/n). The curated v1 pilot and legacy regression expansions have no interpretable population confidence interval.

## Pilot v1.0.0 scorecard

The pilot contains 12 hand-authored development cases, 12 unique scenario keys, zero metamorphic variants and zero independent holdout observations. The test supplies a synthetic provider record, then runs the app's query normalization, provider serving conversion, search ranking, and chat review adapter. Expectations are hand-calculated from the stated synthetic label before running the benchmark. Preparation cases inject a higher-confidence contradictory record. The test verifies the requested fixture was exercised. Every case must pass the pilot gate. The corpus does not exercise classifier output, full assistant turns, persistence, dashboard aggregation, client rendering, or live provider coverage. The existing release tests cover parts of those layers.

| Pilot category | Before | After |
| --- | ---: | ---: |
| Mass conversion | 1/4 | 4/4 |
| Count | 2/2 | 2/2 |
| Household | 2/2 | 2/2 |
| Unsupported conversion | 2/2 | 2/2 |
| Preparation identity | 2/2 | 2/2 |
| **Overall** | **9/12 (75%)** | **12/12 (100%)** |

Exact-result cases improved from 7/10 to 10/10. Unsupported conversions passed 2/2 in both runs. By fixture source, synthetic-commercial went from 3/6 to 6/6 and synthetic-structured stayed at 6/6. By severity, critical cases went from 5/8 to 8/8 and major cases stayed at 4/4. Trusted critical errors fell from three to zero in the pilot. All three failures came from using the entire label serving's weight as though it were the weight of one piece, which divided calories and macros by the piece count a second time. The fix uses the entire serving's gram weight once for both gram and ounce requests.

The broad target still lacks evidence. Open categories include independently referenced barcode, restaurant and packaged variants, recipes, multi-item meals, clarification and outage handling, corrections, persistence, dashboard totals, cross-client behavior, and representative holdout sampling.

## Legacy regression audit

The frozen legacy report contains 1,000 rows, 143 distinct prompt strings, and 148 distinct category/mode/prompt combinations. There are 852 repeated result payloads when only generated row IDs are ignored. Collapsing wrapper text and equivalent aliases within each seed mode gives 49 seed-level assertion scenarios under this counting rule. The breakdown is nine branded identities, five restaurant identities, six generic-risk foods, eight typo inputs, seven ambiguity prompts, three validation scenarios, and 11 golden behaviors. That is 14 product/menu identities in the core lookup set. The six generic foods are scored for risk rather than independently sourced nutrients. The golden rows overlap with several of these identities.

| Legacy mode | Rows | Checked behavior |
| --- | ---: | --- |
| Lookup | 400 | Brand/menu name containment and allowed labels |
| Generic risk | 150 | Plausibility of prebuilt items |
| Typo | 250 | Brand hint after normalization |
| Ambiguity | 150 | Clarification with no resolved items |
| Validation | 39 | Risk flags on prebuilt bad data |
| Golden | 11 | Nine food outcomes with calorie/protein bands and two clarifications |

The golden food scenarios explicitly cover four serving cues with different meanings: pack, large, unitless two, and ounces. The benchmark does not establish four independently verified conversions. Wrappers such as “one” do not require serving-field agreement. Five golden rows run assistant logic, six use lookup, and zero rows test the complete save-to-dashboard workflow. The separate food-world, conversation fuzz, assistant, restaurant, provider, serving, and state suites remain regression evidence. Their generated variants and mocks should not be summed into a headline accuracy rate.

## Corpus v2 before and after

Corpus v2 has 285 frozen synthetic scenarios across identity, variant, preparation, brand, modifier, quantity, unit, basis, split, memory, outage, and plausibility risks. Each scenario injects at least one tempting adversarial candidate through the Food Intelligence provider seam. `npm run accuracy:v2` runs the semantic cases and a separate metamorphic suite with 60 seeds and text-only variants. Metamorphic results are not included in the semantic-case denominator.

The initial development baseline and current scorecard are recorded in `docs/benchmarks/never-wrong-food-inventory.md`. The current run passed 119/285 semantic cases (41.8%) and had 37 critical silent errors. The metamorphic run had 60/60 stable seeds and 360/360 stable text variants. Forty-eight `expected_fail` markers were removed because those cases now pass; 166 failures remain, including critical cases listed in the inventory and PR. These results do not meet the 98% accuracy or zero-critical-error acceptance targets. These authored synthetic records test deterministic pipeline behavior. They do not measure live provider accuracy or independent holdout accuracy and have no interpretable population confidence interval. Never change a frozen expectation just to make the score improve.

## Running the checks

- Run `npm run accuracy:nutrition` for the pilot or `npm run accuracy:nutrition -- -t mass-sticks` for one case. Set `NUTRITION_CORPUS_REPORT` to an explicit JSON file path to write the full scored report. Focused runs leave reports alone.
- Run `npm run test:release-food` for the integrated CI gate. Run `npm run benchmark:nutrition` for the legacy expansion. Set `NUTRITION_LEGACY_REPORT_DIR` to opt in to legacy JSON and Markdown regeneration.
- For live environment health, run `npm run check:food-pipeline -- --live` with authorized configuration. For read-only HTTP checks, set `PREVIEW_BASE_URL` to the approved environment and run `npm run smoke:preview`. Supply protection bypass through the existing environment configuration only. Live results and latency belong in a dated canary record, outside the deterministic score.
