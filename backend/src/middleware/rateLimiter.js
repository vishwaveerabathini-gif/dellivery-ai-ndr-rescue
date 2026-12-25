/**
 * Sliding-window rate limiter used both by the TMS client (<= 30 req/min per API key)
 * and as Express middleware to protect public API routes.
 */
class SlidingWindowRateLimiter {
  constructor({ maxPerMinute = 28, windowMs = 60000 } = {}) {
    this.maxPerMinute = Math.min(Math.max(1, maxPerMinute), 600);
    this.windowMs = windowMs;
    this.buckets = new Map(); // keyId -> { timestamps: number[], queue: Promise<void> }
  }

  _getBucket(keyId) {
    if (!this.buckets.has(keyId)) {
      this.buckets.set(keyId, { timestamps: [], queue: Promise.resolve() });
    }
    return this.buckets.get(keyId);
  }

  async acquire(keyId = 'default') {
    const bucket = this._getBucket(keyId);

    const waitPromise = bucket.queue.then(async () => {
      while (true) {
        const now = Date.now();
        bucket.timestamps = bucket.timestamps.filter((t) => now - t < this.windowMs);

        if (bucket.timestamps.length < this.maxPerMinute) {
          bucket.timestamps.push(now);
          return;
        }

        const oldest = bucket.timestamps[0];
        const waitMs = Math.max(50, this.windowMs - (now - oldest) + 25);
        await new Promise((resolve) => setTimeout(resolve, waitMs));
      }
    });

    bucket.queue = waitPromise.catch(() => {});
    return waitPromise;
  }

  reset(keyId) {
    if (keyId) this.buckets.delete(keyId);
    else this.buckets.clear();
  }
}

function createExpressRateLimiter({ maxRequests = 120, windowMs = 60000 } = {}) {
  const hits = new Map();
  return (req, res, next) => {
    const key = req.ip || 'unknown';
    const now = Date.now();
    const arr = (hits.get(key) || []).filter((t) => now - t < windowMs);
    if (arr.length >= maxRequests) {
      return res.status(429).json({ error: 'Too many requests. Please slow down.' });
    }
    arr.push(now);
    hits.set(key, arr);
    next();
  };
}

// Strict TMS limiter capped <= 30 req/min per API key
const defaultTmsRateLimiter = new SlidingWindowRateLimiter({ maxPerMinute: 28, windowMs: 60000 });

module.exports = {
  SlidingWindowRateLimiter,
  defaultTmsRateLimiter,
  createExpressRateLimiter,
};
