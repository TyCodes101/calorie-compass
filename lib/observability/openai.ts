import { log } from './log';

export async function measuredCompletion<T extends {
  usage?: { prompt_tokens?: number; completion_tokens?: number } | null;
}>(route: string, model: string, userHash: string | null, send: () => Promise<T>): Promise<T> {
  const started = performance.now();
  const fields = { route, model: /^[a-zA-Z0-9:_.-]{1,80}$/.test(model) ? model : 'custom', userHash };
  try {
    const result = await send();
    log.info('openai.call', { ...fields, elapsedMs: Math.round(performance.now() - started),
      inputTokens: result.usage?.prompt_tokens ?? null, outputTokens: result.usage?.completion_tokens ?? null, outcome: 'success' });
    return result;
  } catch (error) {
    log.warn('openai.call', { ...fields, elapsedMs: Math.round(performance.now() - started), outcome: 'failed' });
    throw error;
  }
}
