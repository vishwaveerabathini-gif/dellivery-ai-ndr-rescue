const env = require('../../config/env');
const logger = require('../../utils/logger');
const { validateLlmResponse } = require('./responseValidator');
const { parseRetryAfterMs } = require('../tms/tmsRetry');
const { defaultGeminiRateLimiter } = require('./llmRateLimiter');

/**
 * Replaceable real LLM provider supporting Google Gemini and OpenAI APIs
 * with structured JSON output, shared rate limiting (>= 5s spacing for Gemini free tier),
 * Retry-After + exponential backoff on 429/503, timeouts, bounded retries, and token/cost tracking.
 *
 * NOTE: When no API key is configured, returns { configured: false } so callers
 * know explicitly that no live LLM call occurred (never fakes a real AI call).
 */

const ESTIMATED_COST_INR_PER_1K_TOKENS = {
  gemini: 0.03, // approx flash model INR/1k tokens
  openai: 0.04, // approx gpt-4o-mini blended INR/1k tokens
};

const DEFAULT_TIMEOUT_MS = 45000;
const DEFAULT_BASE_BACKOFF_MS = 5000;
const MAX_BACKOFF_MS = 65000;

function extractRetryDelayMs({ retryAfterHeader, bodyText, attempt, baseBackoffMs = DEFAULT_BASE_BACKOFF_MS }) {
  if (retryAfterHeader !== undefined && retryAfterHeader !== null && retryAfterHeader !== '') {
    return parseRetryAfterMs(retryAfterHeader, baseBackoffMs);
  }
  // Gemini JSON error messages occasionally include "Please retry in 12.3s"
  const bodyMatch = String(bodyText || '').match(/retry\s+in\s+(\d+(?:\.\d+)?)\s*s/i);
  if (bodyMatch) {
    const secs = Number(bodyMatch[1]);
    if (!Number.isNaN(secs) && secs >= 0) {
      return Math.min(Math.max(1000, Math.ceil(secs * 1000)), MAX_BACKOFF_MS);
    }
  }
  const expDelay = baseBackoffMs * Math.pow(2, attempt - 1);
  const jitter = Math.floor(Math.random() * Math.min(1000, Math.max(10, expDelay * 0.2)));
  return Math.min(expDelay + jitter, MAX_BACKOFF_MS);
}

async function fetchWithTimeout(url, options, timeoutMs = DEFAULT_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function callGemini({ systemPrompt, userPrompt, apiKey, model, timeoutMs }) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetchWithTimeout(
    url,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: 'application/json',
        },
      }),
    },
    timeoutMs
  );

  if (!res.ok) {
    const bodyText = await res.text().catch(() => '');
    const err = new Error(`Gemini HTTP ${res.status}: ${bodyText.slice(0, 200)}`);
    err.status = res.status;
    err.retryAfter = res.headers?.get ? res.headers.get('retry-after') : null;
    err.bodyText = bodyText;
    throw err;
  }

  const json = await res.json();
  const text = json?.candidates?.[0]?.content?.parts?.[0]?.text || '';
  const tokens =
    (json?.usageMetadata?.promptTokenCount || 0) +
    (json?.usageMetadata?.candidatesTokenCount || 0);
  const costInr = Number(((tokens / 1000) * ESTIMATED_COST_INR_PER_1K_TOKENS.gemini).toFixed(4));
  return { rawText: text, tokens, costInr, provider: 'gemini', model };
}

async function callOpenAI({ systemPrompt, userPrompt, apiKey, model, timeoutMs }) {
  const res = await fetchWithTimeout(
    'https://api.openai.com/v1/chat/completions',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
    },
    timeoutMs
  );

  if (!res.ok) {
    const bodyText = await res.text().catch(() => '');
    const err = new Error(`OpenAI HTTP ${res.status}: ${bodyText.slice(0, 200)}`);
    err.status = res.status;
    err.retryAfter = res.headers?.get ? res.headers.get('retry-after') : null;
    err.bodyText = bodyText;
    throw err;
  }

  const json = await res.json();
  const text = json?.choices?.[0]?.message?.content || '';
  const tokens = json?.usage?.total_tokens || 0;
  const costInr = Number(((tokens / 1000) * ESTIMATED_COST_INR_PER_1K_TOKENS.openai).toFixed(4));
  return { rawText: text, tokens, costInr, provider: 'openai', model };
}

function isLlmConfigured(config = env) {
  if (config.llmProvider === 'openai') return Boolean(config.openaiApiKey);
  return Boolean(config.geminiApiKey);
}

async function generateStructuredDecision({
  systemPrompt,
  userPrompt,
  fallbackLanguage = 'en',
  maxRetries = 2,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  baseBackoffMs = DEFAULT_BASE_BACKOFF_MS,
  config = env,
  rateLimiter = defaultGeminiRateLimiter,
  sleepFn = (ms) => new Promise((r) => setTimeout(r, ms)),
}) {
  if (!isLlmConfigured(config)) {
    return {
      ok: false,
      configured: false,
      reason: 'LLM_NOT_CONFIGURED',
      provider: config.llmProvider,
    };
  }

  const isGemini = config.llmProvider !== 'openai';
  let attempt = 0;
  let lastErr = null;

  while (attempt <= maxRetries) {
    attempt += 1;
    // EVERY attempt (initial request AND every retry) passes through the shared rate limiter
    if (isGemini && rateLimiter) {
      await rateLimiter.acquire();
    }

    try {
      const raw = isGemini
        ? await callGemini({
            systemPrompt,
            userPrompt,
            apiKey: config.geminiApiKey,
            model: config.geminiModel,
            timeoutMs,
          })
        : await callOpenAI({
            systemPrompt,
            userPrompt,
            apiKey: config.openaiApiKey,
            model: config.openaiModel,
            timeoutMs,
          });

      const validated = validateLlmResponse(raw.rawText, fallbackLanguage);
      if (!validated.valid) {
        throw new Error(`Invalid LLM JSON: ${validated.error}`);
      }

      return {
        ok: true,
        configured: true,
        provider: raw.provider,
        model: raw.model,
        tokens: raw.tokens,
        costInr: raw.costInr,
        attempts: attempt,
        guardrailTriggered: validated.guardrailTriggered,
        data: validated.data,
      };
    } catch (err) {
      lastErr = err;
      logger.warn('LLM call failed', {
        provider: config.llmProvider,
        attempt,
        status: err.status || null,
        error: err.message,
      });

      // Do not retry non-retryable client errors (400, 401, 403, 404, etc.)
      if (err.status && err.status >= 400 && err.status < 500 && err.status !== 429) {
        break;
      }

      const isRateOrOverload = err.status === 429 || err.status === 503;
      const delayMs = extractRetryDelayMs({
        retryAfterHeader: isRateOrOverload ? err.retryAfter : null,
        bodyText: isRateOrOverload ? err.bodyText : '',
        attempt,
        baseBackoffMs,
      });

      // Push cooldown onto the shared limiter so concurrent queued requests also respect Retry-After/backoff
      if (isGemini && rateLimiter && isRateOrOverload) {
        rateLimiter.cooldown(delayMs);
      }

      if (attempt <= maxRetries) {
        logger.warn('Backing off before LLM retry', {
          provider: config.llmProvider,
          attempt,
          status: err.status || null,
          delayMs,
        });
        await sleepFn(delayMs);
      }
    }
  }

  return {
    ok: false,
    configured: true,
    provider: config.llmProvider,
    attempts: attempt,
    reason: lastErr?.message || 'LLM_FAILED',
  };
}

module.exports = {
  DEFAULT_TIMEOUT_MS,
  DEFAULT_BASE_BACKOFF_MS,
  extractRetryDelayMs,
  isLlmConfigured,
  generateStructuredDecision,
};
