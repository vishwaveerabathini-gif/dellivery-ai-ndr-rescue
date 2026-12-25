const express = require('express');
const env = require('../config/env');
const { Shipment, Conversation, Message } = require('../models');
const { TMSClient } = require('../services/tms/tmsClient');
const ingestionService = require('../services/ingestion/ndrIngestionService');
const { startConversation, processCustomerMessage } = require('../services/agent/agentService');

const router = express.Router();

// In-memory store mapping conversation_id -> caller-supplied TMS API key
// NEVER persisted to MongoDB or written to logs!
const evalKeyStore = new Map();

function ensureEvalEnabled(req, res, next) {
  if (!env.enableEvalEndpoints) {
    return res.status(404).json({ error: 'Evaluation endpoints are disabled' });
  }
  next();
}

/**
 * EXACT MANDATORY CONTRACT:
 * POST /api/eval/conversations
 * Request:  { "awb": "SHIPMENT_AWB", "tms_api_key": "TMS_API_KEY" }
 * Response: { "conversation_id": "...", "messages": [{ "text": "..." }] }
 */
router.post('/conversations', ensureEvalEnabled, async (req, res, next) => {
  try {
    const awb = String(req.body?.awb || '').trim();
    const tmsApiKey = String(req.body?.tms_api_key || '').trim();

    if (!awb || !tmsApiKey) {
      return res.status(400).json({ error: 'Both awb and tms_api_key are required' });
    }

    const tmsClient = new TMSClient({ apiKey: tmsApiKey });
    let ndr = await tmsClient.getNdrByAwb(awb);
    if (!ndr) {
      // Fallback: check shipment endpoint directly if NDR already moved state
      const ship = await tmsClient.getShipment(awb);
      if (!ship) {
        return res.status(404).json({ error: `NDR/shipment not found for AWB ${awb}` });
      }
      ndr = {
        ndr_id: `EVAL_${awb}`,
        awb: ship.awb,
        brand: ship.brand || 'Unknown',
        reason_code: ship.timeline?.[0]?.detail || 'CUSTOMER_NOT_REACHABLE',
        courier_remark: '',
        attempt_no: 1,
        attempted_at: new Date().toISOString(),
        payment_mode: ship.payment_mode || 'COD',
        cod_amount: ship.cod_amount || 0,
        customer: { name: 'Customer', phone: '', preferred_language: null },
        address: ship.address || {},
        items: [],
      };
    }

    const { shipment, conversation } = await ingestionService.ingestSingleNdr(ndr, {
      source: 'eval',
      isEval: true,
    });

    // Save caller key in memory ONLY (never in DB/logs)
    evalKeyStore.set(String(conversation._id), tmsApiKey);

    const started = await startConversation({ shipment, conversation });
    return res.status(200).json({
      conversation_id: String(conversation._id),
      messages: started.messages.map((m) => ({ text: m.text })),
    });
  } catch (err) {
    next(err);
  }
});

/**
 * EXACT MANDATORY CONTRACT:
 * POST /api/eval/conversations/:id/messages
 * Request:  { "text": "Customer response" }
 * Response: { "messages": [{ "text": "..." }] }
 * Waits synchronously until agent reasoning AND TMS write-back/reconciliation finish.
 */
router.post('/conversations/:id/messages', ensureEvalEnabled, async (req, res, next) => {
  try {
    const convId = req.params.id;
    const text = String(req.body?.text || '').trim();
    if (!text) {
      return res.status(400).json({ error: 'text is required' });
    }

    const conversation = await Conversation.findById(convId);
    if (!conversation) {
      return res.status(404).json({ error: 'Conversation not found' });
    }

    const shipment = await Shipment.findById(conversation.shipmentId);
    if (!shipment) {
      return res.status(404).json({ error: 'Associated shipment not found' });
    }

    const apiKey = evalKeyStore.get(String(conversation._id)) || env.tmsApiKey;
    const tmsClient = apiKey ? new TMSClient({ apiKey }) : null;

    const result = await processCustomerMessage({
      shipment,
      conversation,
      text,
      tmsClient,
    });

    return res.status(200).json({
      messages: (result.replies || []).map((m) => ({ text: m.text })),
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
module.exports.evalKeyStore = evalKeyStore;
