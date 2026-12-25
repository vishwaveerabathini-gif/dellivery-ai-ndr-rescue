const { detectLanguage } = require('../src/services/ai/languageDetector');
const { classifyIntent } = require('../src/services/ai/intentClassifier');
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
});
