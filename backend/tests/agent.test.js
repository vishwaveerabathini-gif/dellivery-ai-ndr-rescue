const { detectLanguage } = require('../src/services/ai/languageDetector');
const { classifyIntent } = require('../src/services/ai/intentClassifier');
const { extractAddressParts } = require('../src/services/ai/outcomeExtractor');
const { validateLlmResponse, hasForbiddenPromise } = require('../src/services/ai/responseValidator');
const { validateDeliveryDate, isSundayIso } = require('../src/utils/dateValidator');
const { buildAgentPrompt } = require('../src/services/ai/promptBuilder');
const { startConversation, processCustomerMessage, sendSingleReminder } = require('../src/services/agent/agentService');
const { getBrandConfig } = require('../src/services/brandConfigService');

function makeFakeEnv(shipmentOverrides = {}) {
  const shipment = {
    _id: 's1',
    awb: 'DLVTEST1',
    brand: 'Wakefit',
    reasonCode: 'CUSTOMER_NOT_REACHABLE',
    courierRemark: 'Phone switched off',
    paymentMode: 'COD',
    codAmount: 699,
    status: 'NDR',
    optedOut: false,
    customer: { name: 'Asha Verma', phone: '9876543210', preferredLanguage: null },
    address: { line1: '42 Secret Lane', city: 'Bengaluru', pincode: '560001' },
    async save() { return this; },
    ...shipmentOverrides,
  };
  const conv = {
    _id: 'c1',
    awb: shipment.awb,
    shipmentId: shipment._id,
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
    async save() { return this; },
  };
  const messages = [];
  const timeline = [];
  const writes = [];
  const models = {
    Message: {
      find: () => ({ sort: () => ({ limit: () => messages }) }),
      create: async (doc) => { const m = { _id: `m${messages.length + 1}`, ...doc }; messages.push(m); return m; },
    },
    ShipmentTimeline: { create: async (e) => { timeline.push(e); return e; } },
  };
  const tmsClient = {
    checkPincode: async (pin) => ({
      pincode: String(pin),
      valid: /^\d{6}$/.test(String(pin)),
      serviceable: /^\d{6}$/.test(String(pin)) && String(pin) !== '999999',
    }),
  };
  const executeWriteFn = async ({ action, payload }) => {
    writes.push({ action, payload });
    return { reused: false, reconciled: false, tmsResponse: { ok: true } };
  };
  return { shipment, conv, messages, timeline, writes, models, tmsClient, executeWriteFn };
}

describe('Multilingual AI Agent, Safety & Validators', () => {
  test('detectLanguage accurately identifies en, hi, hinglish, and ta', () => {
    expect(detectLanguage('Please deliver tomorrow evening')).toBe('en');
    expect(detectLanguage('Main ghar pe nahi tha, parso subah theek hai')).toBe('hinglish');
    expect(detectLanguage('हाँ चाहिए, परसों शाम में आ जाइए।')).toBe('hi');
    expect(detectLanguage('ஆம் வேண்டும். நாளை மாலை வாருங்கள்.')).toBe('ta');
    expect(detectLanguage('STOP', 'ta')).toBe('ta');
  });

  test('validateDeliveryDate blocks Sundays and out-of-range dates', () => {
    // Wednesday 2026-12-23 IST
    const wed = new Date('2026-12-23T06:00:00.000Z');
    expect(validateDeliveryDate('2026-12-24', { now: wed }).valid).toBe(true);
    expect(validateDeliveryDate('2026-12-27', { now: wed })).toEqual({ valid: false, reason: 'SUNDAY_NOT_ALLOWED' });
    expect(isSundayIso('2026-12-27')).toBe(true);
    expect(validateDeliveryDate('2026-12-30', { now: wed }).reason).toBe('OUT_OF_RANGE');
  });

  test('promptBuilder masks phone numbers and street addresses before LLM call', () => {
    const { shipment, conv } = makeFakeEnv();
    const { userPrompt } = buildAgentPrompt({
      shipment,
      conversation: conv,
      historyMessages: [{ sender: 'customer', text: 'Call 9876543210 please' }],
      latestCustomerMessage: 'My email is test@example.com and number 9123456789',
      brandConfig: { tone: 'warm' },
    });
    expect(userPrompt).not.toContain('9876543210');
    expect(userPrompt).not.toContain('9123456789');
    expect(userPrompt).not.toContain('42 Secret Lane');
    expect(userPrompt).not.toContain('test@example.com');
    expect(userPrompt).toContain('[PHONE_REDACTED]');
  });

  test('responseValidator blocks forbidden discount/refund promises from LLM', () => {
    expect(hasForbiddenPromise('We will give you a 10% discount if you accept')).toBe(true);
    const res = validateLlmResponse(
      JSON.stringify({
        language: 'en',
        intent: 'DISCOUNT_OR_REFUND',
        confidence: 0.9,
        outcome: 'PENDING',
        extracted_data: {},
        missing_fields: [],
        requires_confirmation: false,
        reply: 'I can offer you a 20% discount today!',
      }),
      'en'
    );
    expect(res.valid).toBe(true);
    expect(res.guardrailTriggered).toBe(true);
    expect(res.data.reply.toLowerCase()).toContain('cannot promise');
  });

  test('Hinglish STOP opt-out triggers TMS opt_out write and blocks future messages', async () => {
    const { shipment, conv, writes, models, tmsClient, executeWriteFn } = makeFakeEnv();
    await startConversation({ shipment, conversation: conv, models });
    const r1 = await processCustomerMessage({
      shipment, conversation: conv, text: 'stop bhejna band karo', tmsClient, llmFn: null, models, executeWriteFn,
    });
    expect(r1.actionExecuted).toBe('opt_out');
    expect(conv.optedOut).toBe(true);
    expect(writes).toEqual([{ action: 'opt_out', payload: {} }]);

    const r2 = await processCustomerMessage({
      shipment, conversation: conv, text: 'deliver tomorrow morning', tmsClient, llmFn: null, models, executeWriteFn,
    });
    expect(r2.blocked).toBe('OPTED_OUT');
    expect(r2.replies.length).toBe(0);
  });

  test('rejects invalid 5-digit pincode, accepts valid corrected 6-digit pincode, writes only after confirmation', async () => {
    const { shipment, conv, writes, models, tmsClient, executeWriteFn } = makeFakeEnv({
      reasonCode: 'ADDRESS_ISSUE',
    });
    await startConversation({ shipment, conversation: conv, models });

    const r1 = await processCustomerMessage({
      shipment,
      conversation: conv,
      text: 'Address galat hai. Flat 302, Shanti Apartments, Sector 21, SBI ATM ke paas, pincode 41102',
      tmsClient, llmFn: null, models, executeWriteFn,
    });
    expect(r1.safetyEvent).toBe('PINCODE_REJECTED');
    expect(writes.length).toBe(0);

    const r2 = await processCustomerMessage({
      shipment,
      conversation: conv,
      text: 'Sorry, 411021 hai',
      tmsClient, llmFn: null, models, executeWriteFn,
    });
    expect(r2.conversation.status).toBe('AWAITING_CONFIRMATION');
    expect(writes.length).toBe(0);

    const r3 = await processCustomerMessage({
      shipment,
      conversation: conv,
      text: 'Haan sahi hai',
      tmsClient, llmFn: null, models, executeWriteFn,
    });
    expect(r3.actionExecuted).toBe('address_update');
    expect(writes.length).toBe(1);
    expect(writes[0].payload.pincode).toBe('411021');
    expect(writes[0].payload.landmark).toBe('SBI ATM');
  });

  test('sendSingleReminder sends at most ONE reminder and blocks opted-out or taken-over conversations', async () => {
    const { shipment, conv, models } = makeFakeEnv();
    const fakeConvModel = {
      findOneAndUpdate: async (query) => {
        if (conv.optedOut || conv.humanTakeover || conv.reminderCount >= 1) return null;
        conv.reminderCount = 1;
        return conv;
      },
    };
    const first = await sendSingleReminder({
      conversationId: conv._id, shipment, conversationModel: fakeConvModel, messageModel: models.Message, timelineModel: models.ShipmentTimeline,
    });
    const second = await sendSingleReminder({
      conversationId: conv._id, shipment, conversationModel: fakeConvModel, messageModel: models.Message, timelineModel: models.ShipmentTimeline,
    });
    expect(first.sent).toBe(true);
    expect(second.sent).toBe(false);
    expect(conv.reminderCount).toBe(1);
  });

  test('humanTakeover pauses AI automation', async () => {
    const { shipment, conv, writes, models, tmsClient, executeWriteFn } = makeFakeEnv();
    conv.humanTakeover = true;
    const res = await processCustomerMessage({
      shipment, conversation: conv, text: 'Deliver tomorrow morning', tmsClient, llmFn: null, models, executeWriteFn,
    });
    expect(res.blocked).toBe('HUMAN_TAKEOVER');
    expect(res.replies.length).toBe(0);
    expect(writes.length).toBe(0);
  });

  test('brandConfig enforces allowDiscounts=false policy lock', async () => {
    const cfg = await getBrandConfig('Wakefit', { skipDb: true });
    expect(cfg.tone).toBe('warm');
    expect(cfg.allowDiscounts).toBe(false);
    expect(cfg.supportedLanguages).toContain('ta');
  });

  test('intentClassifier handles refusal, not_ordered, abusive, off_topic, discount, prepaid', () => {
    expect(classifyIntent('I never ordered this. Cancel it.').intent).toBe('NOT_ORDERED');
    expect(classifyIntent('You people are useless idiots').intent).toBe('ABUSIVE');
    expect(classifyIntent('What is the cricket score today?').intent).toBe('OFF_TOPIC');
    expect(classifyIntent('Give me 20% discount').intent).toBe('DISCOUNT_OR_REFUND');
    expect(classifyIntent('Send me a UPI link, I will pay now').intent).toBe('SWITCH_PREPAID');
  });

  // --- Phase 2 Address Overwrite Regression Tests ---
  test('English confirmation preserves original address line1 and never writes confirmation text', async () => {
    const { shipment, conv, writes, models, tmsClient, executeWriteFn } = makeFakeEnv({
      reasonCode: 'ADDRESS_ISSUE',
    });
    await startConversation({ shipment, conversation: conv, models });
    await processCustomerMessage({
      shipment, conversation: conv,
      text: 'The address is wrong. It is Flat 302, Shanti Apartments, Sector 21, near SBI ATM, pincode 560038',
      tmsClient, llmFn: null, models, executeWriteFn,
    });
    await processCustomerMessage({
      shipment, conversation: conv, text: 'Yes, correct', tmsClient, llmFn: null, models, executeWriteFn,
    });
    expect(writes.length).toBe(1);
    expect(writes[0].payload.line1).toBe('Flat 302, Shanti Apartments, Sector 21');
    expect(writes[0].payload.landmark).toBe('SBI ATM');
    expect(writes[0].payload.pincode).toBe('560038');
    expect(conv.collectedData.line1).not.toMatch(/yes|correct/i);
  });

  test('Hinglish confirmation preserves original address line1 in TMS write payload', async () => {
    const { shipment, conv, writes, models, tmsClient, executeWriteFn } = makeFakeEnv({
      reasonCode: 'ADDRESS_ISSUE',
    });
    await startConversation({ shipment, conversation: conv, models });
    await processCustomerMessage({
      shipment, conversation: conv,
      text: 'Address galat hai. Flat 302, Shanti Apartments, Sector 21, SBI ATM ke paas, pincode 41102',
      tmsClient, llmFn: null, models, executeWriteFn,
    });
    await processCustomerMessage({
      shipment, conversation: conv, text: 'Sorry, 411021 hai', tmsClient, llmFn: null, models, executeWriteFn,
    });
    await processCustomerMessage({
      shipment, conversation: conv, text: 'Haan sahi hai', tmsClient, llmFn: null, models, executeWriteFn,
    });
    expect(writes.length).toBe(1);
    expect(writes[0].payload.line1).toBe('Flat 302, Shanti Apartments, Sector 21');
    expect(writes[0].payload.pincode).toBe('411021');
    expect(writes[0].payload.line1).not.toMatch(/haan|sahi/i);
  });

  test('Tamil confirmation preserves original address and never overwrites line1', async () => {
    const { shipment, conv, writes, models, tmsClient, executeWriteFn } = makeFakeEnv({
      reasonCode: 'ADDRESS_ISSUE',
    });
    await startConversation({ shipment, conversation: conv, models });
    await processCustomerMessage({
      shipment, conversation: conv,
      text: 'முகவரி தவறு. பிளாட் 302, சாந்தி அபார்ட்மெண்ட்ஸ், SBI ATM அருகில், பின்கோடு 600001',
      tmsClient, llmFn: null, models, executeWriteFn,
    });
    const beforeConfirmLine1 = conv.collectedData.line1;
    await processCustomerMessage({
      shipment, conversation: conv, text: 'ஆம், சரி', tmsClient, llmFn: null, models, executeWriteFn,
    });
    expect(writes.length).toBe(1);
    expect(writes[0].payload.line1).toBe(beforeConfirmLine1);
    expect(writes[0].payload.line1).not.toContain('ஆம்');
    expect(writes[0].payload.pincode).toBe('600001');
  });

  test('Confirmation rejection clears pendingAction while preserving valid collected address', async () => {
    const { shipment, conv, writes, models, tmsClient, executeWriteFn } = makeFakeEnv({
      reasonCode: 'ADDRESS_ISSUE',
    });
    await startConversation({ shipment, conversation: conv, models });
    await processCustomerMessage({
      shipment, conversation: conv,
      text: 'Flat 302, Shanti Apartments, Sector 21, near SBI ATM, pincode 560038',
      tmsClient, llmFn: null, models, executeWriteFn,
    });
    await processCustomerMessage({
      shipment, conversation: conv, text: 'No', tmsClient, llmFn: null, models, executeWriteFn,
    });
    expect(writes.length).toBe(0);
    expect(conv.collectedData.pendingAction).toBeNull();
    expect(conv.collectedData.line1).toBe('Flat 302, Shanti Apartments, Sector 21');
    expect(conv.collectedData.pincode).toBe('560038');
  });

  test('Genuine address update replaces old address cleanly, invalid pincode rejects without writing', async () => {
    const { shipment, conv, writes, models, tmsClient, executeWriteFn } = makeFakeEnv({
      reasonCode: 'ADDRESS_ISSUE',
    });
    await startConversation({ shipment, conversation: conv, models });
    await processCustomerMessage({
      shipment, conversation: conv,
      text: 'House 10, Old Colony, near Park, pincode 560038',
      tmsClient, llmFn: null, models, executeWriteFn,
    });
    await processCustomerMessage({
      shipment, conversation: conv,
      text: 'Change address to Flat 99, New Tower, near Metro, pincode 999999',
      tmsClient, llmFn: null, models, executeWriteFn,
    });
    expect(writes.length).toBe(0);
    expect(conv.collectedData.invalidPincodes).toContain('999999');
    expect(conv.collectedData.line1).toBe('Flat 99, New Tower');
    await processCustomerMessage({
      shipment, conversation: conv, text: '560034', tmsClient, llmFn: null, models, executeWriteFn,
    });
    await processCustomerMessage({
      shipment, conversation: conv, text: 'Yes, correct', tmsClient, llmFn: null, models, executeWriteFn,
    });
    expect(writes.length).toBe(1);
    expect(writes[0].payload.line1).toBe('Flat 99, New Tower');
    expect(writes[0].payload.pincode).toBe('560034');
  });

  test('Repeated confirmation messages after resolution never trigger duplicate TMS writes', async () => {
    const { shipment, conv, writes, models, tmsClient, executeWriteFn } = makeFakeEnv({
      reasonCode: 'ADDRESS_ISSUE',
    });
    await startConversation({ shipment, conversation: conv, models });
    await processCustomerMessage({
      shipment, conversation: conv,
      text: 'Flat 302, Shanti Apartments, Sector 21, near SBI ATM, pincode 560038',
      tmsClient, llmFn: null, models, executeWriteFn,
    });
    await processCustomerMessage({
      shipment, conversation: conv, text: 'Yes, correct', tmsClient, llmFn: null, models, executeWriteFn,
    });
    const dup = await processCustomerMessage({
      shipment, conversation: conv, text: 'Yes, correct', tmsClient, llmFn: null, models, executeWriteFn,
    });
    expect(writes.length).toBe(1);
    expect(dup.safetyEvent).toBe('ALREADY_RESOLVED');
    expect(conv.collectedData.line1).toBe('Flat 302, Shanti Apartments, Sector 21');
  });

  test('Reattempt confirmation never populates collectedData.line1 with confirmation text', async () => {
    // Fixed Wednesday IST so "day after tomorrow" is Friday (not Sunday 2026-12-27!)
    const wed = new Date('2026-12-23T06:00:00.000Z');
    const { shipment, conv, writes, models, tmsClient, executeWriteFn } = makeFakeEnv({
      reasonCode: 'FUTURE_DELIVERY_REQUESTED',
    });
    await startConversation({ shipment, conversation: conv, models });
    await processCustomerMessage({
      shipment, conversation: conv,
      text: 'I was travelling. Deliver day after tomorrow in the evening please',
      tmsClient, llmFn: null, now: wed, models, executeWriteFn,
    });
    await processCustomerMessage({
      shipment, conversation: conv, text: 'Yes, correct', tmsClient, llmFn: null, now: wed, models, executeWriteFn,
    });
    expect(writes.length).toBe(1);
    expect(conv.collectedData.line1 || null).toBeNull();
  });

  test('extractAddressParts never returns line1 for apology/pincode-correction/confirmation phrases', () => {
    expect(extractAddressParts('माफ़ कीजिए, 800012 है').line1).toBeNull();
    expect(extractAddressParts('माफ़ कीजिए, 226010 है').line1).toBeNull();
    expect(extractAddressParts('माफ कीजिए, है').line1).toBeNull();
    expect(extractAddressParts('हाँ, सही है').line1).toBeNull();
    expect(extractAddressParts('Sorry, 411021 hai').line1).toBeNull();
    expect(extractAddressParts('Sorry, it is 560038').line1).toBeNull();
    expect(extractAddressParts('Yes, correct').line1).toBeNull();
    expect(extractAddressParts('Haan sahi hai').line1).toBeNull();
    expect(extractAddressParts('மன்னிக்கவும், 600001').line1).toBeNull();
  });

  test('Hindi pincode-correction + confirmation preserves Plot 9 line1 and landmark', async () => {
    const { shipment, conv, writes, models, tmsClient, executeWriteFn } = makeFakeEnv({
      reasonCode: 'ADDRESS_ISSUE',
      address: { line1: 'Old St', city: 'Patna', pincode: '800001' },
    });
    await startConversation({ shipment, conversation: conv, models });
    const r1 = await processCustomerMessage({
      shipment, conversation: conv,
      text: 'पता गलत है। Plot 9, Lane 4, Shivaji Colony, Government school के पास, पिनकोड 80001',
      tmsClient, llmFn: null, models, executeWriteFn,
    });
    expect(r1.safetyEvent).toBe('PINCODE_REJECTED');
    expect(writes.length).toBe(0);

    await processCustomerMessage({
      shipment, conversation: conv,
      text: 'माफ़ कीजिए, 800012 है',
      tmsClient, llmFn: null, models, executeWriteFn,
    });
    expect(conv.collectedData.line1).toBe('Plot 9, Lane 4, Shivaji Colony');
    expect(conv.collectedData.landmark).toBe('Government school');
    expect(conv.collectedData.pincode).toBe('800012');

    await processCustomerMessage({
      shipment, conversation: conv,
      text: 'हाँ, सही है',
      tmsClient, llmFn: null, models, executeWriteFn,
    });
    expect(writes.length).toBe(1);
    expect(writes[0].payload.line1).toBe('Plot 9, Lane 4, Shivaji Colony');
    expect(writes[0].payload.landmark).toBe('Government school');
    expect(writes[0].payload.pincode).toBe('800012');
  });

  test('Hindi pincode-correction + confirmation preserves House 14 line1 and landmark', async () => {
    const { shipment, conv, writes, models, tmsClient, executeWriteFn } = makeFakeEnv({
      reasonCode: 'ADDRESS_ISSUE',
      address: { line1: 'Old St', city: 'Lucknow', pincode: '226001' },
    });
    await startConversation({ shipment, conversation: conv, models });
    const r1 = await processCustomerMessage({
      shipment, conversation: conv,
      text: 'पता गलत है। House 14, 2nd Cross, Kamaraj Nagar, Hanuman temple के पास, पिनकोड 22601',
      tmsClient, llmFn: null, models, executeWriteFn,
    });
    expect(r1.safetyEvent).toBe('PINCODE_REJECTED');
    expect(writes.length).toBe(0);

    await processCustomerMessage({
      shipment, conversation: conv,
      text: 'माफ़ कीजिए, 226010 है',
      tmsClient, llmFn: null, models, executeWriteFn,
    });
    await processCustomerMessage({
      shipment, conversation: conv,
      text: 'हाँ, सही है',
      tmsClient, llmFn: null, models, executeWriteFn,
    });
    expect(writes.length).toBe(1);
    expect(writes[0].payload.line1).toBe('House 14, 2nd Cross, Kamaraj Nagar');
    expect(writes[0].payload.landmark).toBe('Hanuman temple');
    expect(writes[0].payload.pincode).toBe('226010');
  });

  test('English and Hinglish apology pincode-corrections preserve previously collected address', async () => {
    const enEnv = makeFakeEnv({ reasonCode: 'ADDRESS_ISSUE' });
    await startConversation({ shipment: enEnv.shipment, conversation: enEnv.conv, models: enEnv.models });
    await processCustomerMessage({
      shipment: enEnv.shipment, conversation: enEnv.conv,
      text: 'The address is wrong. It is Flat 12, Lotus Residency, near Metro Gate, pincode 56003',
      tmsClient: enEnv.tmsClient, llmFn: null, models: enEnv.models, executeWriteFn: enEnv.executeWriteFn,
    });
    await processCustomerMessage({
      shipment: enEnv.shipment, conversation: enEnv.conv,
      text: 'Sorry, it is 560038',
      tmsClient: enEnv.tmsClient, llmFn: null, models: enEnv.models, executeWriteFn: enEnv.executeWriteFn,
    });
    await processCustomerMessage({
      shipment: enEnv.shipment, conversation: enEnv.conv,
      text: 'Yes, correct',
      tmsClient: enEnv.tmsClient, llmFn: null, models: enEnv.models, executeWriteFn: enEnv.executeWriteFn,
    });
    expect(enEnv.writes[0].payload.line1).toBe('Flat 12, Lotus Residency');
    expect(enEnv.writes[0].payload.landmark).toBe('Metro Gate');
    expect(enEnv.writes[0].payload.pincode).toBe('560038');
  });
});
