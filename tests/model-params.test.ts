import { describe, expect, it } from 'vitest';

import { isReasoningModel, modelSamplingOptions, reasoningEffort } from '@/lib/ai/modelParams';
import { estimateCostUsd, priceForModel } from '@/lib/observability/openai-usage';
import { getOpenAIMealModel } from '@/lib/ai/runtimeConfig';

describe('model request options', () => {
  it('keeps temperature and seed for gpt-4.1 models', () => {
    expect(modelSamplingOptions('gpt-4.1-mini', { temperature: 0, seed: 7 }, {})).toEqual({ temperature: 0, seed: 7 });
  });

  it('turns reasoning off on GPT-5/6 models and drops seed', () => {
    expect(isReasoningModel('gpt-6-luna')).toBe(true);
    expect(modelSamplingOptions('gpt-6-luna', { temperature: 0, seed: 7 }, { OPENAI_REASONING_EFFORT: 'none' })).toEqual({ reasoning_effort: 'none', temperature: 0 });
    expect(modelSamplingOptions('gpt-6-luna', { temperature: 0, seed: 7 }, {})).toEqual({ reasoning_effort: 'low' });
  });

  it('drops temperature when reasoning is turned on, since those models reject it', () => {
    expect(modelSamplingOptions('gpt-6-luna', { temperature: 0 }, { OPENAI_REASONING_EFFORT: 'low' })).toEqual({ reasoning_effort: 'low' });
    expect(reasoningEffort({ OPENAI_REASONING_EFFORT: 'turbo' })).toBe('low');
  });

  it('defaults chat to gpt-6-luna and can roll back by env', () => {
    expect(getOpenAIMealModel({}).name).toBe('gpt-6-luna');
    expect(getOpenAIMealModel({ OPENAI_MEAL_MODEL: 'gpt-4.1-mini' }).name).toBe('gpt-4.1-mini');
  });

  it('prices a typical chat parse about 3.5x cheaper on gpt-6-luna', () => {
    // Measured prod parse call: 1,896 input tokens (1,664 cached), ~450 output.
    const usage = { inputTokens: 1_896, cachedInputTokens: 1_664, outputTokens: 450 };
    const mini = estimateCostUsd({ model: 'gpt-4.1-mini-2025-04-14', ...usage });
    const luna = estimateCostUsd({ model: 'gpt-6-luna', ...usage });
    expect(priceForModel('gpt-6-luna').known).toBe(true);
    expect(mini / luna).toBeGreaterThan(3.4);
  });
});
