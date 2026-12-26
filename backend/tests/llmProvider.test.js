const {
  DEFAULT_TIMEOUT_MS,
  DEFAULT_BASE_BACKOFF_MS,
  extractRetryDelayMs,
  isLlmConfigured,
  generateStructuredDecision,
} = require('../src/services/ai/llmProvider');
const {
  MinIntervalRateLimiter,
  DEFAULT_GEMINI_MIN_INTERVAL_MS,
  defaultGeminiRateLimiter,
} = require('../src/services/ai/llmRateLimiter');

function okGeminiJson(reply = 'Hello!', tokens = [120, 80]) {
  return {
    ok: true,
    status: 200,
    headers: { get: () => null },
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
                  reply,
                }),
              },
            ],
          },
        },
      ],
      usageMetadata: { promptTokenCount: tokens[0], candidatesTokenCount: tokens[1] },
    }),
  };
}

describe('llmProvider rate limiting, retries & fallback', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    defaultGeminiRateLimiter.reset();
  });

  afterEach(() => {
    global.fetch = originalFetch;
    defaultGeminiRateLimiter.reset();
    jest.restoreAllMocks();
  });

  test('defaults enforce 45s timeout and 5s minimum Gemini spacing (<= 12 RPM)', () => {
    expect(DEFAULT_TIMEOUT_MS).toBe(45000);
    expect(DEFAULT_BASE_BACKOFF_MS).toBe(5000);
    expect(DEFAULT_GEMINI_MIN_INTERVAL_MS).toBe(5000);
  });

  test('returns configured: false when selected provider key is missing', async () => {
    const res = await generateStructuredDecision({
      systemPrompt: 'sys',
      userPrompt: 'usr',
      config: { llmProvider: 'gemini', geminiApiKey: '', geminiModel: 'gemini-3.5-flash-lite' },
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

  test('MinIntervalRateLimiter spaces concurrent callers by at least 5000ms', async () => {
    let fakeNow = 10000;
    const sleeps = [];
    const acquiredAt = [];
    const limiter = new MinIntervalRateLimiter({
      minIntervalMs: 5000,
      nowFn: () => fakeNow,
      sleepFn: async (ms) => {
        sleeps.push(ms);
        fakeNow += ms;
      },
    });

    const origAcquire = limiter.acquire.bind(limiter);
    limiter.acquire = async () => {
      const waitMs = await origAcquire();
      acquiredAt.push({ waitMs, at: fakeNow });
      return waitMs;
    };

    await Promise.all([
      limiter.acquire(),
      limiter.acquire(),
      limiter.acquire(),
    ]);

    expect(sleeps).toEqual([5000, 5000]);
    expect(acquiredAt.map((x) => x.waitMs)).toEqual([0, 5000, 5000]);
    expect(acquiredAt[1].at - acquiredAt[0].at).toBeGreaterThanOrEqual(5000);
  });

  test('calls Gemini without unsupported thinkingBudget: 0 and tracks tokens/cost', async () => {
    let capturedBody = null;
    let capturedUrl = '';
    global.fetch = jest.fn(async (url, opts) => {
      capturedUrl = url;
      capturedBody = JSON.parse(opts.body);
      return okGeminiJson('Confirm tomorrow morning?', [120, 80]);
    });

    const noWaitLimiter = new MinIntervalRateLimiter({ minIntervalMs: 0 });
    const res = await generateStructuredDecision({
      systemPrompt: 'sys',
      userPrompt: 'Please deliver tomorrow morning',
      config: { llmProvider: 'gemini', geminiApiKey: 'fake_key', geminiModel: 'gemini-3.5-flash-lite' },
      rateLimiter: noWaitLimiter,
    });

    expect(capturedUrl).toContain('models/gemini-3.5-flash-lite:generateContent');
    expect(capturedBody.generationConfig.responseMimeType).toBe('application/json');
    expect(capturedBody.generationConfig.thinkingConfig).toBeUndefined();
    expect(res.ok).toBe(true);
    expect(res.tokens).toBe(200);
    expect(res.costInr).toBe(0.006);
  });

  test('HTTP 429 respects Retry-After header, routes retry through shared rate limiter, and applies cooldown', async () => {
    let calls = 0;
    const sleeps = [];
    const acquireSpy = jest.fn();
    const cooldownSpy = jest.fn();
    const limiter = {
      acquire: async () => acquireSpy(),
      cooldown: (ms) => cooldownSpy(ms),
    };

    global.fetch = jest.fn(async () => {
      calls += 1;
      if (calls === 1) {
        return {
          ok: false,
          status: 429,
          headers: { get: (k) => (k.toLowerCase() === 'retry-after' ? '8' : null) },
          text: async () => 'Too Many Requests',
        };
      }
      return okGeminiJson('Recovered after 429!', [60, 40]);
    });

    const res = await generateStructuredDecision({
      systemPrompt: 'sys',
      userPrompt: 'hi',
      maxRetries: 2,
      baseBackoffMs: 1000,
      rateLimiter: limiter,
      sleepFn: async (ms) => sleeps.push(ms),
      config: { llmProvider: 'gemini', geminiApiKey: 'fake_key', geminiModel: 'gemini-3.5-flash-lite' },
    });

    expect(calls).toBe(2);
    expect(acquireSpy).toHaveBeenCalledTimes(2); // Initial AND retry passed through limiter!
    expect(cooldownSpy).toHaveBeenCalledWith(8000);
    expect(sleeps).toEqual([8000]);
    expect(res.ok).toBe(true);
    expect(res.attempts).toBe(2);
  });

  test('HTTP 503 uses exponential backoff and preserves fallback if retries exhausted', async () => {
    let calls = 0;
    const sleeps = [];
    const acquireSpy = jest.fn();
    const limiter = {
      acquire: async () => acquireSpy(),
      cooldown: () => {},
    };

    global.fetch = jest.fn(async () => {
      calls += 1;
      return {
        ok: false,
        status: 503,
        headers: { get: () => null },
        text: async () => 'Service unavailable',
      };
    });

    const res = await generateStructuredDecision({
      systemPrompt: 'sys',
      userPrompt: 'hi',
      maxRetries: 2,
      baseBackoffMs: 1000,
      rateLimiter: limiter,
      sleepFn: async (ms) => sleeps.push(ms),
      config: { llmProvider: 'gemini', geminiApiKey: 'fake_key', geminiModel: 'gemini-3.5-flash-lite' },
    });

    expect(calls).toBe(3);
    expect(acquireSpy).toHaveBeenCalledTimes(3); // Every attempt went through limiter
    expect(sleeps.length).toBe(2);
    expect(sleeps[0]).toBeGreaterThanOrEqual(1000);
    expect(sleeps[1]).toBeGreaterThan(sleeps[0]); // Exponential backoff growth
    expect(res.ok).toBe(false);
    expect(res.configured).toBe(true); // Signals clean deterministic fallback
    expect(res.reason).toContain('503');
  });

  test('extractRetryDelayMs parses Retry-After header and Gemini body retry hint', () => {
    expect(extractRetryDelayMs({ retryAfterHeader: '12', attempt: 1, baseBackoffMs: 5000 })).toBe(12000);
    expect(extractRetryDelayMs({ bodyText: 'Please retry in 7.2s.', attempt: 1, baseBackoffMs: 5000 })).toBe(7200);
  });

  test('does not retry non-retryable 404 error', async () => {
    let calls = 0;
    const noWaitLimiter = new MinIntervalRateLimiter({ minIntervalMs: 0 });
    global.fetch = jest.fn(async () => {
      calls += 1;
      return {
        ok: false,
        status: 404,
        headers: { get: () => null },
        text: async () => 'model not found',
      };
    });

    const res = await generateStructuredDecision({
      systemPrompt: 'sys',
      userPrompt: 'hi',
      maxRetries: 2,
      rateLimiter: noWaitLimiter,
      config: { llmProvider: 'gemini', geminiApiKey: 'fake_key', geminiModel: 'bad-model' },
    });

    expect(calls).toBe(1);
    expect(res.ok).toBe(false);
    expect(res.reason).toContain('404');
  });

  test('uses DEFAULT_TIMEOUT_MS=45000 when scheduling fetch abort timer', async () => {
    const spy = jest.spyOn(global, 'setTimeout');
    const noWaitLimiter = new MinIntervalRateLimiter({ minIntervalMs: 0 });
    global.fetch = jest.fn(async () => okGeminiJson('Hello!', [10, 10]));

    await generateStructuredDecision({
      systemPrompt: 'sys',
      userPrompt: 'hi',
      rateLimiter: noWaitLimiter,
      config: { llmProvider: 'gemini', geminiApiKey: 'fake_key', geminiModel: 'gemini-3.5-flash-lite' },
    });

    expect(spy).toHaveBeenCalledWith(expect.any(Function), 45000);
  });
});
