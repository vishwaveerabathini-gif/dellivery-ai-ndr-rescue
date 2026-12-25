const {
  DEFAULT_TIMEOUT_MS,
  isLlmConfigured,
  generateStructuredDecision,
} = require('../src/services/ai/llmProvider');

describe('llmProvider reliability & configuration', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  test('DEFAULT_TIMEOUT_MS is 45000ms for Gemini 3.8 Flash thinking latency', () => {
    expect(DEFAULT_TIMEOUT_MS).toBe(45000);
  });

  test('returns configured: false when selected provider key is missing', async () => {
    const res = await generateStructuredDecision({
      systemPrompt: 'sys',
      userPrompt: 'usr',
      config: { llmProvider: 'gemini', geminiApiKey: '', geminiModel: 'gemini-3.8-flash' },
    });
    expect(res).toEqual({
      ok: false,
      configured: false,
      reason: 'LLM_NOT_CONFIGURED',
      provider: 'gemini',
    });
    expect(isLlmConfigured({ llmProvider: 'gemini', geminiApiKey: '' })).toBe(false);
    expect(isLlmConfigured({ llmProvider: 'gemini', geminiApiKey: 'dummy' })).toBe(true);
  });

  test('calls Gemini without unsupported thinkingBudget: 0 and tracks tokens/cost', async () => {
    let capturedBody = null;
    let capturedUrl = '';
    global.fetch = jest.fn(async (url, opts) => {
      capturedUrl = url;
      capturedBody = JSON.parse(opts.body);
      return {
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      language: 'en',
                      intent: 'REQUEST_RESCHEDULE',
                      confidence: 0.96,
                      outcome: 'PENDING',
                      extracted_data: { delivery_date: null, day_offset: 1, time_slot: 'morning' },
                      missing_fields: [],
                      requires_confirmation: true,
                      reply: 'Confirm tomorrow morning?',
                    }),
                  },
                ],
              },
            },
          ],
          usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 80 },
        }),
      };
    });

    const res = await generateStructuredDecision({
      systemPrompt: 'sys',
      userPrompt: 'Please deliver tomorrow morning',
      config: { llmProvider: 'gemini', geminiApiKey: 'fake_key', geminiModel: 'gemini-3.8-flash' },
    });

    expect(capturedUrl).toContain('models/gemini-3.8-flash:generateContent');
    expect(capturedBody.generationConfig.responseMimeType).toBe('application/json');
    expect(capturedBody.generationConfig.thinkingConfig).toBeUndefined();
    expect(res.ok).toBe(true);
    expect(res.tokens).toBe(200);
    expect(res.costInr).toBe(0.006);
    expect(res.data.intent).toBe('REQUEST_RESCHEDULE');
    expect(res.data.extractedData.slot).toBe('morning');
  });

  test('retries transient 500 error once and succeeds', async () => {
    let calls = 0;
    global.fetch = jest.fn(async () => {
      calls += 1;
      if (calls === 1) {
        return { ok: false, status: 500, text: async () => 'temporary error' };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      language: 'en',
                      intent: 'UNKNOWN',
                      confidence: 0.5,
                      outcome: 'PENDING',
                      extracted_data: {},
                      missing_fields: [],
                      requires_confirmation: false,
                      reply: 'Could you clarify?',
                    }),
                  },
                ],
              },
            },
          ],
          usageMetadata: { promptTokenCount: 50, candidatesTokenCount: 50 },
        }),
      };
    });

    const res = await generateStructuredDecision({
      systemPrompt: 'sys',
      userPrompt: 'hi',
      maxRetries: 1,
      config: { llmProvider: 'gemini', geminiApiKey: 'fake_key', geminiModel: 'gemini-3.8-flash' },
    });

    expect(calls).toBe(2);
    expect(res.ok).toBe(true);
    expect(res.tokens).toBe(100);
  });

  test('does not retry non-retryable 404 error', async () => {
    let calls = 0;
    global.fetch = jest.fn(async () => {
      calls += 1;
      return { ok: false, status: 404, text: async () => 'model not found' };
    });

    const res = await generateStructuredDecision({
      systemPrompt: 'sys',
      userPrompt: 'hi',
      maxRetries: 2,
      config: { llmProvider: 'gemini', geminiApiKey: 'fake_key', geminiModel: 'bad-model' },
    });

    expect(calls).toBe(1);
    expect(res.ok).toBe(false);
    expect(res.reason).toContain('404');
  });

  test('uses DEFAULT_TIMEOUT_MS=45000 when scheduling fetch abort timer', async () => {
    const spy = jest.spyOn(global, 'setTimeout');
    global.fetch = jest.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    language: 'en',
                    intent: 'UNKNOWN',
                    confidence: 0.5,
                    outcome: 'PENDING',
                    extracted_data: {},
                    missing_fields: [],
                    requires_confirmation: false,
                    reply: 'Hello!',
                  }),
                },
              ],
            },
          },
        ],
        usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 10 },
      }),
    }));

    await generateStructuredDecision({
      systemPrompt: 'sys',
      userPrompt: 'hi',
      config: { llmProvider: 'gemini', geminiApiKey: 'fake_key', geminiModel: 'gemini-3.8-flash' },
    });

    expect(spy).toHaveBeenCalledWith(expect.any(Function), 45000);
  });
});
