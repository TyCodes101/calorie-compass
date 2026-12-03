import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const sources = [
  ['nutrition label boundary', 'lib/nutrition/accuracyEngine.ts', 'enforceFoodTrust'],
  ['Food Intelligence response boundary', 'lib/food-intelligence/engine.ts', 'enforceFoodTrust'],
  ['meal assistant boundary', 'lib/ai/runMealAssistant.ts', 'enforceFoodTrust'],
  ['meal assistant route', 'app/api/meal-assistant/route.ts', 'enforceFoodTrust'],
  ['food search route', 'app/api/food-search/route.ts', 'enforceFoodSearchResponseTrust'],
  ['meal parsing route', 'app/api/ai/parse-meal/route.ts', 'enforceFoodTrust'],
  ['food match route', 'app/api/food-match/route.ts', 'enforceFoodTrust'],
  ['barcode route', 'app/api/barcode-lookup/route.ts', 'enforceFoodSearchResultTrust'],
] as const;

describe('food trust boundary wiring', () => {
  it.each(sources)('%s applies the shared trust firewall', (_label, path, functionName) => {
    expect(readFileSync(path, 'utf8')).toContain(functionName);
  });
});
