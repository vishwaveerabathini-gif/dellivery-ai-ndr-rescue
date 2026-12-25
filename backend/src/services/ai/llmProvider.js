const env = require('../../config/env');
const logger = require('../../utils/logger');
const { validateLlmResponse } = require('./responseValidator');

/**
 * Replaceable real LLM provider supporting Google Gemini and OpenAI APIs
 * with structured JSON output, timeouts, bounded retries, and token/cost estimation.
 *
 * NOTE: When no API key is configured, returns { configured: false } so callers
 * know explicitly that no live LLM call occurred (never fakes a real AI call).
 */

const ESTIMATED_COST_INR_PER_1K_TOKENS = {
  gemini: 0.03, // approx flash model INR/1k tokens
  openai: 0.04, // approx gpt-4o-mini blended INR/1k tokens
};

const DEFAULT_TIMEOUT_MS = 45000;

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
  maxRetries = 1,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  config = env,
}) {
  if (!isLlmConfigured(config)) {
    return {
      ok: false,
      configured: false,
      reason: 'LLM_NOT_CONFIGURED',
      provider: config.llmProvider,
    };
  }

  let attempt = 0;
  let lastErr = null;

  while (attempt <= maxRetries) {
    attempt += 1;
    try {
      const raw =
        config.llmProvider === 'openai'
          ? await callOpenAI({
              systemPrompt,
              userPrompt,
              apiKey: config.openaiApiKey,
              model: config.openaiModel,
              timeoutMs,
            })
          : await callGemini({
              systemPrompt,
              userPrompt,
              apiKey: config.geminiApiKey,
              model: config.geminiModel,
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
      if (err.status && err.status >= 400 && err.status < 500 && err.status !== 429) {
        break;
      }
      if (attempt <= maxRetries) {
        const expDelay = 600 * Math.pow(2, attempt - 1);
        const jitter = Math.floor(Math.random() * Math.min(250, expDelay * 0.25));
        await new Promise((r) => setTimeout(r, expDelay + jitter));
      }
    }
  }

  return {
    ok: false,
    configured: true,
    provider: config.llmProvider,
    reason: lastErr?.message || 'LLM_FAILED',
  };
}

module.exports = {
  DEFAULT_TIMEOUT_MS,
  isLlmConfigured,
  generateStructuredDecision,
};
