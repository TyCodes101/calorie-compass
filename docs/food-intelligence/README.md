# MacroMesh Food Intelligence

This directory documents the production food discovery and release QA system.

## Architecture

- [Current architecture](./CURRENT_ARCHITECTURE.md)
- [Target architecture](./TARGET_ARCHITECTURE.md)
- [Food search architecture](./FOOD_SEARCH_ARCHITECTURE.md)
- [Provider adapters](./PROVIDER_ADAPTERS.md)
- [Provider flow](./SEARCH_PROVIDER_FLOW.md)
- [Normalization](./SEARCH_NORMALIZATION.md)
- [Ranking](./RANKING.md)
- [Confidence](./CONFIDENCE.md)
- [Servings](./SERVINGS.md)
- [Corrections](./CORRECTIONS.md)
- [Trust firewall](./TRUST_FIREWALL.md)

## Operations

- [Observability](./OBSERVABILITY.md)
- [Search debugging](./SEARCH_DEBUGGING.md)
- [Testing](./TESTING.md)
- [Release gates](./RELEASE_GATES.md)
- [Security](./SECURITY.md)
- [Operations](./OPERATIONS.md)
- [Rollback](./ROLLBACK.md)

The optional preview canary uses 50 frozen queries and only checks confident identity mismatches: `PREVIEW_BASE_URL=https://<approved-preview> node scripts/never-wrong-food-canary.mjs`. Do not point it at production from CI.

The product promise is not perfect nutrition coverage. It is that MacroMesh uses the strongest available evidence, labels uncertainty honestly, requires review before save, and never silently promotes an estimate to verified data.
