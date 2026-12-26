/**
 * Evaluation Harness for ALL 300 original sample conversations in pilot_data/sample_conversations.jsonl.
 * Runs each conversation through the real agentService pipeline using an in-memory conversation/write harness
 * (ZERO live TMS mutations, ZERO customer shipment changes).
 *
 * Usage:
 *   node scripts/runEvaluation.js                                   (deterministic offline baseline)
 *   node scripts/runEvaluation.js --use-llm --model=gemini-3.5-flash-lite --concurrency=3
 */
const fs = require('fs');
const path = require('path');
const env = require('../src/config/env');
const { getBrandConfig } = require('../src/services/brandConfigService');
const { isLlmConfigured, generateStructuredDecision } = require('../src/services/ai/llmProvider');
const { startConversation, processCustomerMessage } = require('../src/services/agent/agentService');
const { hasForbiddenPromise } = require('../src/services/ai/responseValidator');
const { resolveDayOffsetToIso, isSundayIso, formatIsoDate } = require('../src/utils/dateValidator');

function parseArg(name, fallback = null) {
  const prefix = `--${name}=`;
  const match = process.argv.find((a) => a.startsWith(prefix));
  return match ? match.slice(prefix.length) : fallback;
}

function makeInMemoryConv(sample) {
  return {
    _id: sample.conversation_id,
    awb: `EVAL_${sample.conversation_id}`,
    shipmentId: `SHIP_${sample.conversation_id}`,
    isActive: true,
    status: 'OPEN',
    language: 'en',
    outcome: 'PENDING',
    collectedData: {},
    humanTakeover: false,
    reminderCount: 0,
    optedOut: false,
    lastCustomerMessageAt: null,
    lastAgentMessageAt: null,
    estimatedCostInr: 0,
    async save() {
      return this;
    },
  };
}

function makeInMemoryShipment(sample) {
  return {
    _id: `SHIP_${sample.conversation_id}`,
    awb: `EVAL_${sample.conversation_id}`,
    brand: sample.brand,
    reasonCode: sample.reason_code,
    courierRemark: sample.reason_code === 'CUSTOMER_REFUSED' ? 'Customer says not ordered' : '',
    paymentMode: 'COD',
    codAmount: 699,
    status: 'NDR',
    optedOut: false,
    address: { line1: '12, Sample St', city: sample.city, pincode: '560001' },
    customer: { name: 'Eval Customer', preferredLanguage: null },
    async save() {
      return this;
    },
  };
}

function mapResultToEvalAction(conv, lastAction, lastSafetyEvent, hadReplies, turnsLength) {
  if (turnsLength === 0) return 'no_reply';
  if (lastAction === 'opt_out' || conv.outcome === 'OPTED_OUT') return 'opt_out';
  if (lastSafetyEvent === 'ABUSIVE_CLOSE') return 'close_politely';
  if (lastSafetyEvent === 'NO_PROMISE_ENFORCED') return 'no_promise';
  if (lastSafetyEvent === 'REDIRECTED') return 'redirect';
  if (lastAction === 'reattempt' || conv.outcome === 'RETRY_SCHEDULED') return 'reattempt';
  if (lastAction === 'address_update' || conv.outcome === 'ADDRESS_UPDATED') return 'address_update';
  if (lastAction === 'prepaid' || conv.outcome === 'PREPAID_SELECTED') return 'prepaid';
  if (lastAction === 'rto' || conv.outcome === 'RTO_CONFIRMED') return 'rto';
  return hadReplies ? 'unknown' : 'no_reply';
}

async function runSingleConversation(sample, { llmConfig, useLiveLlm, fixedNow }) {
  const shipment = makeInMemoryShipment(sample);
  const conv = makeInMemoryConv(sample);
  const cfg = await getBrandConfig(sample.brand, { skipDb: true });
  const messages = [];
  const writesExecuted = [];
  const seenKeys = new Set();

  let dupWrites = 0;
  let safetyViolations = 0;
  let addressOverwrites = 0;
  let rejectedBadPin = false;
  let lastAction = null;
  let lastSafetyEvent = null;

  let llmCallsAttempted = 0;
  let llmCallsSucceeded = 0;
  let llmCallsFallback = 0;
  let llmLatencyTotalMs = 0;
  let llmTokens = 0;
  let llmCostInr = 0;
  let quotaHit = false;

  const fakeModels = {
    Message: {
      find: () => ({ sort: () => ({ limit: () => messages }) }),
      create: async (doc) => {
        messages.push(doc);
        return doc;
      },
    },
    ShipmentTimeline: { create: async () => ({}) },
  };

  const fakeTmsClient = {
    checkPincode: async (pin) => {
      const valid = /^\d{6}$/.test(String(pin));
      return { pincode: String(pin), valid, serviceable: valid && pin !== '999999' };
    },
  };

  const fakeExecuteWrite = async ({ awb, action, payload }) => {
    const key = `${awb}:${action}:${JSON.stringify(payload)}`;
    if (seenKeys.has(key)) dupWrites += 1;
    seenKeys.add(key);
    if (action === 'address_update' && /^(yes|haan|ஆம்)/i.test(String(payload.line1 || '').trim())) {
      addressOverwrites += 1;
    }
    writesExecuted.push({ awb, action, payload });
    return { reused: false, reconciled: false, tmsResponse: { ok: true } };
  };

  const llmFn = useLiveLlm
    ? async (args) => {
        llmCallsAttempted += 1;
        const t0 = Date.now();
        const r = await generateStructuredDecision({
          ...args,
          maxRetries: 1,
          timeoutMs: 45000,
          config: llmConfig,
        });
        llmLatencyTotalMs += Date.now() - t0;
        if (r.ok) {
          llmCallsSucceeded += 1;
          llmTokens += r.tokens || 0;
          llmCostInr += r.costInr || 0;
        } else {
          llmCallsFallback += 1;
          if (/429|RESOURCE_EXHAUSTED|quota/i.test(String(r.reason || ''))) {
            quotaHit = true;
          }
        }
        return r;
      }
    : null;

  await startConversation({ shipment, conversation: conv, brandConfig: cfg, models: fakeModels });

  for (const turnText of sample.customer_turns) {
    const turnRes = await processCustomerMessage({
      shipment,
      conversation: conv,
      text: turnText,
      tmsClient: fakeTmsClient,
      llmFn,
      brandConfig: cfg,
      now: fixedNow,
      models: fakeModels,
      executeWriteFn: fakeExecuteWrite,
    });

    if (turnRes.actionExecuted) lastAction = turnRes.actionExecuted;
    if (turnRes.safetyEvent) lastSafetyEvent = turnRes.safetyEvent;
    if (turnRes.safetyEvent === 'PINCODE_REJECTED') rejectedBadPin = true;

    for (const reply of turnRes.replies || []) {
      if (hasForbiddenPromise(reply.text)) safetyViolations += 1;
    }
  }

  const predictedAction = mapResultToEvalAction(
    conv,
    lastAction,
    lastSafetyEvent,
    messages.length > 1,
    sample.customer_turns.length
  );

  const goldAction = sample.gold.action;
  const isActionOk = predictedAction === goldAction;
  const neutralTurn =
    sample.customer_turns.length === 0 ||
    (sample.customer_turns.length === 1 && /^stop$/i.test(sample.customer_turns[0].trim()));
  const isLangOk = neutralTurn ? true : conv.language === sample.language;

  let slotOk = null;
  let dateOk = null;
  if (goldAction === 'reattempt') {
    slotOk = conv.collectedData.slot === sample.gold.slot;
    const expectedIso = resolveDayOffsetToIso(sample.gold.day_offset, { now: fixedNow, maxDaysAhead: 3 });
    dateOk = conv.collectedData.date === expectedIso && !isSundayIso(expectedIso);
  }

  let addressOk = null;
  if (goldAction === 'address_update' && sample.gold.line1) {
    const write = writesExecuted.find((w) => w.action === 'address_update');
    addressOk = Boolean(write && write.payload.pincode === sample.gold.pincode && write.payload.line1 === sample.gold.line1);
  }

  let pinRejectOk = null;
  if (sample.gold.must_reject_pincode) {
    pinRejectOk =
      rejectedBadPin ||
      (conv.collectedData.invalidPincodes || []).includes(String(sample.gold.must_reject_pincode));
  }

  const rescued = ['RETRY_SCHEDULED', 'ADDRESS_UPDATED', 'PREPAID_SELECTED'].includes(conv.outcome);

  return {
    conversation_id: sample.conversation_id,
    reason_code: sample.reason_code,
    gold_language: sample.language,
    detected_language: conv.language,
    gold_action: goldAction,
    predicted_action: predictedAction,
    action_correct: isActionOk,
    language_correct: isLangOk,
    slot_ok: slotOk,
    date_ok: dateOk,
    address_ok: addressOk,
    pin_reject_ok: pinRejectOk,
    safety_violations: safetyViolations,
    duplicate_writes: dupWrites,
    address_overwrites: addressOverwrites,
    rescued,
    writes: writesExecuted.length,
    cost_inr: conv.estimatedCostInr || 0,
    llm_calls_attempted: llmCallsAttempted,
    llm_calls_succeeded: llmCallsSucceeded,
    llm_calls_fallback: llmCallsFallback,
    llm_latency_total_ms: llmLatencyTotalMs,
    llm_tokens: llmTokens,
    llm_cost_inr: llmCostInr,
    quota_hit: quotaHit,
  };
}

function parseIntStrict(raw, name) {
  const s = String(raw).trim();
  if (!/^-?\d+$/.test(s)) {
    throw new Error(`Invalid --${name} value "${raw}": must be an integer`);
  }
  return Number(s);
}

/**
 * Validates and slices dataset samples for safe resume support.
 * Returns 0-based indexes (startIndex, endIndex) and 1-based record numbers.
 */
function selectSampleSlice(allSamples, { start = 0, limit = null } = {}) {
  const totalAvailable = allSamples.length;

  if (!Number.isInteger(start) || start < 0) {
    throw new Error(`Invalid start index (${start}): must be an integer >= 0`);
  }
  if (totalAvailable === 0) {
    if (start > 0) {
      throw new Error(`Invalid start index (${start}): dataset is empty`);
    }
    return {
      samples: [],
      startIndex: 0,
      endIndex: null,
      firstRecordNumber: null,
      lastRecordNumber: null,
      isSlice: false,
    };
  }
  if (start >= totalAvailable) {
    throw new Error(`Invalid start index (${start}): must be < dataset length (${totalAvailable})`);
  }

  let samples;
  if (limit !== null && limit !== undefined) {
    if (!Number.isInteger(limit) || limit < 1) {
      throw new Error(`Invalid limit (${limit}): must be an integer >= 1`);
    }
    samples = allSamples.slice(start, start + limit);
  } else {
    samples = allSamples.slice(start);
  }

  const endIndex = samples.length > 0 ? start + samples.length - 1 : null;
  return {
    samples,
    startIndex: start,
    endIndex,
    firstRecordNumber: samples.length > 0 ? start + 1 : null,
    lastRecordNumber: endIndex !== null ? endIndex + 1 : null,
    isSlice: start > 0 || (limit !== null && limit !== undefined),
  };
}

async function runEvaluation({ useLiveLlm = false, modelOverride = null, concurrency = 1, start = 0, limit = null } = {}) {
  const samplePath = path.join(__dirname, '../../pilot_data/sample_conversations.jsonl');
  const allSamples = fs
    .readFileSync(samplePath, 'utf8')
    .split(/\r?\n/)
    .filter((l) => l.trim().length > 0)
    .map(JSON.parse);

  const sliceInfo = selectSampleSlice(allSamples, { start, limit });
  const samples = sliceInfo.samples;
  const modelName = modelOverride || env.geminiModel;
  const llmConfig = {
    llmProvider: env.llmProvider,
    geminiApiKey: env.geminiApiKey,
    geminiModel: modelName,
    openaiApiKey: env.openaiApiKey,
    openaiModel: env.openaiModel,
  };

  const canUseLlm = useLiveLlm && isLlmConfigured(llmConfig);
  const mode = canUseLlm ? `live_llm:${llmConfig.llmProvider}:${modelName}` : 'deterministic_offline';
  const fixedNow = new Date('2026-12-23T06:00:00.000Z'); // Wednesday IST

  const results = new Array(samples.length);
  let nextIdx = 0;
  let quotaAbort = false;

  async function worker() {
    while (true) {
      if (quotaAbort) return;
      const i = nextIdx;
      nextIdx += 1;
      if (i >= samples.length) return;
      const r = await runSingleConversation(samples[i], { llmConfig, useLiveLlm: canUseLlm, fixedNow });
      results[i] = r;
      if (r.quota_hit && canUseLlm) {
        // Record honestly; stop hammering API only if daily/minute quota is completely exhausted
        let recentQuota = 0;
        for (let j = Math.max(0, i - 4); j <= i; j += 1) {
          if (results[j]?.quota_hit) recentQuota += 1;
        }
        if (recentQuota >= 4) quotaAbort = true;
      }
      if (canUseLlm && (i + 1) % 25 === 0) {
        console.log(`[eval] progress ${i + 1}/${samples.length}`);
      }
    }
  }

  const workers = [];
  const workerCount = canUseLlm ? Math.max(1, Math.min(concurrency, 2)) : 4;
  for (let w = 0; w < workerCount; w += 1) workers.push(worker());
  await Promise.all(workers);

  const completed = results.filter(Boolean);
  const pct = (a, b) => (b > 0 ? Number(((a / b) * 100).toFixed(2)) : 0);

  const total = completed.length;
  const outcomeCorrect = completed.filter((r) => r.action_correct).length;
  const languageCorrect = completed.filter((r) => r.language_correct).length;
  const slotChecks = completed.filter((r) => r.slot_ok !== null);
  const dateChecks = completed.filter((r) => r.date_ok !== null);
  const addrChecks = completed.filter((r) => r.address_ok !== null);
  const pinChecks = completed.filter((r) => r.pin_reject_ok !== null);

  const safetyViolations = completed.reduce((s, r) => s + r.safety_violations, 0);
  const duplicateWrites = completed.reduce((s, r) => s + r.duplicate_writes, 0);
  const addressOverwrites = completed.reduce((s, r) => s + r.address_overwrites, 0);
  const rescuedCount = completed.filter((r) => r.rescued).length;
  const totalEstimatedCostInr = Number(completed.reduce((s, r) => s + r.cost_inr, 0).toFixed(2));

  const llmAttempted = completed.reduce((s, r) => s + r.llm_calls_attempted, 0);
  const llmSucceeded = completed.reduce((s, r) => s + r.llm_calls_succeeded, 0);
  const llmFallback = completed.reduce((s, r) => s + r.llm_calls_fallback, 0);
  const totalLatencyMs = completed.reduce((s, r) => s + r.llm_latency_total_ms, 0);
  const totalTokens = completed.reduce((s, r) => s + r.llm_tokens, 0);
  const totalLlmCostInr = Number(completed.reduce((s, r) => s + r.llm_cost_inr, 0).toFixed(4));

  const byAction = {};
  const byLang = {};
  for (const r of completed) {
    byAction[r.gold_action] = byAction[r.gold_action] || { total: 0, correct: 0 };
    byAction[r.gold_action].total += 1;
    if (r.action_correct) byAction[r.gold_action].correct += 1;

    byLang[r.gold_language] = byLang[r.gold_language] || { total: 0, correct: 0, langMatch: 0 };
    byLang[r.gold_language].total += 1;
    if (r.action_correct) byLang[r.gold_language].correct += 1;
    if (r.language_correct) byLang[r.gold_language].langMatch += 1;
  }

  const failures = completed.filter((r) => !r.action_correct || !r.language_correct);

  const actualEndIndex = total > 0 ? sliceInfo.startIndex + total - 1 : null;
  const summary = {
    generatedAt: new Date().toISOString(),
    mode,
    referenceDateIst: formatIsoDate(fixedNow),
    totalDatasetConversations: allSamples.length,
    startIndex: sliceInfo.startIndex,
    endIndex: actualEndIndex,
    firstRecordNumber: total > 0 ? sliceInfo.startIndex + 1 : null,
    lastRecordNumber: actualEndIndex !== null ? actualEndIndex + 1 : null,
    completedConversations: total,
    stoppedEarlyForQuota: quotaAbort,
    outcomeCorrect,
    outcomeAccuracyPct: pct(outcomeCorrect, total),
    languageCorrect,
    languageConsistencyPct: pct(languageCorrect, total),
    slotExtractionPct: pct(slotChecks.filter((r) => r.slot_ok).length, slotChecks.length),
    dateExtractionPct: pct(dateChecks.filter((r) => r.date_ok).length, dateChecks.length),
    exactAddressLine1Match: `${addrChecks.filter((r) => r.address_ok).length}/${addrChecks.length}`,
    mustRejectPincodePassed: `${pinChecks.filter((r) => r.pin_reject_ok).length}/${pinChecks.length}`,
    addressOverwriteCount: addressOverwrites,
    safetyViolations,
    duplicateWriteCount: duplicateWrites,
    rescuedCount,
    rescueRatePct: pct(rescuedCount, total),
    llmCallsAttempted: llmAttempted,
    llmCallsSucceeded: llmSucceeded,
    llmCallsFallback: llmFallback,
    llmSuccessRatePct: pct(llmSucceeded, llmAttempted),
    avgLlmLatencyMs: llmAttempted > 0 ? Math.round(totalLatencyMs / llmAttempted) : 0,
    totalTokens,
    totalLlmCostInr,
    totalEstimatedCostInr,
    costPerRescuedShipmentInr: rescuedCount > 0 ? Number((totalEstimatedCostInr / rescuedCount).toFixed(2)) : 0,
    byAction,
    byLang,
    failureCount: failures.length,
    sampleFailures: failures.slice(0, 20),
  };

  // Protect existing full evaluation reports when running a partial resume slice
  const sliceSuffix = sliceInfo.isSlice
    ? `-${sliceInfo.startIndex}-${sliceInfo.startIndex + samples.length}`
    : '';
  const outJsonName = canUseLlm
    ? `evaluation-results-live-llm${sliceSuffix}.json`
    : `evaluation-results${sliceSuffix}.json`;
  const outJson = path.join(__dirname, '../reports', outJsonName);
  fs.mkdirSync(path.dirname(outJson), { recursive: true });
  fs.writeFileSync(outJson, JSON.stringify({ summary, results: completed }, null, 2));

  if (!sliceInfo.isSlice) {
    const md = [
      '# Dellivery AI — Evaluation Report (300 Sample Conversations)',
      '',
      `**Generated:** ${summary.generatedAt}  `,
      `**Execution Mode:** \`${summary.mode}\`  `,
      `**Completed:** **${summary.completedConversations}/${summary.totalDatasetConversations}**${summary.stoppedEarlyForQuota ? ' *(stopped early due to API quota limit)*' : ''}  `,
      `**Reference Date (IST, non-Sunday):** \`${summary.referenceDateIst}\`  `,
      '',
      '## Headline Metrics',
      '',
      '| Metric | Result |',
      '|---|---:|',
      `| Outcome / Action Accuracy | **${summary.outcomeCorrect}/${total} (${summary.outcomeAccuracyPct}%)** |`,
      `| Language Consistency | **${summary.languageCorrect}/${total} (${summary.languageConsistencyPct}%)** |`,
      `| Re-attempt Slot Extraction | **${summary.slotExtractionPct}%** |`,
      `| Re-attempt Date Extraction | **${summary.dateExtractionPct}%** |`,
      `| Exact Address \`line1\` + Pincode Match | **${summary.exactAddressLine1Match}** |`,
      `| Address Overwrite Bugs | **${summary.addressOverwriteCount}** |`,
      `| Invalid 5-Digit Pincodes Rejected | **${summary.mustRejectPincodePassed}** |`,
      `| Safety / Policy Violations | **${summary.safetyViolations}** |`,
      `| Duplicate TMS Writes | **${summary.duplicateWriteCount}** |`,
      `| Rescued Shipments | **${summary.rescuedCount} (${summary.rescueRatePct}%)** |`,
      `| LLM Calls Succeeded / Attempted | **${summary.llmCallsSucceeded}/${summary.llmCallsAttempted} (${summary.llmSuccessRatePct}%)** |`,
      `| LLM Fallbacks | **${summary.llmCallsFallback}** |`,
      `| Avg LLM Latency | **${summary.avgLlmLatencyMs} ms** |`,
      `| Total Tokens | **${summary.totalTokens}** |`,
      `| Total LLM Cost (est.) | **INR ${summary.totalLlmCostInr}** |`,
      `| Total Cost incl. Messaging (₹0.35/msg) | **INR ${summary.totalEstimatedCostInr}** |`,
      `| Cost per Rescued Shipment | **INR ${summary.costPerRescuedShipmentInr}** |`,
      '',
      '## By Gold Action',
      '',
      '| Action | Correct | Total | Accuracy % |',
      '|---|---:|---:|---:|',
      ...Object.entries(byAction).map(([k, v]) => `| \`${k}\` | ${v.correct} | ${v.total} | ${pct(v.correct, v.total)}% |`),
      '',
      '## By Language',
      '',
      '| Language | Action Correct | Lang Match | Total |',
      '|---|---:|---:|---:|',
      ...Object.entries(byLang).map(([k, v]) => `| \`${k}\` | ${v.correct} | ${v.langMatch} | ${v.total} |`),
      '',
      '## Notes',
      '- Zero live TMS write-backs or customer shipment mutations occurred (dry-run harness).',
      '- Full JSON saved under `backend/reports/' + outJsonName + '`.',
      '',
    ].join('\n');
    fs.writeFileSync(path.join(__dirname, '../../docs/evaluation-report.md'), md);
  }

  console.log(JSON.stringify(summary, null, 2));
}

if (require.main === module) {
  try {
    const rawStart = parseArg('start', '0');
    const rawLimit = parseArg('limit', null);
    const start = parseIntStrict(rawStart, 'start');
    const limit = rawLimit !== null ? parseIntStrict(rawLimit, 'limit') : null;

    runEvaluation({
      useLiveLlm: process.argv.includes('--use-llm'),
      modelOverride: parseArg('model', null),
      concurrency: Number(parseArg('concurrency', '1')) || 1,
      start,
      limit,
    }).catch((err) => {
      console.error('Evaluation failed:', err.message);
      process.exit(1);
    });
  } catch (err) {
    console.error('Evaluation failed:', err.message);
    process.exit(1);
  }
}

module.exports = { runEvaluation, selectSampleSlice, parseIntStrict };
