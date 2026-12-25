/**
 * Retry policy helpers for the flaky Dellivery TMS API:
 * - Honors Retry-After header on HTTP 429 (seconds or HTTP date).
 * - Uses exponential backoff with proportional jitter for 5xx / timeouts.
 * - Detects network/timeout errors cleanly.
 */

function parseRetryAfterMs(headerValue, fallbackMs = 2000) {
  if (headerValue === undefined || headerValue === null || headerValue === '') {
    return fallbackMs;
  }
  const asSeconds = Number(headerValue);
  if (!Number.isNaN(asSeconds) && asSeconds >= 0) {
    return Math.min(Math.max(250, asSeconds * 1000), 65000);
  }
  const asDate = Date.parse(headerValue);
  if (!Number.isNaN(asDate)) {
    return Math.min(Math.max(250, asDate - Date.now()), 65000);
  }
  return fallbackMs;
}

function computeExponentialBackoffMs(baseBackoffMs, attempt) {
  const expDelay = baseBackoffMs * Math.pow(2, attempt - 1);
  const jitter = Math.floor(Math.random() * Math.min(150, Math.max(10, expDelay * 0.25)));
  return expDelay + jitter;
}

function isNetworkOrTimeoutError(err) {
  return (
    !err.response &&
    (err.code === 'ECONNABORTED' ||
      err.code === 'ETIMEDOUT' ||
      err.code === 'ECONNRESET' ||
      err.code === 'ENOTFOUND' ||
      err.code === 'ERR_NETWORK' ||
      /timeout/i.test(err.message || ''))
  );
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

module.exports = {
  parseRetryAfterMs,
  computeExponentialBackoffMs,
  isNetworkOrTimeoutError,
  sleep,
};
