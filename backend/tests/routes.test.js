const request = require('supertest');
const env = require('../src/config/env');
const { createApp } = require('../src/app');
const { Shipment, Conversation, Message, ShipmentTimeline } = require('../src/models');
const ingestion = require('../src/services/ingestion/ndrIngestionService');
const { TMSClient } = require('../src/services/tms/tmsClient');
const llmProvider = require('../src/services/ai/llmProvider');
const { getAllowedDeliveryDates } = require('../src/utils/dateValidator');

describe('Route contracts, Operator Auth & Eval endpoints', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('operator takeover endpoint rejects missing OPERATOR_API_KEY (503 or 401)', async () => {
    const app = createApp();
    const res = await request(app).post('/api/conversations/abc123/takeover').send({});
    expect([401, 503]).toContain(res.status);
  });

  test('operator takeover rejects invalid key when OPERATOR_API_KEY is configured', async () => {
    const orig = env.operatorApiKey;
    env.operatorApiKey = 'super_secret_ops_key';
    try {
      const app = createApp();
      const res = await request(app)
        .post('/api/conversations/abc123/takeover')
        .set('x-operator-key', 'wrong_key')
        .send({});
      expect(res.status).toBe(401);
    } finally {
      env.operatorApiKey = orig;
    }
  });

  test('POST /api/webhooks/tms validates required fields', async () => {
    const app = createApp();
    const res = await request(app).post('/api/webhooks/tms').send({ foo: 'bar' });
    expect(res.status).toBe(400);
  });

  test('POST /api/eval/conversations and /:id/messages preserve EXACT mandatory contracts', async () => {
    const origFlag = env.enableEvalEndpoints;
    env.enableEvalEndpoints = true;

    const fakeShipment = {
      _id: 'ship_eval_1',
      awb: 'DLVEVAL1',
      brand: 'boAt',
      reasonCode: 'CUSTOMER_NOT_REACHABLE',
      courierRemark: 'Phone switched off',
      paymentMode: 'COD',
      codAmount: 599,
      status: 'NDR',
      optedOut: false,
      address: { city: 'Mumbai', pincode: '400013' },
      save: async function () { return this; },
    };
    const fakeConv = {
      _id: 'conv_eval_1',
      awb: 'DLVEVAL1',
      shipmentId: 'ship_eval_1',
      isActive: true,
      status: 'OPEN',
      language: 'en',
      outcome: 'PENDING',
      collectedData: {},
      humanTakeover: false,
      optedOut: false,
      reminderCount: 0,
      save: async function () { return this; },
    };
    const savedMessages = [];

    jest.spyOn(TMSClient.prototype, 'getNdrByAwb').mockResolvedValue({
      ndr_id: 'NDREVAL1',
      awb: 'DLVEVAL1',
      brand: 'boAt',
      reason_code: 'CUSTOMER_NOT_REACHABLE',
      address: { city: 'Mumbai', pincode: '400013' },
      customer: { name: 'Test', preferred_language: null },
    });
    jest.spyOn(ingestion, 'ingestSingleNdr').mockResolvedValue({ shipment: fakeShipment, conversation: fakeConv, created: true });
    jest.spyOn(Conversation, 'findById').mockResolvedValue(fakeConv);
    jest.spyOn(Shipment, 'findById').mockResolvedValue(fakeShipment);
    jest.spyOn(Message, 'find').mockReturnValue({ sort: () => ({ limit: () => savedMessages, then: (fn) => Promise.resolve(savedMessages).then(fn) }) });
    jest.spyOn(Message, 'create').mockImplementation(async (doc) => { savedMessages.push(doc); return doc; });
    jest.spyOn(ShipmentTimeline, 'create').mockResolvedValue({});
    jest.spyOn(llmProvider, 'generateStructuredDecision').mockResolvedValue({
      ok: false,
      configured: false,
      reason: 'UNIT_TEST_SKIP_LIVE_LLM',
      provider: 'gemini',
    });

    try {
      const app = createApp();
      const startRes = await request(app)
        .post('/api/eval/conversations')
        .send({ awb: 'DLVEVAL1', tms_api_key: 'test_key_never_logged' });

      expect(startRes.status).toBe(200);
      expect(startRes.body).toHaveProperty('conversation_id', 'conv_eval_1');
      expect(Array.isArray(startRes.body.messages)).toBe(true);
      expect(typeof startRes.body.messages[0].text).toBe('string');

      const validDate = getAllowedDeliveryDates({ maxDaysAhead: 3 })[0].date;
      const msgRes = await request(app)
        .post('/api/eval/conversations/conv_eval_1/messages')
        .send({ text: `Main ghar pe nahi tha, ${validDate} subah aa jao` });

      expect(msgRes.status).toBe(200);
      expect(Array.isArray(msgRes.body.messages)).toBe(true);
      expect(typeof msgRes.body.messages[0].text).toBe('string');
      expect(msgRes.body.messages[0].text.toLowerCase()).toContain('confirm');
    } finally {
      env.enableEvalEndpoints = origFlag;
    }
  });
});
