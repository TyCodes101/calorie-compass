export function startOfDayUtc(input: Date | string = new Date()) {
  const date = new Date(input);
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

export function addDaysUtc(input: Date | string, days: number) {
  const date = startOfDayUtc(input);
  date.setUTCDate(date.getUTCDate() + days);
  return date;
}

export function isoDay(input: Date | string = new Date()) {
  return startOfDayUtc(input).toISOString().slice(0, 10);
}

export function getPastSevenDays(input: Date | string = new Date()) {
  return Array.from({ length: 7 }, (_, index) => addDaysUtc(input, index - 6));
}

/**
 * A `date` a client may send for a meal or weigh-in: a calendar day (`YYYY-MM-DD`) or an ISO timestamp, within
 * years a real log can have. Anything else used to reach the database as an Invalid Date and fail as a 500.
 */
export function isValidLogDateInput(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}(?:[T ][\d:.]+(?:Z|[+-]\d{2}:?\d{2})?)?$/.test(value.trim())) return false;
  const parsed = new Date(value.trim());
  if (Number.isNaN(parsed.getTime())) return false;
  const year = parsed.getUTCFullYear();
  return year >= 2000 && year <= 2100;
}
