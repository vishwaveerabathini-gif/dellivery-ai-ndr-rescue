const { Shipment, Conversation, ShipmentTimeline } = require('../../models');
const { maskPhone } = require('../../utils/piiMasker');
const { hashKeyId } = require('../tms/tmsClient');
const logger = require('../../utils/logger');

function mapNdrToShipmentFields(ndr, { source = 'poll', tenantTag = 'default' } = {}) {
  return {
    awb: ndr.awb,
    ndrId: ndr.ndr_id,
    brand: ndr.brand || 'Unknown',
    reasonCode: ndr.reason_code || 'OTHER_FAILURES',
    courierRemark: ndr.courier_remark || '',
    attemptNo: ndr.attempt_no || 1,
    attemptedAt: ndr.attempted_at ? new Date(ndr.attempted_at) : new Date(),
    paymentMode: String(ndr.payment_mode || 'COD').toUpperCase() === 'PREPAID' ? 'PREPAID' : 'COD',
    codAmount: Number(ndr.cod_amount) || 0,
    customer: {
      name: ndr.customer?.name || 'Customer',
      phone: ndr.customer?.phone || '',
      phoneMasked: maskPhone(ndr.customer?.phone),
      preferredLanguage: ndr.customer?.preferred_language || null,
    },
    address: {
      line1: ndr.address?.line1 || '',
      landmark: ndr.address?.landmark || '',
      city: ndr.address?.city || '',
      pincode: String(ndr.address?.pincode || ''),
    },
    items: Array.isArray(ndr.items) ? ndr.items : [],
    source,
    tmsTenantTag: tenantTag,
    lastSyncedAt: new Date(),
  };
}

/**
 * Idempotently ingests one NDR event into MongoDB.
 * Ensures no duplicate Shipment, no duplicate Timeline entry, and at most one active Conversation.
 */
async function ingestSingleNdr(ndr, { source = 'poll', tenantTag = 'default', isEval = false } = {}) {
  if (!ndr?.awb || !ndr?.ndr_id) {
    throw new Error('Invalid NDR event: missing awb or ndr_id');
  }

  let existing = await Shipment.findOne({ $or: [{ awb: ndr.awb }, { ndrId: ndr.ndr_id }] });
  let created = false;

  if (!existing) {
    const fields = mapNdrToShipmentFields(ndr, { source, tenantTag });
    existing = await Shipment.create(fields);
    created = true;

    await ShipmentTimeline.create({
      awb: existing.awb,
      shipmentId: existing._id,
      event: 'NDR_DETECTED',
      actor: 'tms',
      detail: `${existing.reasonCode}: ${existing.courierRemark || 'Delivery failed'}`,
      meta: { ndrId: existing.ndrId, attemptNo: existing.attemptNo, source },
      occurredAt: existing.attemptedAt || new Date(),
    });
  } else {
    existing.lastSyncedAt = new Date();
    await existing.save();
  }

  // Ensure a single active conversation exists (safe against concurrent webhook+poll)
  let conversation = await Conversation.findOne({ awb: existing.awb, isActive: true });
  if (!conversation) {
    try {
      const initialLang = ['en', 'hi', 'hinglish', 'ta'].includes(ndr.customer?.preferred_language)
        ? ndr.customer.preferred_language
        : 'en';
      conversation = await Conversation.create({
        awb: existing.awb,
        shipmentId: existing._id,
        isActive: true,
        status: 'OPEN',
        language: initialLang,
        isEval,
        tmsTenantTag: tenantTag,
      });
    } catch (err) {
      if (err.code === 11000) {
        // Race condition safely absorbed by partial unique index
        conversation = await Conversation.findOne({ awb: existing.awb, isActive: true });
      } else {
        throw err;
      }
    }
  }

  return { shipment: existing, conversation, created };
}

/**
 * Fetches paginated open NDR events from TMS and ingests them safely.
 */
async function syncOpenNdrs({ tmsClient, maxPages = 2, perPage = 50, source = 'poll' } = {}) {
  const tenantTag = hashKeyId(tmsClient.apiKey);
  let page = 1;
  let pagesFetched = 0;
  let fetched = 0;
  let created = 0;
  let skipped = 0;

  while (page !== null && pagesFetched < maxPages) {
    const res = await tmsClient.listOpenNdrs({ status: 'open', page, perPage });
    const items = res?.data || [];
    pagesFetched += 1;
    fetched += items.length;

    for (const ndr of items) {
      const result = await ingestSingleNdr(ndr, { source, tenantTag });
      if (result.created) created += 1;
      else skipped += 1;
    }

    page = res?.next_page ?? null;
  }

  logger.info('NDR sync finished', { pagesFetched, fetched, created, skipped });
  return { pagesFetched, fetched, created, skipped, nextPage: page };
}

module.exports = {
  mapNdrToShipmentFields,
  ingestSingleNdr,
  syncOpenNdrs,
};
