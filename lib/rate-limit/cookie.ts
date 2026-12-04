import { day, fixedWindow, hour, memoryStore } from './core';
import { limits } from './config';
import { clientIp, rateIdentity } from './identity';

const local = memoryStore();

export function cookieMintRetryAfter(headers: Headers, now = Date.now()) {
  const key = 'cookie:' + rateIdentity(clientIp(headers));
  const hourly = fixedWindow(key, hour, limits.guestHour, now);
  const daily = fixedWindow(key, day, limits.guestDay, now);
  if (!local.consume(hourly)) return Math.ceil((hourly.start + hourly.duration - now) / 1000);
  if (!local.consume(daily)) return Math.ceil((daily.start + daily.duration - now) / 1000);
  return null;
}
