import { z } from 'zod';
import { boundedJson, bodyErrorResponse, BoundedBodyError } from '@/lib/rate-limit/body';
import { day, fixedWindow } from '@/lib/rate-limit/core';
import { limitRequest } from '@/lib/rate-limit/policy';
import { sharedCounterStore } from '@/lib/rate-limit/store';
import { prisma } from '@/lib/prisma';
import { bucketKcal, reportLabels, reportReasons, reportRungs } from '@/lib/nutrition/trust/feedback';

const mode = z.enum(['guest', 'account']);
const step = z.enum(['welcome', 'about', 'goal', 'reminders']);
const source = z.enum(['chat', 'search', 'barcode', 'label', 'quick_add', 'custom', 'repeat', 'restaurant_menu']);
const itemCountBucket = z.enum(['1', '2-3', '4+']);
const slot = z.enum(['breakfast', 'lunch', 'dinner', 'weighIn']);
const boolean = z.boolean();
// Food feedback: a normalized food name and bucketed calories only, never what the person typed.
const foodPath = z.enum(['search', 'chat', 'barcode']);
const label = z.enum(reportLabels);
const rung = z.enum(reportRungs);
const foodKeyProp = z.string().max(80).regex(/^[a-z0-9 ]*$/);
const kcal = z.number().finite().min(0).max(20000).transform(bucketKcal);
const events = {
  app_first_open: { sessionMode: mode },
  app_open: { sessionMode: mode },
  onboarding_started: {},
  onboarding_step_completed: { step },
  onboarding_completed: { goal: z.enum(['lose', 'maintain', 'gain']), remindersOn: boolean },
  onboarding_skipped: { atStep: step },
  ai_consent_answered: { granted: boolean },
  meal_review_shown: { source, itemCountBucket },
  meal_saved: { source, itemCountBucket, edited: boolean, isFirstMeal: boolean },
  meal_save_failed: { category: z.enum(['offline', 'timeout', 'server', 'validation']) },
  meal_corrected: {
    kind: z.enum(['portion', 'food', 'macro', 'delete']),
    path: foodPath,
    label,
    rung,
    kcalBefore: kcal,
    kcalAfter: kcal,
    foodKeyBefore: foodKeyProp,
    foodKeyAfter: foodKeyProp,
  },
  food_reported: {
    path: foodPath,
    reason: z.enum(reportReasons),
    label,
    rung,
    sourceType: z.enum(['OFFICIAL_RESTAURANT', 'GENERIC_REFERENCE', 'AI_ESTIMATE']),
    queryHash: z.string().regex(/^[0-9a-f]{16}$/),
    foodKey: foodKeyProp,
  },
  reminder_toggled: { slot, on: boolean },
  reminder_opened: { slot },
  signed_in_with_apple: {},
  account_deleted: {},
  guest_data_deleted: {},
  review_prompt_requested: {},
} satisfies Record<string, Record<string, z.ZodType<string | boolean | number, unknown>>>;

const version = z.string().max(24).regex(/^\d{1,8}(?:\.\d{1,8}){0,3}$/).optional().catch(undefined);
const envelope = z.object({
  installId: z.string().uuid(),
  appVersion: version,
  build: version,
  platform: z.literal('ios').optional().default('ios'),
  events: z.array(z.unknown()).max(25),
});
const event = z.object({
  name: z.string(),
  props: z.unknown().optional(),
  occurredAt: z.string().datetime(),
  localDay: z.string().date().optional().catch(undefined),
});
const localDayEvents = new Set(['app_first_open', 'app_open', 'meal_saved']);
let reportedFailure = false;
let checkedRetentionWindow: number | undefined;

function logFailureOnce() {
  if (reportedFailure) return;
  reportedFailure = true;
  console.warn('app_events.storage_unavailable');
}

async function prune(now: number) {
  const window = fixedWindow('app-events:retention', day, 1, now);
  if (checkedRetentionWindow === window.start) return;
  if (await sharedCounterStore().consume(window)) {
    await prisma.appEvent.deleteMany({ where: { createdAt: { lt: new Date(now - 400 * day) } } });
  }
  checkedRetentionWindow = window.start;
}

export async function POST(request: Request) {
  try {
    const body = envelope.safeParse(await boundedJson(request, 64 * 1024));
    if (!body.success) return Response.json({ error: 'Invalid event batch.' }, { status: 400 });
    const { appVersion, build, platform } = body.data;
    const installId = body.data.installId.toLowerCase();
    const now = Date.now();
    const rows = body.data.events.flatMap(raw => {
      if (raw && typeof raw === 'object' && 'props' in raw &&
          new TextEncoder().encode(JSON.stringify(raw.props)).length > 2048) {
        throw new BoundedBodyError(413, 'Event properties exceed 2 KB.');
      }
      const parsed = event.safeParse(raw);
      if (!parsed.success || !Object.hasOwn(events, parsed.data.name)) return [];
      const { name, localDay } = parsed.data;
      const fields = events[name as keyof typeof events];
      const occurredAt = new Date(Math.min(now + day, Math.max(now - day, Date.parse(parsed.data.occurredAt))));
      const input = parsed.data.props;
      const props: Record<string, string | boolean | number> = {};
      if (input && typeof input === 'object' && !Array.isArray(input)) {
        for (const [key, validator] of Object.entries(fields)) {
          const prop = validator.safeParse(Object.hasOwn(input, key) ? (input as Record<string, unknown>)[key] : undefined);
          if (prop.success) props[key] = prop.data;
        }
      }
      if (localDay && localDayEvents.has(name) &&
          Math.abs(Date.parse(localDay) - Date.parse(occurredAt.toISOString().slice(0, 10))) <= day) {
        props.localDay = localDay;
      }
      return [{ installId, name, props, appVersion, build, platform, occurredAt }];
    });
    const limited = await limitRequest(request.headers, 'events', installId, { now });
    if (limited) return limited;
    if (!rows.length || !process.env.DATABASE_URL) return Response.json({ accepted: 0 }, { status: 202 });
    let accepted = 0;
    try {
      accepted = (await prisma.appEvent.createMany({ data: rows })).count;
      await prune(now);
    } catch {
      logFailureOnce();
    }
    return Response.json({ accepted }, { status: 202 });
  } catch (error) {
    return bodyErrorResponse(error) ?? Response.json({ error: 'Invalid event batch.' }, { status: 400 });
  }
}
