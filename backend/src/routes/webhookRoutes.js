const express = require('express');
const { ingestSingleNdr } = require('../services/ingestion/ndrIngestionService');
const { startConversation } = require('../services/agent/agentService');
const logger = require('../utils/logger');

const router = express.Router();

/**
 * Receives TMS webhook events (e.g. ndr.created).
 * Idempotent: duplicate webhook deliveries never duplicate Shipment or active Conversation.
 */
router.post('/tms', async (req, res, next) => {
  try {
    const body = req.body || {};
    const ndr = body.data || body.ndr || body;

    if (!ndr?.awb || !ndr?.ndr_id) {
      return res.status(400).json({ error: 'Invalid webhook payload: missing awb or ndr_id' });
    }

    const { shipment, conversation, created } = await ingestSingleNdr(ndr, { source: 'webhook' });
    let greetingCreated = false;

    if (conversation && conversation.status === 'OPEN') {
      const started = await startConversation({ shipment, conversation });
      greetingCreated = started.greetingCreated;
    }

    const io = req.app.get('io');
    if (io) {
      io.to('ops').emit('ops:update', { awb: shipment.awb, event: 'NDR_WEBHOOK_RECEIVED', created });
    }

    logger.info('Processed TMS webhook', { awb: shipment.awb, ndrId: shipment.ndrId, created });
    res.status(200).json({ ok: true, awb: shipment.awb, created, greetingCreated });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
