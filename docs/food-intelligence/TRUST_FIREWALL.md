# Food trust firewall

The firewall checks a proposed food result against the user's food identity, requested variant, preparation, amount and unit, nutrition basis, and plausible nutrient ranges. It also checks meal coverage for missing or added ingredients and can demote disagreements between sources.

## Outcomes

- **Passed:** no blocking trust rule found; the original confidence label is preserved.
- **Demoted:** keep the candidate visible, require review, and show a short reason.
- **Rejected:** remove the incompatible candidate and ask what food or portion the user meant.

The firewall never upgrades an estimate or review result to Matched or Verified. It preserves source and nutrition-basis metadata so later serving edits can recalculate from the original evidence.

## Where it runs

- `lib/nutrition/trust/firewall.ts` is the shared food-result boundary.
- `lib/food-intelligence/engine.ts` applies it to chat resolution and saved-food revalidation.
- `app/api/food-search/route.ts` checks search results before returning them.
- `app/api/meal-assistant/route.ts` checks final meal items and records typed decisions.
- `lib/nutrition/trust/mealCoverage.ts` checks composite meals for missing or unsupported items.
- `lib/nutrition/trust/reasons.ts` owns user-facing review copy.

## Add a lexicon entry

Add only a general, evidence-backed alias or variant to `lib/nutrition/trust/lexicon.ts`. Keep the original term and its incompatible alternatives distinct. Add an adversarial test where the wrong alternative has a stronger provider score. Avoid a one-off rule that could change unrelated foods.

## Add a corpus case

Add a unique semantic case to `tests/fixtures/nutrition-corpus-v2.json`. Include at least two frozen candidates, mark an adversarial candidate, state the expected result and failure code, and set severity from the user impact. For a still-failing non-critical case, include a one-line `expected_fail_note` and add it to the PR's remaining-gaps section. Never mark a known critical silent error as acceptable. Run `npm run accuracy:v2` and `npm run test:release-food`.

## Debugging and privacy

Set `FOOD_PIPELINE_DEBUG=1` only in a non-production environment to write sanitized traces. Firewall trace entries contain failure codes, action, and provider/source type only. They do not contain raw food text. Detailed per-item `trust_trace` fields are returned only when debug is enabled outside production.
