import { describe, expect, it } from 'vitest';

import { findCatalogFoodByBestMatch } from '@/lib/nutrition/catalog';

describe('catalog flavors', () => {
  it('does not log the Quest Chocolate Chip Cookie for "quest cookies and cream" (adversarial sweep c152)', () => {
    expect(findCatalogFoodByBestMatch('quest cookies and cream')?.id ?? null).not.toBe('quest_chocolate_chip_cookie');
  });

  it('still finds the cookie when it is what the person named', () => {
    expect(findCatalogFoodByBestMatch('quest chocolate chip cookie')?.id).toBe('quest_chocolate_chip_cookie');
    expect(findCatalogFoodByBestMatch('quest cookie')?.id).toBe('quest_chocolate_chip_cookie');
  });
});
