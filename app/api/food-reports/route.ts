import { z } from 'zod';

import { boundedJson, bodyErrorResponse } from '@/lib/rate-limit/body';
import { limitRequest } from '@/lib/rate-limit/policy';
import { prisma } from '@/lib/prisma';
import { reportReasons } from '@/lib/nutrition/trust/feedback';

// The optional note on a "wrong food" report. The report itself is a food_reported event on
// /api/events; this stores only what the person chose to type, up to 200 characters.
const report = z.object({
  installId: z.string().uuid(),
  path: z.enum(['search', 'chat', 'barcode']),
  reason: z.enum(reportReasons),
  foodKey: z.string().max(80).regex(/^[a-z0-9 ]*$/),
  note: z.string().trim().min(1).max(200),
});

export async function POST(request: Request) {
  try {
    const body = report.safeParse(await boundedJson(request, 4 * 1024));
    if (!body.success) return Response.json({ error: 'Invalid report.' }, { status: 400 });
    const installId = body.data.installId.toLowerCase();
    const limited = await limitRequest(request.headers, 'events', installId);
    if (limited) return limited;
    if (!process.env.DATABASE_URL) return Response.json({ accepted: false }, { status: 202 });
    try {
      await prisma.appEvent.create({
        data: {
          installId,
          name: 'food_report_note',
          platform: 'ios',
          occurredAt: new Date(),
          props: { path: body.data.path, reason: body.data.reason, foodKey: body.data.foodKey, note: body.data.note.replace(/\u0000/g, '') },
        },
      });
    } catch {
      console.warn('food_reports.storage_unavailable');
      return Response.json({ accepted: false }, { status: 202 });
    }
    return Response.json({ accepted: true }, { status: 202 });
  } catch (error) {
    return bodyErrorResponse(error) ?? Response.json({ error: 'Invalid report.' }, { status: 400 });
  }
}
