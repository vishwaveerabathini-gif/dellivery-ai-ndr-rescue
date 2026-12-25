const axios = require('axios');
const crypto = require('crypto');
const env = require('../../config/env');
const logger = require('../../utils/logger');
const { defaultTmsRateLimiter } = require('../../middleware/rateLimiter');
const {
  parseRetryAfterMs,
  computeExponentialBackoffMs,
  isNetworkOrTimeoutError,
  sleep,
} = require('./tmsRetry');

class TMSError extends Error {
  constructor(message, { status = null, code = 'TMS_ERROR', retryable = false, isUncertainWrite = false, details = null } = {}) {
    super(message);
    this.name = 'TMSError';
    this.status = status;
    this.code = code;
    this.retryable = retryable;
    this.isUncertainWrite = isUncertainWrite;
    this.details = details;
  }
}

function hashKeyId(apiKey) {
  return crypto.createHash('sha256').update(String(apiKey || 'empty')).digest('hex').slice(0, 12);
}

class TMSClient {
  constructor({
    baseUrl = env.tmsBaseUrl,
    apiKey = env.tmsApiKey,
    timeoutMs = env.tmsTimeoutMs,
    maxRetries = 3,
    baseBackoffMs = 500,
    rateLimiter = defaultTmsRateLimiter,
    httpAdapter = null,
    sleepFn = sleep,
  } = {}) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.apiKey = apiKey;
    this.timeoutMs = timeoutMs;
    this.maxRetries = maxRetries;
    this.baseBackoffMs = baseBackoffMs;
    this.rateLimiter = rateLimiter;
    this.sleepFn = sleepFn;
    this.keyId = hashKeyId(apiKey);

    this.http = axios.create({
      baseURL: this.baseUrl,
      timeout: this.timeoutMs,
      headers: {
        'Content-Type': 'application/json',
        ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
      },
      ...(httpAdapter ? { adapter: httpAdapter } : {}),
    });
  }

  _requireAuth() {
    if (!this.apiKey) {
      throw new TMSError('TMS_API_KEY is missing. Configure it in server/.env or pass per-request key.', {
        status: 401,
        code: 'MISSING_TMS_KEY',
      });
    }
  }

  _isNetworkOrTimeout(err) {
    return isNetworkOrTimeoutError(err);
  }

  async request(method, path, { params, data, headers = {}, isWrite = false, idempotencyKey = null, reconcileFn = null } = {}) {
    this._requireAuth();

    const requestHeaders = { ...headers };
    if (isWrite && idempotencyKey) {
      requestHeaders['Idempotency-Key'] = idempotencyKey;
    }

    let attempt = 0;
    let lastError = null;

    while (attempt <= this.maxRetries) {
      attempt += 1;
      await this.rateLimiter.acquire(this.keyId);

      try {
        const response = await this.http.request({
          method,
          url: path,
          params,
          data,
          headers: requestHeaders,
        });
        return {
          status: response.status,
          data: response.data,
          attempts: attempt,
          reconciled: false,
        };
      } catch (err) {
        const status = err.response?.status || null;
        const responseData = err.response?.data || null;
        const isTimeoutOrNet = this._isNetworkOrTimeout(err);
        const is429 = status === 429;
        const is5xx = status !== null && status >= 500 && status <= 599;

        // If a write timed out or returned 5xx, the TMS may have already committed it.
        // Reconcile by reading shipment state before retrying!
        if (isWrite && reconcileFn && (isTimeoutOrNet || is5xx)) {
          logger.warn('TMS write uncertain; attempting state reconciliation', {
            method,
            path,
            attempt,
            status,
            code: err.code || null,
          });
          try {
            const reconciled = await reconcileFn();
            if (reconciled?.applied) {
              logger.info('TMS uncertain write confirmed applied via reconciliation', {
                method,
                path,
                attempt,
              });
              return {
                status: 200,
                data: reconciled.shipment,
                attempts: attempt,
                reconciled: true,
              };
            }
          } catch (reconcileErr) {
            logger.warn('TMS reconciliation read failed', {
              method,
              path,
              error: reconcileErr.message,
            });
          }
        }

        // Non-retryable client errors (400, 401, 403, 404, 422, etc.)
        if (!is429 && !is5xx && !isTimeoutOrNet) {
          throw new TMSError(
            responseData?.error || responseData?.message || err.message || `TMS HTTP ${status}`,
            {
              status,
              code: status === 404 ? 'NOT_FOUND' : 'CLIENT_ERROR',
              retryable: false,
              details: responseData,
            }
          );
        }

        const retryable = attempt <= this.maxRetries;
        lastError = new TMSError(
          is429
            ? 'TMS rate limit exceeded (429)'
            : isTimeoutOrNet
              ? `TMS request timed out/failed (${err.code || 'NETWORK'})`
              : `TMS server error (${status})`,
          {
            status,
            code: is429 ? 'RATE_LIMITED' : isTimeoutOrNet ? 'TIMEOUT_OR_NETWORK' : 'SERVER_ERROR',
            retryable,
            isUncertainWrite: isWrite && (isTimeoutOrNet || is5xx),
            details: responseData,
          }
        );

        if (!retryable) {
          break;
        }

        let delayMs;
        if (is429) {
          delayMs = parseRetryAfterMs(err.response?.headers?.['retry-after'], this.baseBackoffMs * 2);
        } else {
          delayMs = computeExponentialBackoffMs(this.baseBackoffMs, attempt);
        }

        logger.warn('Retrying TMS request', {
          method,
          path,
          attempt,
          status,
          delayMs,
          hasIdempotencyKey: Boolean(idempotencyKey),
        });

        await this.sleepFn(delayMs);
      }
    }

    throw lastError;
  }

  // --- Read Endpoints ---

  async listOpenNdrs({ status = 'open', page = 1, perPage = 50 } = {}) {
    const res = await this.request('GET', '/v1/ndr', {
      params: { status, page, per_page: Math.min(perPage, 50) },
    });
    return res.data;
  }

  async getNdrByAwb(awb) {
    const res = await this.request('GET', '/v1/ndr', {
      params: { awb },
    });
    const list = res.data?.data || res.data?.items || (Array.isArray(res.data) ? res.data : []);
    return list[0] || null;
  }

  async getShipment(awb) {
    const res = await this.request('GET', `/v1/shipments/${encodeURIComponent(awb)}`);
    return res.data;
  }

  async checkPincode(pincode) {
    const res = await this.request('GET', `/v1/pincodes/${encodeURIComponent(pincode)}`);
    return res.data;
  }

  // --- Write Endpoints (always pass stable Idempotency-Key + optional reconcileFn) ---

  async scheduleReattempt(awb, { date, slot, note = '' }, { idempotencyKey, reconcileFn } = {}) {
    return this.request('POST', `/v1/shipments/${encodeURIComponent(awb)}/reattempt`, {
      data: { date, slot, note },
      isWrite: true,
      idempotencyKey,
      reconcileFn,
    });
  }

  async updateAddress(awb, { line1, landmark = '', city, pincode }, { idempotencyKey, reconcileFn } = {}) {
    return this.request('POST', `/v1/shipments/${encodeURIComponent(awb)}/address`, {
      data: { line1, landmark, city, pincode },
      isWrite: true,
      idempotencyKey,
      reconcileFn,
    });
  }

  async updatePaymentMode(awb, { mode = 'prepaid' } = {}, { idempotencyKey, reconcileFn } = {}) {
    return this.request('POST', `/v1/shipments/${encodeURIComponent(awb)}/payment-mode`, {
      data: { mode },
      isWrite: true,
      idempotencyKey,
      reconcileFn,
    });
  }

  async confirmRto(awb, { reason }, { idempotencyKey, reconcileFn } = {}) {
    return this.request('POST', `/v1/shipments/${encodeURIComponent(awb)}/rto`, {
      data: { reason },
      isWrite: true,
      idempotencyKey,
      reconcileFn,
    });
  }

  async optOut(awb, { idempotencyKey, reconcileFn } = {}) {
    return this.request('POST', `/v1/shipments/${encodeURIComponent(awb)}/opt-out`, {
      data: {},
      isWrite: true,
      idempotencyKey,
      reconcileFn,
    });
  }

  async registerWebhook(url) {
    return this.request('POST', '/v1/webhooks', {
      data: { url },
      isWrite: true,
    });
  }

  async createSandboxNdr({ reason_code, language = 'en', customer_name = 'Test Customer' }) {
    const res = await this.request('POST', '/v1/sandbox/ndr', {
      data: { reason_code, language, customer_name },
      isWrite: true,
    });
    return res.data;
  }
}

module.exports = {
  TMSClient,
  TMSError,
  parseRetryAfterMs,
  hashKeyId,
};
