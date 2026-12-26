/**
 * Shared process-wide minimum-interval rate limiter for LLM providers (e.g. Gemini 15 RPM free tier).
 *
 * Default spacing: 5000ms => maximum 12 requests/minute (safely under 15 RPM).
 * - Serializes concurrent callers through a FIFO promise queue so bursts never exceed the limit.
 * - Every initial call AND every retry acquires a slot from the same limiter.
 * - Supports cooldown(ms) so HTTP 429/503 Retry-After pauses all queued callers together.
 */
class MinIntervalRateLimiter {
  constructor({ minIntervalMs = 5000, nowFn = () => Date.now(), sleepFn = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
    this.minIntervalMs = Math.max(0, Number(minIntervalMs) || 0);
    this.nowFn = nowFn;
    this.sleepFn = sleepFn;
    this.nextAllowedAt = 0;
    this.queue = Promise.resolve();
  }

  async acquire() {
    const slot = this.queue.then(async () => {
      const now = this.nowFn();
      const waitMs = Math.max(0, this.nextAllowedAt - now);
      if (waitMs > 0) {
        await this.sleepFn(waitMs);
      }
      const firedAt = this.nowFn();
      this.nextAllowedAt = Math.max(this.nextAllowedAt, firedAt) + this.minIntervalMs;
      return waitMs;
    });

    this.queue = slot.catch(() => {});
    return slot;
  }

  cooldown(delayMs) {
    const ms = Math.max(0, Number(delayMs) || 0);
    if (ms === 0) return;
    const until = this.nowFn() + ms;
    if (until > this.nextAllowedAt) {
      this.nextAllowedAt = until;
    }
  }

  reset() {
    this.nextAllowedAt = 0;
    this.queue = Promise.resolve();
  }
}

const DEFAULT_GEMINI_MIN_INTERVAL_MS = 5000;
const defaultGeminiRateLimiter = new MinIntervalRateLimiter({
  minIntervalMs: DEFAULT_GEMINI_MIN_INTERVAL_MS,
});

module.exports = {
  MinIntervalRateLimiter,
  DEFAULT_GEMINI_MIN_INTERVAL_MS,
  defaultGeminiRateLimiter,
};
