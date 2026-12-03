import { day, fixedWindow, hour, memoryStore } from './core';
import { limits } from './config';
import { clientIp, rateIdentity } from './identity';

const local = memoryStore();

export function allowCookieMint(headers: Headers, now = Date.now()) {
  const key = 'cookie:' + rateIdentity(clientIp(headers));
  return local.consume(fixedWindow(key, hour, limits.guestHour, now))
    && local.consume(fixedWindow(key, day, limits.guestDay, now));
}
