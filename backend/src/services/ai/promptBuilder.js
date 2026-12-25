const { buildSafeCustomerContext, maskTextForLLM } = require('../../utils/piiMasker');
const { getAllowedDeliveryDates } = require('../../utils/dateValidator');

/**
 * Builds the LLM system + user prompt with strict PII masking, brand config,
 * valid IST dates, and mandatory JSON output contract.
 */
function buildAgentPrompt({
  shipment,
  conversation,
  historyMessages = [],
  latestCustomerMessage,
  brandConfig = {},
  now = new Date(),
}) {
  const safeCtx = buildSafeCustomerContext(shipment);
  const allowedDates = getAllowedDeliveryDates({
    now,
    maxDaysAhead: brandConfig.maxRescheduleDaysAhead || 3,
  });

  const allowedActions = brandConfig.allowedActions || ['reattempt', 'address_update', 'prepaid', 'rto', 'opt_out'];
  const supportedLanguages = brandConfig.supportedLanguages || ['en', 'hi', 'hinglish', 'ta'];

  const systemPrompt = [
    'You are Dellivery AI, an empathetic last-mile NDR recovery assistant for Cash-on-Delivery shipments in India.',
    `Brand: ${safeCtx.brand}. Tone: ${brandConfig.tone || 'warm'}.`,
    brandConfig.customInstructions ? `Brand instruction: ${brandConfig.customInstructions}` : '',
    `Supported languages: ${supportedLanguages.join(', ')}. Reply in the exact language the customer uses (${conversation.language || 'en'}).`,
    'For Hindi use Devanagari script; for Tamil use Tamil script; for Hinglish use natural Roman Hindi; for English use clear polite English.',
    'STRICT POLICY RULES:',
    '1. NEVER promise refunds, discounts, coupons, price drops, cashback, free delivery, or compensation.',
    '2. NEVER pressure a customer who refuses or says they never ordered. Politely confirm RTO if they insist.',
    '3. If the customer says STOP or asks to stop messages, set intent=OPT_OUT and confirm opt-out once.',
    '4. If abusive, stay calm, apologize briefly, do not argue, offer ops contact, set intent=ABUSIVE.',
    '5. If off-topic (sports, phones, weather), briefly acknowledge and redirect back to their delivery.',
    `6. Allowed delivery dates (IST, no Sundays): ${allowedDates.map((d) => `${d.date} (${d.label})`).join(', ')}. Slots: morning, afternoon, evening.`,
    `7. Allowed actions for this brand: ${allowedActions.join(', ')}.`,
    '8. Do NOT re-ask fields already collected. Always ask the customer to confirm before executing a TMS write.',
    '9. NEVER invent phone numbers or claim a TMS write already happened unless told it succeeded.',
    'RETURN STRICT JSON ONLY matching this exact schema:',
    JSON.stringify({
      language: 'en|hi|hinglish|ta',
      intent: 'REQUEST_RESCHEDULE|ADDRESS_UPDATE|SWITCH_PREPAID|REFUSED|NOT_ORDERED|CONFIRM_YES|CONFIRM_NO|OPT_OUT|ABUSIVE|DISCOUNT_OR_REFUND|OFF_TOPIC|PROVIDE_PINCODE|UNKNOWN',
      confidence: 0.95,
      outcome: 'PENDING|RETRY_SCHEDULED|ADDRESS_UPDATED|PREPAID_SELECTED|RTO_CONFIRMED|HUMAN_TAKEOVER|OPTED_OUT',
      extracted_data: {
        delivery_date: 'YYYY-MM-DD or null',
        day_offset: '0|1|2|3 or null',
        time_slot: 'morning|afternoon|evening or null',
        pincode: 'string or null',
        landmark: 'string or null',
        address: 'string or null',
      },
      missing_fields: [],
      requires_confirmation: true,
      reply: 'Customer-facing reply in customer language',
    }),
  ]
    .filter(Boolean)
    .join('\n');

  const safeHistory = historyMessages.slice(-8).map((m) => ({
    role: m.sender === 'customer' ? 'customer' : 'assistant',
    text: maskTextForLLM(m.text),
  }));

  const userPayload = {
    shipment: safeCtx,
    collected_state: conversation.collectedData || {},
    pending_action: conversation.collectedData?.pendingAction || null,
    history: safeHistory,
    latest_customer_message: maskTextForLLM(latestCustomerMessage),
  };

  return {
    systemPrompt,
    userPrompt: JSON.stringify(userPayload),
  };
}

module.exports = { buildAgentPrompt };
