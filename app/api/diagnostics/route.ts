import { z } from 'zod';
import { bodyErrorResponse, boundedJson } from '@/lib/rate-limit/body';
import { guardRoute } from '@/lib/rate-limit/route';
import { apiFailure, log } from '@/lib/observability/log';

const version = z.string().regex(/^\d+(?:\.\d+){0,3}$/);
const routes = z.enum(['dashboard', 'meals', 'assistant', 'search', 'profile', 'session', 'other']);
const frameOffsets = z.array(z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)).max(8);
const entry = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('backend'), route: routes, status: z.number().int().min(0).max(599) }).strict(),
  z.object({ kind: z.literal('crash'), signal: z.number().int().min(0).max(255), exception: z.number().int().min(0).max(255), frameOffsets }).strict(),
  z.object({ kind: z.literal('hang'), durationMs: z.number().int().min(0).max(3_600_000), frameOffsets }).strict(),
]);
const payload = z.object({ appVersion: version, build: version, osVersion: version, events: z.array(entry).min(1).max(12) }).strict();

export async function POST(request: Request) {
  const limited = await guardRoute(request, 'diagnostics');
  if (limited) return limited;
  try {
    const parsed = payload.safeParse(await boundedJson(request, 4 * 1024));
    if (!parsed.success) return Response.json({ error: 'The diagnostic report could not be read.' }, { status: 400 });
    const { appVersion, build, osVersion, events } = parsed.data;
    for (const event of events) {
      if (event.kind === 'backend') log.error('ios.diagnostic', { appVersion, build, osVersion, ...event });
      else {
        const { frameOffsets, ...summary } = event;
        log.error('ios.diagnostic', { appVersion, build, osVersion, ...summary, frameOffsets: frameOffsets.join(',') });
      }
    }
    return Response.json({ ok: true });
  } catch (error) {
    return bodyErrorResponse(error) ?? apiFailure('/api/diagnostics');
  }
}
