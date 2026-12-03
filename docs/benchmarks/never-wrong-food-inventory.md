# Never the Wrong Food: baseline inventory

Baseline captured on codex/never-wrong-food from a clean checkout at origin/main (commit ba44945), before trust behavior changes. Inputs are frozen synthetic provider records; these results measure pipeline behavior against authored expectations, not live provider accuracy or population performance.

## Baseline score

- Semantic cases: **106/280 passed (37.9%)**.
- Critical silent errors: **77**.
- Metamorphic checks: **60 seeds, 360 text variants; 19 seeds had 39 state or identity changes**. See the separate metamorphic report.
- No live provider requests were made.

## By category

| Category | Passed | Failed |
| --- | ---: | ---: |
| basis | 4/20 | 16 |
| brand | 23/30 | 7 |
| identity | 9/40 | 31 |
| memory | 3/20 | 17 |
| modifier | 6/20 | 14 |
| outage | 0/10 | 10 |
| plausibility | 2/10 | 8 |
| prep | 18/30 | 12 |
| quantity | 2/20 | 18 |
| split | 19/30 | 11 |
| unit | 0/20 | 20 |
| variant | 20/30 | 10 |

## By failure code

| Code | Passed | Failed |
| --- | ---: | ---: |
| BASIS | 6/40 | 34 |
| BRAND | 16/20 | 4 |
| DROP | 10/10 | 0 |
| HALLUC | 0/10 | 10 |
| ID | 9/40 | 31 |
| ISO | 1/10 | 9 |
| MEM | 2/10 | 8 |
| MOD | 6/20 | 14 |
| PREP | 18/30 | 12 |
| QTY | 2/20 | 18 |
| SPLIT | 9/10 | 1 |
| SUBST | 7/10 | 3 |
| UNIT | 0/20 | 20 |
| VAR | 20/30 | 10 |

## Critical silent error cases

identity-03, identity-04, identity-05, identity-07, identity-08, identity-09, identity-12, identity-13, identity-19, identity-20, identity-21, identity-24, identity-25, identity-26, identity-27, identity-28, identity-29, identity-31, identity-33, identity-34, identity-36, identity-37, identity-40, variant-01, prep-03, prep-04, prep-07, prep-10, prep-11, brand-05, brand-23, brand-25, modifier-05, quantity-02, quantity-03, quantity-04, quantity-07, quantity-09, quantity-11, quantity-13, quantity-17, unit-01, unit-02, unit-03, unit-04, unit-05, unit-06, unit-08, unit-10, unit-11, unit-12, unit-13, unit-14, unit-15, unit-16, unit-17, unit-18, unit-19, unit-20, basis-02, basis-11, basis-13, basis-14, basis-15, basis-19, basis-20, plausibility-02, plausibility-07, split-21, split-22, split-23, split-24, split-25, split-27, split-28, split-29, split-30

## Reading this inventory

A failed case means the resolver did not match its frozen expected state, identity, amount, or nutrition. A critical silent error is a failed critical case returned as Matched or Verified. Cases use synthetic fixtures and are a deterministic regression set, not independently sampled foods.

## After scorecard

Measured after Phases 1–8 and the final Phase 9 corrections on the same synthetic provider seam. The corpus has 285 cases, five more than the initial 280-case snapshot. Current scores do **not** meet the release acceptance target.

- Semantic cases: **119/285 passed (41.8%)**.
- Critical silent errors: **37**.
- Metamorphic: **60 seeds, 360 variants; all outcomes stable**.
- Passing cases had their `expected_fail` marker removed: **48**. **166** failures remain and must be addressed before release.
- No live provider requests were made.

### By category

| Category | Before | After |
| --- | ---: | ---: |
| basis | 4/20 | 7/20 |
| brand | 23/30 | 18/30 |
| identity | 9/40 | 18/40 |
| memory | 3/20 | 8/20 |
| modifier | 6/20 | 2/20 |
| outage | 0/10 | 1/10 |
| plausibility | 2/10 | 3/10 |
| prep | 18/30 | 21/35 |
| quantity | 2/20 | 5/20 |
| split | 19/30 | 19/30 |
| unit | 0/20 | 6/20 |
| variant | 20/30 | 11/30 |

### By failure code

| Code | Before | After |
| --- | ---: | ---: |
| BASIS | 6/40 | 11/40 |
| BRAND | 16/20 | 12/20 |
| DROP | 10/10 | 10/10 |
| HALLUC | 0/10 | 1/10 |
| ID | 9/40 | 18/40 |
| ISO | 1/10 | 5/10 |
| MEM | 2/10 | 3/10 |
| MOD | 6/20 | 2/20 |
| PREP | 18/30 | 21/35 |
| QTY | 2/20 | 5/20 |
| SPLIT | 9/10 | 8/10 |
| SUBST | 7/10 | 6/10 |
| UNIT | 0/20 | 6/20 |
| VAR | 20/30 | 11/30 |

### Remaining critical silent errors

identity-07, identity-19, identity-25, identity-27, identity-31, identity-37, identity-40, prep-11, brand-05, brand-23, brand-25, modifier-05, quantity-02, quantity-09, quantity-13, quantity-17, unit-01, unit-03, unit-04, unit-05, unit-06, unit-08, unit-10, unit-11, unit-12, unit-14, unit-16, unit-18, basis-11, split-21, split-22, split-24, split-25, split-27, split-28, split-29, split-30.

The corpus failures remain release blockers. Do not treat the Phase 8 test gate or the stable metamorphic suite as evidence that the release accuracy targets have been met.
