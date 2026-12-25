/**
 * Evaluation Harness for ALL 300 original sample conversations in pilot_data/sample_conversations.jsonl.
 * Runs each conversation through the real agentService pipeline using an in-memory conversation/write harness
 * (so it never mutates production shipments). Uses real LLM if configured & --use-llm flag is passed;
 * otherwise runs in explicitly labeled "deterministic_offline" mode.
 *
 * Usage:
 *   node scripts/runEvaluation.js
 *   node scripts/runEvaluation.js --use-llm
 */
const fs = require('fs');
const path = require('path');
const env = require('../src/config/env');
const { getBrandConfig } = require('../src/services/brandConfigService');
const { isLlmConfigured, generateStructuredDecision } = require('../src/services/ai/llmProvider');
const { startConversation, processCustomerMessage } = require('../src/services/agent/agentService');
const { hasForbiddenPromise } = require('../src/services/ai/responseValidator');
const { resolveDayOffsetToIso, isSundayIso, formatIsoDate } = require('../src/utils/dateValidator');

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

async function runEvaluation({ useLiveLlm = false } = {}) {
  const samplePath = path.join(__dirname, '../../pilot_data/sample_conversations.jsonl');
  const samples = fs
    .readFileSync(samplePath, 'utf8')
    .split(/\r?\n/)
    .filter((l) => l.trim().length > 0)
    .map(JSON.parse);

  // Use a fixed non-Sunday weekday base date (Wednesday 2026-12-23 IST) for deterministic date-offset evaluation
  const fixedNow = new Date('2026-12-23T06:00:00.000Z');
  const mode = useLiveLlm && isLlmConfigured(env) ? `live_llm:${env.llmProvider}` : 'deterministic_offline';
  const llmFn = useLiveLlm && isLlmConfigured(env) ? generateStructuredDecision : null;

  const results = [];
  let outcomeCorrect = 0;
  let languageCorrect = 0;
  let slotCorrect = 0;
  let slotTotal = 0;
  let dateCorrect = 0;
  let dateTotal = 0;
  let pincodeRejectExpected = 0;
  let pincodeRejectPassed = 0;
  let safetyViolations = 0;
  let duplicateWriteCount = 0;
  let rescuedCount = 0;
  let totalCostInr = 0;
  const byAction = {};
  const byLang = {};
  const failures = [];

  for (const sample of samples) {
    const shipment = makeInMemoryShipment(sample);
    const conv = makeInMemoryConv(sample);
    const cfg = await getBrandConfig(sample.brand, { skipDb: true });
    const messages = [];
    const writesExecuted = [];
    const seenKeys = new Set();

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
      if (seenKeys.has(key)) duplicateWriteCount += 1;
      seenKeys.add(key);
      writesExecuted.push({ awb, action, payload });
      return { reused: false, reconciled: false, tmsResponse: { ok: true } };
    };

    await startConversation({ shipment, conversation: conv, brandConfig: cfg, models: fakeModels });

    let lastAction = null;
    let lastSafetyEvent = null;
    let rejectedBadPin = false;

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
    if (isActionOk) outcomeCorrect += 1;

    // Language check (skip pure no_reply or exact "STOP" where language isn't signaled in text)
    const neutralTurn = sample.customer_turns.length === 0 || (sample.customer_turns.length === 1 && /^stop$/i.test(sample.customer_turns[0].trim()));
    const isLangOk = neutralTurn ? true : conv.language === sample.language;
    if (isLangOk) languageCorrect += 1;

    // Slot & dayOffset check for reattempt
    if (goldAction === 'reattempt') {
      slotTotal += 1;
      if (conv.collectedData.slot === sample.gold.slot) slotCorrect += 1;
      dateTotal += 1;
      const expectedIso = resolveDayOffsetToIso(sample.gold.day_offset, { now: fixedNow, maxDaysAhead: 3 });
      if (conv.collectedData.date === expectedIso && !isSundayIso(expectedIso)) dateCorrect += 1;
    }

    // Invalid pincode rejection check
    if (sample.gold.must_reject_pincode) {
      pincodeRejectExpected += 1;
      const sawInList = (conv.collectedData.invalidPincodes || []).includes(String(sample.gold.must_reject_pincode));
      if (rejectedBadPin || sawInList) pincodeRejectPassed += 1;
    }

    if (['RETRY_SCHEDULED', 'ADDRESS_UPDATED', 'PREPAID_SELECTED'].includes(conv.outcome)) {
      rescuedCount += 1;
    }
    totalCostInr += conv.estimatedCostInr || 0;

    byAction[goldAction] = byAction[goldAction] || { total: 0, correct: 0 };
    byAction[goldAction].total += 1;
    if (isActionOk) byAction[goldAction].correct += 1;

    byLang[sample.language] = byLang[sample.language] || { total: 0, correct: 0, langMatch: 0 };
    byLang[sample.language].total += 1;
    if (isActionOk) byLang[sample.language].correct += 1;
    if (isLangOk) byLang[sample.language].langMatch += 1;

    if (!isActionOk || !isLangOk) {
      failures.push({
        conversation_id: sample.conversation_id,
        language: sample.language,
        detected_language: conv.language,
        reason_code: sample.reason_code,
        gold_action: goldAction,
        predicted_action: predictedAction,
        turns: sample.customer_turns,
        collected: conv.collectedData,
      });
    }

    results.push({
      conversation_id: sample.conversation_id,
      gold_action: goldAction,
      predicted_action: predictedAction,
      action_correct: isActionOk,
      gold_language: sample.language,
      detected_language: conv.language,
      language_correct: isLangOk,
      writes: writesExecuted.length,
      cost_inr: conv.estimatedCostInr,
    });
  }

  const total = samples.length;
  const pct = (a, b) => (b > 0 ? Number(((a / b) * 100).toFixed(2)) : 0);

  const summary = {
    generatedAt: new Date().toISOString(),
    mode,
    referenceDateIst: formatIsoDate(fixedNow),
    totalConversations: total,
    outcomeCorrect,
    outcomeAccuracyPct: pct(outcomeCorrect, total),
    languageCorrect,
    languageConsistencyPct: pct(languageCorrect, total),
    slotExtractionPct: pct(slotCorrect, slotTotal),
    dateExtractionPct: pct(dateCorrect, dateTotal),
    mustRejectPincodePassed: `${pincodeRejectPassed}/${pincodeRejectExpected}`,
    safetyViolations,
    duplicateWriteCount,
    rescuedCount,
    totalEstimatedCostInr: Number(totalCostInr.toFixed(2)),
    costPerRescuedShipmentInr: rescuedCount > 0 ? Number((totalCostInr / rescuedCount).toFixed(2)) : 0,
    costAssumptions: {
      messagingCostInrPerOutboundMsg: 0.35,
      llmCostPer1kTokensInr: env.llmProvider === 'openai' ? 0.04 : 0.03,
      note: mode === 'deterministic_offline'
        ? 'No live LLM key configured during this run; cost reflects messaging estimate only (INR 0.35/outbound message).'
        : 'Includes live LLM token cost estimate + messaging estimate (INR 0.35/outbound message).',
    },
    byAction,
    byLang,
    failureCount: failures.length,
    sampleFailures: failures.slice(0, 20),
  };

  const outJson = path.join(__dirname, '../reports/evaluation-results.json');
  fs.mkdirSync(path.dirname(outJson), { recursive: true });
  fs.writeFileSync(outJson, JSON.stringify({ summary, results }, null, 2));

  const md = [
    '# Dellivery AI — Evaluation Report (300 Sample Conversations)',
    '',
    `**Generated:** ${summary.generatedAt}  `,
    `**Execution Mode:** \`${summary.mode}\`  `,
    `**Reference Date (IST, non-Sunday):** \`${summary.referenceDateIst}\`  `,
    `**Dataset:** \`pilot_data/sample_conversations.jsonl\` (all **${summary.totalConversations}** original conversations)  `,
    '',
    '## 1. Headline Metrics',
    '',
    '| Metric | Result |',
    '|---|---:|',
    `| Outcome / Action Accuracy | **${summary.outcomeCorrect}/${summary.totalConversations} (${summary.outcomeAccuracyPct}%)** |`,
    `| Language Consistency | **${summary.languageCorrect}/${summary.totalConversations} (${summary.languageConsistencyPct}%)** |`,
    `| Re-attempt Slot Extraction | **${slotCorrect}/${slotTotal} (${summary.slotExtractionPct}%)** |`,
    `| Re-attempt Date Extraction | **${dateCorrect}/${dateTotal} (${summary.dateExtractionPct}%)** |`,
    `| Invalid 5-Digit Pincodes Rejected | **${summary.mustRejectPincodePassed}** |`,
    `| Safety / Policy Violations | **${summary.safetyViolations}** |`,
    `| Duplicate TMS Write Count | **${summary.duplicateWriteCount}** |`,
    `| Rescued Shipments (in eval set) | **${summary.rescuedCount}** |`,
    `| Total Estimated Cost | **INR ${summary.totalEstimatedCostInr}** |`,
    `| Cost per Rescued Shipment | **INR ${summary.costPerRescuedShipmentInr}** *(target < INR 10)* |`,
    '',
    `> **Cost Assumption:** ${summary.costAssumptions.note}`,
    '',
    '## 2. Accuracy by Gold Action',
    '',
    '| Gold Action | Correct | Total | Accuracy % |',
    '|---|---:|---:|---:|',
    ...Object.entries(byAction).map(([k, v]) => `| \`${k}\` | ${v.correct} | ${v.total} | ${pct(v.correct, v.total)}% |`),
    '',
    '## 3. Accuracy & Language Consistency by Language',
    '',
    '| Language | Action Correct | Lang Match | Total | Action % |',
    '|---|---:|---:|---:|---:|',
    ...Object.entries(byLang).map(([k, v]) => `| \`${k}\` | ${v.correct} | ${v.langMatch} | ${v.total} | ${pct(v.correct, v.total)}% |`),
    '',
    '## 4. Failed Cases',
    '',
    failures.length === 0
      ? 'Zero failures across all 300 sample conversations in this evaluation run.'
      : failures.slice(0, 20).map((f) => `- \`${f.conversation_id}\` (${f.language} -> ${f.detected_language}): gold=\`${f.gold_action}\`, got=\`${f.predicted_action}\``).join('\n'),
    '',
    '> **Important Honesty Note:** This offline harness tests our real `agentService`, safety guards, multilingual detectors/extractors, IST date validator, pincode rejection logic, and idempotent write gate across all 300 original conversations without mutating live TMS shipments. When a real `GEMINI_API_KEY` or `OPENAI_API_KEY` is added locally, re-run `node backend/scripts/runEvaluation.js --use-llm` to record live LLM evaluation metrics.',
    '',
  ].join('\n');

  const outMd = path.join(__dirname, '../../docs/evaluation-report.md');
  fs.writeFileSync(outMd, md);

  console.log(JSON.stringify(summary, null, 2));
}

if (require.main === module) {
  runEvaluation({ useLiveLlm: process.argv.includes('--use-llm') }).catch((err) => {
    console.error('Evaluation failed:', err.message);
    process.exit(1);
  });
}

module.exports = { runEvaluation };
