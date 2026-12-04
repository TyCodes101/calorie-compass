import { NextResponse } from 'next/server';

/** Bumped when a field is renamed or removed, so anyone parsing old exports can tell them apart. */
export const ACCOUNT_EXPORT_FORMAT_VERSION = 1;

export function accountExportFilename(now = new Date()) {
  return `macromesh-export-${now.toISOString().slice(0, 10)}.json`;
}

/**
 * Wraps an account export as a downloadable, never-cached JSON file. Exports hold a person's whole food history,
 * so no shared cache (CDN, proxy) may keep a copy.
 */
export function accountExportResponse(payload: Record<string, unknown>, now = new Date()) {
  return NextResponse.json(
    { formatVersion: ACCOUNT_EXPORT_FORMAT_VERSION, ...payload },
    {
      headers: {
        'Cache-Control': 'private, no-store, max-age=0',
        'Content-Disposition': `attachment; filename="${accountExportFilename(now)}"`,
      },
    },
  );
}
