import { createHash } from 'node:crypto';
import { isIP } from 'node:net';

export function rateIdentity(value: string) {
  return createHash('sha256').update(value).digest('hex');
}

export function clientIp(headers: Headers) {
  const values = ['x-vercel-forwarded-for', 'x-forwarded-for', 'x-real-ip'];
  for (const name of values) {
    const candidate = headers.get(name)?.split(',')[0]?.trim();
    if (!candidate) continue;
    const family = isIP(candidate);
    if (family === 4) return candidate;
    if (family === 6) return new URL('http://[' + candidate.split('%')[0] + ']').hostname;
  }
  return 'unknown';
}
