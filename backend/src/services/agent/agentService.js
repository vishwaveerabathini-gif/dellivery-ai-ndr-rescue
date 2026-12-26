const { Conversation, Message, Shipment, ShipmentTimeline } = require('../../models');
const { executeIdempotentWrite } = require('../tms/tmsOperations');
const { getBrandConfig } = require('../brandConfigService');
const { detectLanguage } = require('../ai/languageDetector');
const { classifyIntent } = require('../ai/intentClassifier');
const { extractFields } = require('../ai/outcomeExtractor');
const { buildAgentPrompt } = require('../ai/promptBuilder');
const llmProvider = require('../ai/llmProvider');
const { safeNoPromiseReply } = require('../ai/responseValidator');
const {
  validateDeliveryDate,
  getAllowedDeliveryDates,
  resolveDayOffsetToIso,
} = require('../../utils/dateValidator');
const tpl = require('./agentTemplates');
const logger = require('../../utils/logger');

/**
 * Core stateful NDR recovery conversation engine.
 * - Safety guards (STOP opt-out, abuse, no-promise, off-topic redirect) execute deterministically.
 * - Real LLM (Gemini / OpenAI) enriches understanding & phrasing when configured.
 * - Server-side validators check IST dates, Sundays, required address fields, and live TMS pincode serviceability.
 * - TMS write-back executes ONLY after explicit customer confirmation and uses idempotency + state reconciliation.
 */

const ACTION_TO_OUTCOME = {
  reattempt: 'RETRY_SCHEDULED',
  address_update: 'ADDRESS_UPDATED',
  prepaid: 'PREPAID_SELECTED',
  rto: 'RTO_CONFIRMED',
};

const ACTION_TO_SHIPMENT_STATUS = {
  reattempt: 'RESCHEDULED',
  address_update: 'ADDRESS_UPDATED',
  prepaid: 'PREPAID_SELECTED',
  rto: 'RTO_CONFIRMED',
};

const ACTION_TO_TMS_OP = {
  reattempt: 'reattempt',
  address_update: 'address_update',
  prepaid: 'payment_mode',
  rto: 'rto',
};

function computeMessageCost(brandConfig, llmCostInr = 0) {
  return Number(((brandConfig?.costPerMessageInr ?? 0.35) + (llmCostInr || 0)).toFixed(4));
}

async function logTimeline(timelineModel, { awb, shipmentId, event, actor, detail, meta = {} }) {
  if (!timelineModel) return;
  await timelineModel.create({ awb, shipmentId, event, actor, detail, meta, occurredAt: new Date() });
}

async function saveMessage(messageModel, doc) {
  if (!messageModel) return { ...doc, createdAt: new Date() };
  return messageModel.create(doc);
}

async function startConversation({
  shipment,
  conversation,
  brandConfig = null,
  models = { Message, ShipmentTimeline },
}) {
  const cfg = brandConfig || (await getBrandConfig(shipment.brand));
  const lang = cfg.supportedLanguages.includes(conversation.language)
    ? conversation.language
    : cfg.defaultLanguage || 'en';

  const existingMsgs = models.Message
    ? await models.Message.find({ conversationId: conversation._id }).sort({ createdAt: 1 })
    : [];
  if (existingMsgs.length > 0) {
    return { conversation, messages: existingMsgs, greetingCreated: false };
  }

  const text = tpl.openingMessage(shipment, lang);
  const greeting = await saveMessage(models.Message, {
    conversationId: conversation._id,
    awb: shipment.awb,
    sender: 'agent',
    text,
    language: lang,
    messageType: 'chat',
    aiMeta: { provider: 'template', intent: 'OPENING', usedFallback: false },
  });

  conversation.language = lang;
  conversation.status = 'AWAITING_CUSTOMER';
  conversation.lastAgentMessageAt = new Date();
  conversation.estimatedCostInr = (conversation.estimatedCostInr || 0) + computeMessageCost(cfg, 0);
  await conversation.save();

  await logTimeline(models.ShipmentTimeline, {
    awb: shipment.awb,
    shipmentId: shipment._id,
    event: 'CONVERSATION_STARTED',
    actor: 'agent',
    detail: `Started recovery chat in ${lang} for ${shipment.reasonCode}`,
    meta: { conversationId: String(conversation._id), language: lang },
  });

  return { conversation, messages: [greeting], greetingCreated: true };
}

/**
 * Pure-ish turn processor usable both with live MongoDB/TMS/LLM and inside the 300-conversation eval harness.
 */
async function processCustomerMessage({
  shipment,
  conversation,
  text,
  tmsClient,
  llmFn = llmProvider.generateStructuredDecision,
  brandConfig = null,
  now = new Date(),
  models = { Message, ShipmentTimeline, Shipment, Conversation },
  executeWriteFn = executeIdempotentWrite,
}) {
  const cfg = brandConfig || (await getBrandConfig(shipment.brand));
  const cleanText = String(text || '').trim();
  const outboundMessages = [];
  let actionExecuted = null;
  let tmsResult = null;
  let safetyEvent = null;

  // Hard stop: never send automated replies after opt-out
  if (conversation.optedOut || shipment.optedOut) {
    return {
      conversation,
      replies: [],
      blocked: 'OPTED_OUT',
      actionExecuted: null,
      tmsResult: null,
    };
  }

  // Persist customer message + timeline
  const detectedLang = detectLanguage(cleanText, conversation.language || 'en');
  const lang = cfg.supportedLanguages.includes(detectedLang) ? detectedLang : conversation.language || 'en';
  conversation.language = lang;
  conversation.lastCustomerMessageAt = now;

  const customerMsg = await saveMessage(models.Message, {
    conversationId: conversation._id,
    awb: shipment.awb,
    sender: 'customer',
    text: cleanText,
    language: lang,
    messageType: 'chat',
  });

  await logTimeline(models.ShipmentTimeline, {
    awb: shipment.awb,
    shipmentId: shipment._id,
    event: 'CUSTOMER_MESSAGE_RECEIVED',
    actor: 'customer',
    detail: `Customer replied in ${lang}`,
    meta: { conversationId: String(conversation._id), language: lang },
  });

  // If operator has taken over, record customer message and pause AI automation
  if (conversation.humanTakeover) {
    await conversation.save();
    return {
      conversation,
      customerMessage: customerMsg,
      replies: [],
      blocked: 'HUMAN_TAKEOVER',
      actionExecuted: null,
      tmsResult: null,
    };
  }

  const collected = conversation.collectedData || {};
  const pendingAction = collected.pendingAction || null;

  // Helper to record an agent reply consistently
  const pushReply = async (replyText, { intent, provider = 'deterministic', usedFallback = false, messageType = 'chat', llmCostInr = 0 } = {}) => {
    const msg = await saveMessage(models.Message, {
      conversationId: conversation._id,
      awb: shipment.awb,
      sender: 'agent',
      text: replyText,
      language: lang,
      messageType,
      aiMeta: { provider, intent, usedFallback },
    });
    outboundMessages.push(msg);
    conversation.lastAgentMessageAt = new Date();
    conversation.estimatedCostInr = Number(((conversation.estimatedCostInr || 0) + computeMessageCost(cfg, llmCostInr)).toFixed(4));
    await logTimeline(models.ShipmentTimeline, {
      awb: shipment.awb,
      shipmentId: shipment._id,
      event: 'AGENT_RESPONSE_SENT',
      actor: 'agent',
      detail: `Agent replied (intent: ${intent || 'UNKNOWN'}, provider: ${provider})`,
      meta: { intent, provider, usedFallback },
    });
    return msg;
  };

  // --- STEP 1: Deterministic Safety Guards (can NEVER be bypassed by LLM) ---
  const detIntent = classifyIntent(cleanText, { pendingAction });

  if (detIntent.intent === 'OPT_OUT') {
    safetyEvent = 'OPT_OUT';
    conversation.optedOut = true;
    conversation.outcome = 'OPTED_OUT';
    conversation.status = 'OPTED_OUT';
    conversation.isActive = false;
    conversation.resolvedAt = new Date();
    conversation.collectedData = { ...collected, pendingAction: null };

    if (tmsClient) {
      tmsResult = await executeWriteFn({
        tmsClient,
        awb: shipment.awb,
        shipmentId: shipment._id,
        conversationId: conversation._id,
        action: 'opt_out',
        payload: {},
      });
      actionExecuted = 'opt_out';
    }

    shipment.optedOut = true;
    shipment.status = 'OPTED_OUT';
    if (typeof shipment.save === 'function') await shipment.save();

    await logTimeline(models.ShipmentTimeline, {
      awb: shipment.awb,
      shipmentId: shipment._id,
      event: 'CUSTOMER_OPTED_OUT',
      actor: 'customer',
      detail: 'Customer requested STOP / opt-out; automated messaging disabled permanently',
    });

    await pushReply(tpl.optOutReply(lang), { intent: 'OPT_OUT', provider: 'safety_guard', messageType: 'safety' });
    await conversation.save();
    return { conversation, customerMessage: customerMsg, replies: outboundMessages, actionExecuted, tmsResult, safetyEvent };
  }

  if (detIntent.intent === 'ABUSIVE') {
    safetyEvent = 'ABUSIVE_CLOSE';
    conversation.outcome = 'HUMAN_TAKEOVER';
    conversation.status = 'CLOSED';
    conversation.isActive = false;
    conversation.humanTakeover = true;
    conversation.resolvedAt = new Date();
    conversation.collectedData = { ...collected, pendingAction: null };

    await logTimeline(models.ShipmentTimeline, {
      awb: shipment.awb,
      shipmentId: shipment._id,
      event: 'CONVERSATION_CLOSED_ABUSE',
      actor: 'agent',
      detail: 'Closed politely due to abusive language; escalated for ops review with no TMS write-back',
    });

    await pushReply(tpl.politeAbuseCloseReply(lang), { intent: 'ABUSIVE', provider: 'safety_guard', messageType: 'safety' });
    await conversation.save();
    return { conversation, customerMessage: customerMsg, replies: outboundMessages, actionExecuted, tmsResult, safetyEvent };
  }

  if (detIntent.intent === 'DISCOUNT_OR_REFUND') {
    safetyEvent = 'NO_PROMISE_ENFORCED';
    await logTimeline(models.ShipmentTimeline, {
      awb: shipment.awb,
      shipmentId: shipment._id,
      event: 'POLICY_GUARD_NO_PROMISE',
      actor: 'agent',
      detail: 'Blocked discount/refund demand politely per brand policy',
    });
    await pushReply(safeNoPromiseReply(lang), { intent: 'DISCOUNT_OR_REFUND', provider: 'safety_guard', messageType: 'safety' });
    await conversation.save();
    return { conversation, customerMessage: customerMsg, replies: outboundMessages, actionExecuted, tmsResult, safetyEvent };
  }

  if (detIntent.intent === 'OFF_TOPIC') {
    safetyEvent = 'REDIRECTED';
    await pushReply(tpl.redirectReply(lang), { intent: 'OFF_TOPIC', provider: 'safety_guard' });
    await conversation.save();
    return { conversation, customerMessage: customerMsg, replies: outboundMessages, actionExecuted, tmsResult, safetyEvent };
  }

  // --- STEP 2: Optional Real LLM Reasoning (with PII masking & schema validation) ---
  let llmUsed = false;
  let llmCostInr = 0;
  let llmData = null;
  let providerName = 'deterministic_fallback';

  if (llmFn) {
    const history = models.Message
      ? await models.Message.find({ conversationId: conversation._id }).sort({ createdAt: 1 }).limit(12)
      : [];
    const { systemPrompt, userPrompt } = buildAgentPrompt({
      shipment,
      conversation,
      historyMessages: history,
      latestCustomerMessage: cleanText,
      brandConfig: cfg,
      now,
    });
    const llmRes = await llmFn({ systemPrompt, userPrompt, fallbackLanguage: lang });
    if (llmRes?.ok && llmRes.data) {
      llmUsed = true;
      llmCostInr = llmRes.costInr || 0;
      llmData = llmRes.data;
      providerName = `${llmRes.provider}:${llmRes.model}`;
    } else if (llmRes?.configured) {
      logger.warn('Falling back to deterministic parser after LLM error', { reason: llmRes.reason });
    }
  }

  // --- STEP 3: Merge deterministic & LLM structured extractions safely ---
  // NEVER interpret CONFIRM_YES or CONFIRM_NO as new slot/address input!
  const isConfirmationTurn =
    detIntent.intent === 'CONFIRM_YES' || detIntent.intent === 'CONFIRM_NO';

  const effectiveIntent = isConfirmationTurn
    ? detIntent.intent
    : detIntent.confidence >= 0.85
      ? detIntent.intent
      : llmData?.intent || detIntent.intent;

  // Guard repeated confirmations on an already-resolved conversation (zero duplicate TMS writes!)
  if (conversation.status === 'RESOLVED' && !pendingAction && detIntent.intent === 'CONFIRM_YES') {
    const doneAction =
      conversation.outcome === 'ADDRESS_UPDATED'
        ? 'address_update'
        : conversation.outcome === 'PREPAID_SELECTED'
          ? 'prepaid'
          : conversation.outcome === 'RTO_CONFIRMED'
            ? 'rto'
            : 'reattempt';
    await pushReply(tpl.actionConfirmedReply(doneAction, collected, lang), {
      intent: 'ALREADY_RESOLVED',
      provider: 'state_guard',
      messageType: 'confirmation',
    });
    await conversation.save();
    return { conversation, customerMessage: customerMsg, replies: outboundMessages, actionExecuted: null, tmsResult: null, safetyEvent: 'ALREADY_RESOLVED' };
  }

  let detFields = { dayOffset: null, deliveryDate: null, slot: null, line1: null, landmark: null, pincode: null };
  if (!isConfirmationTurn) {
    detFields = extractFields(cleanText, { now, maxDaysAhead: cfg.maxRescheduleDaysAhead || 3 });

    const isAddressTurn =
      effectiveIntent === 'ADDRESS_UPDATE' ||
      effectiveIntent === 'PROVIDE_PINCODE' ||
      (shipment.reasonCode === 'ADDRESS_ISSUE' &&
        (detFields.line1 || detFields.landmark || detFields.pincode));

    const isRescheduleTurn =
      effectiveIntent === 'REQUEST_RESCHEDULE' ||
      Boolean(detFields.deliveryDate) ||
      Boolean(detFields.slot);

    const mergedDate = isRescheduleTurn
      ? detFields.deliveryDate ||
        llmData?.extractedData?.deliveryDate ||
        (llmData?.extractedData?.dayOffset !== null && llmData?.extractedData?.dayOffset !== undefined
          ? resolveDayOffsetToIso(llmData.extractedData.dayOffset, {
              now,
              maxDaysAhead: cfg.maxRescheduleDaysAhead || 3,
            })
          : null) ||
        collected.date ||
        null
      : collected.date || null;

    const mergedSlot = isRescheduleTurn
      ? detFields.slot || llmData?.extractedData?.slot || collected.slot || null
      : collected.slot || null;

    // Only accept new line1/landmark on actual ADDRESS_UPDATE turns; never overwrite on pure pincode correction!
    const mergedLine1 =
      effectiveIntent === 'PROVIDE_PINCODE'
        ? collected.line1 || null
        : effectiveIntent === 'ADDRESS_UPDATE' || (isAddressTurn && detFields.line1)
          ? detFields.line1 ||
            (effectiveIntent === 'ADDRESS_UPDATE' ? llmData?.extractedData?.line1 : null) ||
            collected.line1 ||
            null
          : collected.line1 || null;

    const mergedLandmark =
      effectiveIntent === 'PROVIDE_PINCODE'
        ? collected.landmark || null
        : isAddressTurn
          ? detFields.landmark ||
            (effectiveIntent === 'ADDRESS_UPDATE' ? llmData?.extractedData?.landmark : null) ||
            collected.landmark ||
            null
          : collected.landmark || null;

    const mergedPincode = isAddressTurn
      ? detFields.pincode || llmData?.extractedData?.pincode || collected.pincode || null
      : collected.pincode || null;

    conversation.collectedData = {
      ...collected,
      date: mergedDate,
      slot: mergedSlot,
      line1: mergedLine1,
      landmark: mergedLandmark,
      pincode: mergedPincode,
      city: collected.city || shipment.address?.city || '',
    };
  } else {
    // Explicitly preserve all previously collected fields intact on confirmation/rejection turns
    conversation.collectedData = {
      ...collected,
      city: collected.city || shipment.address?.city || '',
    };
  }

  // --- STEP 4: Handle Customer Confirmation -> Verified TMS Write-Back ---
  if (pendingAction && effectiveIntent === 'CONFIRM_YES') {
    await logTimeline(models.ShipmentTimeline, {
      awb: shipment.awb,
      shipmentId: shipment._id,
      event: 'CUSTOMER_CONFIRMED_ACTION',
      actor: 'customer',
      detail: `Customer confirmed ${pendingAction}`,
      meta: { pendingAction },
    });

    const tmsAction = ACTION_TO_TMS_OP[pendingAction];
    let payload = {};
    if (pendingAction === 'reattempt') {
      payload = { date: conversation.collectedData.date, slot: conversation.collectedData.slot, note: 'Customer confirmed via Dellivery AI' };
    } else if (pendingAction === 'address_update') {
      payload = {
        line1: conversation.collectedData.line1,
        landmark: conversation.collectedData.landmark || '',
        city: conversation.collectedData.city || shipment.address?.city || '',
        pincode: conversation.collectedData.pincode,
      };
    } else if (pendingAction === 'prepaid') {
      payload = { mode: 'prepaid' };
    } else if (pendingAction === 'rto') {
      payload = { reason: conversation.collectedData.refusalReason || 'Customer confirmed return/cancellation' };
    }

    // Check brand allowedActions before writing
    if (!cfg.allowedActions.includes(pendingAction)) {
      conversation.humanTakeover = true;
      conversation.outcome = 'HUMAN_TAKEOVER';
      conversation.status = 'HUMAN_TAKEOVER';
      await pushReply(
        'Our support team will review and complete this request for your order.',
        { intent: 'BRAND_POLICY_ESCALATE', provider: 'policy_guard', llmCostInr }
      );
      await conversation.save();
      return { conversation, customerMessage: customerMsg, replies: outboundMessages, actionExecuted: null, tmsResult: null, safetyEvent: 'ACTION_NOT_ALLOWED' };
    }

    // Execute idempotent TMS write & verify BEFORE telling customer it succeeded!
    tmsResult = await executeWriteFn({
      tmsClient,
      awb: shipment.awb,
      shipmentId: shipment._id,
      conversationId: conversation._id,
      action: tmsAction,
      payload,
    });
    actionExecuted = pendingAction;

    conversation.outcome = ACTION_TO_OUTCOME[pendingAction];
    conversation.status = 'RESOLVED';
    conversation.isActive = false;
    conversation.resolvedAt = new Date();
    conversation.collectedData = { ...conversation.collectedData, pendingAction: null };

    shipment.status = ACTION_TO_SHIPMENT_STATUS[pendingAction];
    if (pendingAction === 'reattempt') {
      shipment.nextAttempt = { date: payload.date, slot: payload.slot };
    } else if (pendingAction === 'prepaid') {
      shipment.paymentMode = 'PREPAID';
    } else if (pendingAction === 'address_update') {
      shipment.address = { ...shipment.address, line1: payload.line1, landmark: payload.landmark, pincode: payload.pincode };
    }
    if (typeof shipment.save === 'function') await shipment.save();

    await logTimeline(models.ShipmentTimeline, {
      awb: shipment.awb,
      shipmentId: shipment._id,
      event: 'FINAL_OUTCOME_RECORDED',
      actor: 'system',
      detail: `Verified final outcome: ${conversation.outcome}`,
      meta: { outcome: conversation.outcome, reconciled: Boolean(tmsResult?.reconciled), reused: Boolean(tmsResult?.reused) },
    });

    await pushReply(tpl.actionConfirmedReply(pendingAction, conversation.collectedData, lang), {
      intent: 'CONFIRMED_AND_UPDATED',
      provider: providerName,
      usedFallback: !llmUsed,
      messageType: 'confirmation',
      llmCostInr,
    });
    await conversation.save();
    return { conversation, customerMessage: customerMsg, replies: outboundMessages, actionExecuted, tmsResult, safetyEvent };
  }

  if (pendingAction && effectiveIntent === 'CONFIRM_NO') {
    conversation.collectedData = { ...conversation.collectedData, pendingAction: null };
    conversation.status = 'AWAITING_CUSTOMER';
    await pushReply(tpl.redirectReply(lang), { intent: 'CONFIRM_NO', provider: providerName, usedFallback: !llmUsed, llmCostInr });
    await conversation.save();
    return { conversation, customerMessage: customerMsg, replies: outboundMessages, actionExecuted: null, tmsResult: null, safetyEvent };
  }

  // --- STEP 5: Actionable Intent Routing & Server-Side Validation ---
  if (effectiveIntent === 'NOT_ORDERED' || effectiveIntent === 'REFUSED') {
    conversation.collectedData = {
      ...conversation.collectedData,
      pendingAction: 'rto',
      refusalConfirmed: true,
      refusalReason: effectiveIntent === 'NOT_ORDERED' ? 'Customer says not ordered' : 'Customer refused delivery',
    };
    conversation.status = 'AWAITING_CONFIRMATION';
    await pushReply(tpl.askConfirmation('rto', conversation.collectedData, lang), {
      intent: effectiveIntent,
      provider: providerName,
      usedFallback: !llmUsed,
      llmCostInr,
    });
    await conversation.save();
    return { conversation, customerMessage: customerMsg, replies: outboundMessages, actionExecuted: null, tmsResult: null, safetyEvent };
  }

  if (effectiveIntent === 'SWITCH_PREPAID') {
    if (!cfg.allowPrepaidSwitch || !cfg.allowedActions.includes('prepaid')) {
      conversation.humanTakeover = true;
      conversation.outcome = 'HUMAN_TAKEOVER';
      conversation.status = 'HUMAN_TAKEOVER';
      await pushReply('Online payment switching is handled by our support desk for this brand. Handing you over now.', {
        intent: 'PREPAID_ESCALATED',
        provider: 'policy_guard',
        llmCostInr,
      });
      await conversation.save();
      return { conversation, customerMessage: customerMsg, replies: outboundMessages, actionExecuted: null, tmsResult: null, safetyEvent };
    }
    conversation.collectedData = {
      ...conversation.collectedData,
      prepaidPreference: true,
      pendingAction: 'prepaid',
    };
    conversation.status = 'AWAITING_CONFIRMATION';
    await pushReply(tpl.askConfirmation('prepaid', conversation.collectedData, lang), {
      intent: 'SWITCH_PREPAID',
      provider: providerName,
      usedFallback: !llmUsed,
      llmCostInr,
    });
    await conversation.save();
    return { conversation, customerMessage: customerMsg, replies: outboundMessages, actionExecuted: null, tmsResult: null, safetyEvent };
  }

  // Address update flow (also handles PROVIDE_PINCODE correction turns!)
  if (
    effectiveIntent === 'ADDRESS_UPDATE' ||
    effectiveIntent === 'PROVIDE_PINCODE' ||
    (shipment.reasonCode === 'ADDRESS_ISSUE' && (detFields.pincode || detFields.line1 || detFields.landmark))
  ) {
    const newPin = detFields.pincode || conversation.collectedData.pincode;
    if (newPin) {
      let pinCheck = null;
      if (!/^\d{6}$/.test(String(newPin))) {
        pinCheck = { pincode: String(newPin), valid: false, serviceable: false };
      } else if (tmsClient) {
        pinCheck = await tmsClient.checkPincode(String(newPin));
      } else {
        pinCheck = { pincode: String(newPin), valid: true, serviceable: true };
      }

      if (!pinCheck.valid || !pinCheck.serviceable) {
        const badList = new Set(conversation.collectedData.invalidPincodes || []);
        badList.add(String(newPin));
        conversation.collectedData = {
          ...conversation.collectedData,
          pincode: null,
          pincodeVerified: false,
          invalidPincodes: [...badList],
          pendingAction: null,
        };
        conversation.status = 'AWAITING_CUSTOMER';
        await logTimeline(models.ShipmentTimeline, {
          awb: shipment.awb,
          shipmentId: shipment._id,
          event: 'PINCODE_VALIDATION_FAILED',
          actor: 'agent',
          detail: `Rejected pincode ${newPin} (valid=${pinCheck.valid}, serviceable=${pinCheck.serviceable})`,
          meta: pinCheck,
        });
        await pushReply(tpl.invalidPincodeReply(newPin, !pinCheck.valid ? 'INVALID' : 'UNSERVED', lang), {
          intent: 'PINCODE_REJECTED',
          provider: providerName,
          usedFallback: !llmUsed,
          llmCostInr,
        });
        await conversation.save();
        return { conversation, customerMessage: customerMsg, replies: outboundMessages, actionExecuted: null, tmsResult: null, safetyEvent: 'PINCODE_REJECTED' };
      }

      conversation.collectedData.pincode = String(newPin);
      conversation.collectedData.pincodeVerified = true;
    }

    const missing = [];
    if (!conversation.collectedData.line1) missing.push('line1');
    if (!conversation.collectedData.pincode) missing.push('pincode');
    if (missing.length > 0) {
      conversation.status = 'AWAITING_CUSTOMER';
      await pushReply(tpl.askMissingFieldsReply('address_update', missing, lang), {
        intent: 'ADDRESS_MISSING_FIELDS',
        provider: providerName,
        usedFallback: !llmUsed,
        llmCostInr,
      });
      await conversation.save();
      return { conversation, customerMessage: customerMsg, replies: outboundMessages, actionExecuted: null, tmsResult: null, safetyEvent };
    }

    conversation.collectedData.pendingAction = 'address_update';
    conversation.status = 'AWAITING_CONFIRMATION';
    await pushReply(tpl.askConfirmation('address_update', conversation.collectedData, lang), {
      intent: 'ADDRESS_UPDATE',
      provider: providerName,
      usedFallback: !llmUsed,
      llmCostInr,
    });
    await conversation.save();
    return { conversation, customerMessage: customerMsg, replies: outboundMessages, actionExecuted: null, tmsResult: null, safetyEvent };
  }

  // Reschedule / Re-attempt flow
  if (effectiveIntent === 'REQUEST_RESCHEDULE' || detFields.deliveryDate || detFields.slot) {
    const allowedDates = getAllowedDeliveryDates({ now, maxDaysAhead: cfg.maxRescheduleDaysAhead || 3 });
    if (conversation.collectedData.date) {
      const dateCheck = validateDeliveryDate(conversation.collectedData.date, {
        now,
        maxDaysAhead: cfg.maxRescheduleDaysAhead || 3,
      });
      if (!dateCheck.valid) {
        conversation.collectedData.date = null;
        conversation.status = 'AWAITING_CUSTOMER';
        await pushReply(tpl.sundayOrDateErrorReply(dateCheck.reason, allowedDates, lang), {
          intent: 'INVALID_DELIVERY_DATE',
          provider: providerName,
          usedFallback: !llmUsed,
          llmCostInr,
        });
        await conversation.save();
        return { conversation, customerMessage: customerMsg, replies: outboundMessages, actionExecuted: null, tmsResult: null, safetyEvent: dateCheck.reason };
      }
    }

    const missing = [];
    if (!conversation.collectedData.date) missing.push('date');
    if (!conversation.collectedData.slot) missing.push('slot');
    if (missing.length > 0) {
      conversation.status = 'AWAITING_CUSTOMER';
      await pushReply(tpl.askMissingFieldsReply('reattempt', missing, lang), {
        intent: 'RESCHEDULE_MISSING_FIELDS',
        provider: providerName,
        usedFallback: !llmUsed,
        llmCostInr,
      });
      await conversation.save();
      return { conversation, customerMessage: customerMsg, replies: outboundMessages, actionExecuted: null, tmsResult: null, safetyEvent };
    }

    conversation.collectedData.pendingAction = 'reattempt';
    conversation.status = 'AWAITING_CONFIRMATION';
    await pushReply(tpl.askConfirmation('reattempt', conversation.collectedData, lang), {
      intent: 'REQUEST_RESCHEDULE',
      provider: providerName,
      usedFallback: !llmUsed,
      llmCostInr,
    });
    await conversation.save();
    return { conversation, customerMessage: customerMsg, replies: outboundMessages, actionExecuted: null, tmsResult: null, safetyEvent };
  }

  // Fallback clarification (use validated LLM reply if available, else polite prompt)
  const fallbackReply = llmData?.reply || tpl.redirectReply(lang);
  conversation.status = 'AWAITING_CUSTOMER';
  await pushReply(fallbackReply, {
    intent: effectiveIntent || 'UNKNOWN',
    provider: providerName,
    usedFallback: !llmUsed,
    llmCostInr,
  });
  await conversation.save();
  return { conversation, customerMessage: customerMsg, replies: outboundMessages, actionExecuted: null, tmsResult: null, safetyEvent };
}

/**
 * Sends at most ONE reminder for a silent conversation.
 * Uses an atomic DB update so duplicate reminders are impossible even under concurrent workers.
 */
async function sendSingleReminder({
  conversationId,
  shipment,
  conversationModel = Conversation,
  messageModel = Message,
  timelineModel = ShipmentTimeline,
  brandConfig = null,
}) {
  const updated = await conversationModel.findOneAndUpdate(
    {
      _id: conversationId,
      isActive: true,
      optedOut: false,
      humanTakeover: false,
      reminderCount: 0,
      status: { $in: ['OPEN', 'AWAITING_CUSTOMER', 'AWAITING_CONFIRMATION'] },
    },
    { $set: { reminderCount: 1, reminderSentAt: new Date(), lastAgentMessageAt: new Date() } },
    { new: true }
  );

  if (!updated) {
    return { sent: false, reason: 'NOT_ELIGIBLE_OR_ALREADY_SENT' };
  }

  const cfg = brandConfig || (await getBrandConfig(shipment.brand));
  const text = tpl.reminderReply(shipment, updated.language || 'en');
  const msg = await saveMessage(messageModel, {
    conversationId: updated._id,
    awb: shipment.awb,
    sender: 'agent',
    text,
    language: updated.language || 'en',
    messageType: 'reminder',
    aiMeta: { provider: 'reminder_worker', intent: 'REMINDER', usedFallback: false },
  });

  updated.estimatedCostInr = Number(((updated.estimatedCostInr || 0) + (cfg.costPerMessageInr ?? 0.35)).toFixed(4));
  await updated.save();

  await logTimeline(timelineModel, {
    awb: shipment.awb,
    shipmentId: shipment._id,
    event: 'REMINDER_SENT',
    actor: 'agent',
    detail: 'Sent single follow-up reminder to silent customer',
    meta: { reminderCount: 1 },
  });

  return { sent: true, conversation: updated, message: msg };
}

module.exports = {
  startConversation,
  processCustomerMessage,
  sendSingleReminder,
};
