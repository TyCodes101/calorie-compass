import { NextResponse } from 'next/server';

import { normalizeBarcode } from '@/lib/barcode-lookup';
import { getCustomFoods } from '@/lib/custom-foods';
import { lookupBarcodeFoodIntelligence } from '@/lib/food-intelligence/engine';
import { apiFailure } from '@/lib/observability/log';
import { guardRoute } from '@/lib/rate-limit/route';

export async function GET(request: Request) {
  const limited = await guardRoute(request, 'lookup');
  if (limited) return limited;
  const rawBarcode = new URL(request.url).searchParams.get('barcode') ?? '';
  const barcode = normalizeBarcode(rawBarcode);

  if (!barcode) {
    return NextResponse.json({ found: false, result: null, error: 'Enter 8 to 14 barcode digits.' }, { status: 400 });
  }

  try {
    return NextResponse.json(await lookupBarcodeFoodIntelligence(barcode, {
      customFoods: await getCustomFoods(),
    }));
  } catch {
    return apiFailure('/api/barcode-lookup');
  }
}
