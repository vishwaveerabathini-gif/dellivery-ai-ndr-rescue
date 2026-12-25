const {
  generateIdempotencyKey,
  doesShipmentReflectAction,
  executeIdempotentWrite,
} = require('../src/services/tms/tmsOperations');
const { maskPhone, maskTextForLLM } = require('../src/utils/piiMasker');
const { redact } = require('../src/utils/logger');

describe('TMS idempotent operations & PII safety', () => {
  test('generateIdempotencyKey is deterministic across key ordering and whitespace', () => {
    const k1 = generateIdempotencyKey('DLV123', 'reattempt', { date: '2026-12-26', slot: 'morning' });
    const k2 = generateIdempotencyKey('dlv123', 'reattempt', { slot: ' Morning ', date: '2026-12-26' });
    const k3 = generateIdempotencyKey('DLV123', 'reattempt', { date: '2026-12-26', slot: 'evening' });
    expect(k1).toBe(k2);
    expect(k1).not.toBe(k3);
  });

  test('doesShipmentReflectAction accurately matches all 5 TMS write actions', () => {
    expect(
      doesShipmentReflectAction({ next_attempt: { date: '2026-12-26', slot: 'morning' } }, 'reattempt', {
        date: '2026-12-26',
        slot: 'morning',
      })
    ).toBe(true);
    expect(
      doesShipmentReflectAction(
        { address: { line1: 'Flat 302, Shanti Apartments', pincode: '560038' } },
        'address_update',
        { line1: 'flat 302, shanti apartments', pincode: '560038' }
      )
    ).toBe(true);
    expect(doesShipmentReflectAction({ payment_mode: 'PREPAID' }, 'payment_mode', { mode: 'prepaid' })).toBe(true);
    expect(doesShipmentReflectAction({ status: 'RTO_INITIATED' }, 'rto', {})).toBe(true);
    expect(doesShipmentReflectAction({ opted_out: true }, 'opt_out', {})).toBe(true);
    expect(doesShipmentReflectAction({ opted_out: false }, 'opt_out', {})).toBe(false);
  });

  test('executeIdempotentWrite skips duplicate write when operation already SUCCEEDED', async () => {
    const store = new Map();
    const fakeOpModel = {
      findOne: async ({ idempotencyKey }) => store.get(idempotencyKey) || null,
      create: async (doc) => {
        const record = { ...doc, save: async () => store.set(record.idempotencyKey, record) };
        store.set(record.idempotencyKey, record);
        return record;
      },
    };
    const timelineEvents = [];
    const fakeTimelineModel = { create: async (e) => timelineEvents.push(e) };

    let postCount = 0;
    const fakeTmsClient = {
      scheduleReattempt: async () => {
        postCount += 1;
        return { status: 200, data: { ok: true }, attempts: 1, reconciled: false };
      },
      getShipment: async () => ({}),
    };

    const payload = { date: '2026-12-26', slot: 'afternoon', note: '' };
    const first = await executeIdempotentWrite({
      tmsClient: fakeTmsClient,
      awb: 'DLV999',
      action: 'reattempt',
      payload,
      operationModel: fakeOpModel,
      timelineModel: fakeTimelineModel,
    });
    const second = await executeIdempotentWrite({
      tmsClient: fakeTmsClient,
      awb: 'DLV999',
      action: 'reattempt',
      payload,
      operationModel: fakeOpModel,
      timelineModel: fakeTimelineModel,
    });

    expect(postCount).toBe(1);
    expect(first.reused).toBe(false);
    expect(second.reused).toBe(true);
    expect(timelineEvents.length).toBe(1);
  });

  test('PII masking hides phones and secrets', () => {
    expect(maskPhone('9876543210')).toBe('******3210');
    expect(maskTextForLLM('Call me at +91 9876543210 or mail test@example.com')).toBe(
      'Call me at [PHONE_REDACTED] or mail [EMAIL_REDACTED]'
    );
    expect(redact({ api_key: 'secret123', phone: '9876543210', status: 'ok' })).toEqual({
      api_key: '[REDACTED]',
      phone: '[REDACTED]',
      status: 'ok',
    });
  });
});
