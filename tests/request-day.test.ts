import { describe, expect, it } from 'vitest';

import { calendarDayInTimeZone, normalizeTimeZone } from '@/lib/request-day';

describe('request day', () => {
  // 8:30 PM Eastern on Dec 2 is already Dec 3 in UTC.
  const eveningInNewYork = new Date('2026-12-03T01:30:00.000Z');

  it('files an evening meal in the Americas under the local day, not the UTC day', () => {
    expect(calendarDayInTimeZone(eveningInNewYork, 'America/New_York')).toBe('2026-12-02');
    expect(calendarDayInTimeZone(eveningInNewYork, 'America/Los_Angeles')).toBe('2026-12-02');
  });

  it('moves ahead for zones east of UTC', () => {
    expect(calendarDayInTimeZone(new Date('2026-12-02T23:00:00.000Z'), 'Asia/Tokyo')).toBe('2026-12-03');
  });

  it('falls back to the UTC day without a usable time zone', () => {
    expect(calendarDayInTimeZone(eveningInNewYork, null)).toBe('2026-12-03');
    expect(normalizeTimeZone('Not/AZone')).toBeNull();
    expect(normalizeTimeZone('')).toBeNull();
    expect(normalizeTimeZone(' America/Chicago ')).toBe('America/Chicago');
  });
});
