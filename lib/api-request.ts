import { z } from 'zod';
import { boundedJson, BoundedBodyError } from '@/lib/rate-limit/body';

export class ApiRequestParseError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiRequestParseError';
  }
}

export async function parseJsonRequest<T>(
  request: Request,
  schema: z.ZodType<T>,
  message: string,
  maxBytes?: number,
): Promise<T> {
  let body: unknown;

  try {
    body = maxBytes === undefined ? await request.json() : await boundedJson(request, maxBytes);
  } catch (error) {
    // Oversized bodies get the size message; malformed ones keep the route's own wording.
    if (error instanceof BoundedBodyError && error.status === 413) throw new ApiRequestParseError(413, error.message);
    throw new ApiRequestParseError(400, message, error);
  }

  try {
    return schema.parse(body);
  } catch (error) {
    if (error instanceof z.ZodError) {
      throw new ApiRequestParseError(400, message, error);
    }

    throw error;
  }
}
