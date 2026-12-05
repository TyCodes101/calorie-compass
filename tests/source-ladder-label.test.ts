import { describe, expect, it } from 'vitest';

import { labelRungs, outranks, rungOf } from '@/lib/nutrition/trust/sourceLadder';

describe('source ladder: scanned nutrition labels', () => {
  const label = {
    source_type: 'GENERIC_REFERENCE' as const,
    match_type: 'verified_database' as const,
    provider_used: 'nutrition-label',
    source_name: 'User-provided nutrition label',
    confidence_label: 'Verified' as const,
  };

  it('ranks a confirmed package label with barcode records', () => {
    expect(rungOf(label)).toBe('barcode');
    expect(labelRungs.has(rungOf(label))).toBe(true);
  });

  it('outranks AI estimates and generic database rows', () => {
    expect(outranks(rungOf(label), 'ai_estimate')).toBe(true);
    expect(outranks(rungOf(label), 'usda_generic')).toBe(true);
    expect(outranks(rungOf(label), 'provider_generic')).toBe(true);
  });

  it('never promotes an AI estimate that mentions a label', () => {
    expect(rungOf({ ...label, source_type: 'AI_ESTIMATE', match_type: 'ai_estimate' })).toBe('ai_estimate');
  });
});
