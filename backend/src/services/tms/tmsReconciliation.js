const crypto = require('crypto');

function normalizeStr(val) {
  return String(val || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function canonicalizePayload(payload = {}) {
  const canonical = {};
  for (const key of Object.keys(payload).sort()) {
    canonical[key] = typeof payload[key] === 'string' ? normalizeStr(payload[key]) : payload[key];
  }
  return canonical;
}

/**
 * Computes a stable SHA-256 request hash for audit & deduplication.
 */
function computeRequestHash(awb, action, payload = {}) {
  const input = `${normalizeStr(awb)}:${normalizeStr(action)}:${JSON.stringify(canonicalizePayload(payload))}`;
  return crypto.createHash('sha256').update(input).digest('hex');
}

/**
 * Generates a STABLE deterministic Idempotency-Key for a logical TMS operation.
 * Retrying after a timeout or server restart produces the exact same key.
 */
function generateIdempotencyKey(awb, action, payload = {}) {
  return `dlv_${action}_${computeRequestHash(awb, action, payload).slice(0, 24)}`;
}

/**
 * Compares live TMS shipment state against the intended write payload to verify
 * whether an uncertain/timed-out write actually succeeded server-side.
 */
function doesShipmentReflectAction(shipment, action, payload = {}) {
  if (!shipment) return false;
  switch (action) {
    case 'reattempt':
      return (
        shipment.next_attempt?.date === payload.date &&
        normalizeStr(shipment.next_attempt?.slot) === normalizeStr(payload.slot)
      );
    case 'address_update':
      return (
        String(shipment.address?.pincode || '') === String(payload.pincode || '') &&
        normalizeStr(shipment.address?.line1) === normalizeStr(payload.line1)
      );
    case 'payment_mode':
      return normalizeStr(shipment.payment_mode).includes(normalizeStr(payload.mode || 'prepaid'));
    case 'rto':
      return normalizeStr(shipment.status).includes('rto');
    case 'opt_out':
      return shipment.opted_out === true;
    default:
      return false;
  }
}

async function reconcileShipmentAction({ tmsClient, awb, action, payload }) {
  const shipment = await tmsClient.getShipment(awb);
  const applied = doesShipmentReflectAction(shipment, action, payload);
  return {
    applied,
    checkedAt: new Date().toISOString(),
    observedStatus: shipment?.status || null,
    observedNextAttempt: shipment?.next_attempt || null,
    observedPaymentMode: shipment?.payment_mode || null,
    observedOptedOut: Boolean(shipment?.opted_out),
    shipment,
  };
}

module.exports = {
  normalizeStr,
  computeRequestHash,
  generateIdempotencyKey,
  doesShipmentReflectAction,
  reconcileShipmentAction,
};
