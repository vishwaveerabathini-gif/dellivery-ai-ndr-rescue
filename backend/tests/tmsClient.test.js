const { TMSClient, TMSError, parseRetryAfterMs } = require('../src/services/tms/tmsClient');
const { SlidingWindowRateLimiter } = require('../src/middleware/rateLimiter');

function makeAxiosError({ status = null, headers = {}, data = null, code = null, message = 'Request failed' }) {
  const err = new Error(message);
  err.code = code;
  if (status !== null) {
    err.response = { status, headers, data };
  }
  return err;
}

describe('TMSClient resilience', () => {
  test('parseRetryAfterMs handles numeric seconds and fallback', () => {
    expect(parseRetryAfterMs('3')).toBe(3000);
    expect(parseRetryAfterMs(undefined, 1500)).toBe(1500);
    expect(parseRetryAfterMs('0')).toBe(250);
  });

  test('retries on 429 respecting Retry-After header', async () => {
    const slept = [];
    let calls = 0;
    const adapter = async () => {
      calls += 1;
      if (calls === 1) {
        throw makeAxiosError({ status: 429, headers: { 'retry-after': '2' }, data: { error: 'Too many requests' } });
      }
      return { status: 200, data: { data: [], next_page: null }, headers: {} };
    };

    const client = new TMSClient({
      apiKey: 'test_key',
      maxRetries: 2,
      baseBackoffMs: 100,
      httpAdapter: adapter,
      rateLimiter: new SlidingWindowRateLimiter({ maxPerMinute: 30 }),
      sleepFn: async (ms) => slept.push(ms),
    });

    const data = await client.listOpenNdrs({ page: 1, perPage: 50 });
    expect(calls).toBe(2);
    expect(slept).toEqual([2000]);
    expect(data.next_page).toBeNull();
  });

  test('retries temporary 500 errors with exponential backoff', async () => {
    const slept = [];
    let calls = 0;
    const adapter = async () => {
      calls += 1;
      if (calls < 3) {
        throw makeAxiosError({ status: 503, data: { error: 'Unavailable' } });
      }
      return { status: 200, data: { awb: 'DLV1' }, headers: {} };
    };

    const client = new TMSClient({
      apiKey: 'test_key',
      maxRetries: 3,
      baseBackoffMs: 100,
      httpAdapter: adapter,
      rateLimiter: new SlidingWindowRateLimiter({ maxPerMinute: 30 }),
      sleepFn: async (ms) => slept.push(ms),
    });

    const shipment = await client.getShipment('DLV1');
    expect(calls).toBe(3);
    expect(slept.length).toBe(2);
    expect(slept[1]).toBeGreaterThan(slept[0]);
    expect(shipment.awb).toBe('DLV1');
  });

  test('reuses exact same Idempotency-Key when retrying a write after 500', async () => {
    const seenKeys = [];
    let calls = 0;
    const adapter = async (config) => {
      calls += 1;
      seenKeys.push(config.headers['Idempotency-Key']);
      if (calls === 1) {
        throw makeAxiosError({ status: 500, data: { error: 'Boom' } });
      }
      return { status: 200, data: { ok: true }, headers: {} };
    };

    const client = new TMSClient({
      apiKey: 'test_key',
      maxRetries: 2,
      baseBackoffMs: 10,
      httpAdapter: adapter,
      rateLimiter: new SlidingWindowRateLimiter({ maxPerMinute: 30 }),
      sleepFn: async () => {},
    });

    const res = await client.scheduleReattempt(
      'DLV1',
      { date: '2026-12-26', slot: 'morning', note: 'Call first' },
      { idempotencyKey: 'stable_key_123', reconcileFn: async () => ({ applied: false }) }
    );

    expect(calls).toBe(2);
    expect(seenKeys).toEqual(['stable_key_123', 'stable_key_123']);
    expect(res.reconciled).toBe(false);
  });

  test('stops retrying when timeout occurs but reconciliation confirms write succeeded', async () => {
    let calls = 0;
    const adapter = async () => {
      calls += 1;
      throw makeAxiosError({ code: 'ECONNABORTED', message: 'timeout of 12000ms exceeded' });
    };

    const client = new TMSClient({
      apiKey: 'test_key',
      maxRetries: 3,
      baseBackoffMs: 10,
      httpAdapter: adapter,
      rateLimiter: new SlidingWindowRateLimiter({ maxPerMinute: 30 }),
      sleepFn: async () => {},
    });

    const res = await client.scheduleReattempt(
      'DLV1',
      { date: '2026-12-26', slot: 'morning', note: '' },
      {
        idempotencyKey: 'stable_key_timeout',
        reconcileFn: async () => ({
          applied: true,
          shipment: { awb: 'DLV1', next_attempt: { date: '2026-12-26', slot: 'morning' } },
        }),
      }
    );

    expect(calls).toBe(1); // Never duplicated the POST!
    expect(res.reconciled).toBe(true);
    expect(res.data.next_attempt.slot).toBe('morning');
  });

  test('does not retry non-retryable 400 errors', async () => {
    let calls = 0;
    const adapter = async () => {
      calls += 1;
      throw makeAxiosError({ status: 400, data: { error: 'Sunday not allowed' } });
    };

    const client = new TMSClient({
      apiKey: 'test_key',
      maxRetries: 3,
      httpAdapter: adapter,
      rateLimiter: new SlidingWindowRateLimiter({ maxPerMinute: 30 }),
      sleepFn: async () => {},
    });

    await expect(client.scheduleReattempt('DLV1', { date: '2026-12-27', slot: 'morning' })).rejects.toThrow(TMSError);
    expect(calls).toBe(1);
  });

  test('SlidingWindowRateLimiter enforces window delay', async () => {
    const limiter = new SlidingWindowRateLimiter({ maxPerMinute: 2, windowMs: 180 });
    const start = Date.now();
    await limiter.acquire('k1');
    await limiter.acquire('k1');
    await limiter.acquire('k1');
    const elapsed = Date.now() - start;
    expect(elapsed).toBeGreaterThanOrEqual(150);
  });
});
