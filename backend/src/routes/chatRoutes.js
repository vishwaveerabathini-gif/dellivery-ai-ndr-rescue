const express = require('express');
const env = require('../config/env');
const { Shipment, Conversation, Message } = require('../models');
const { TMSClient } = require('../services/tms/tmsClient');
const { startConversation, processCustomerMessage } = require('../services/agent/agentService');
const { ingestSingleNdr } = require('../services/ingestion/ndrIngestionService');

const router = express.Router();

function serializePublicShipment(s) {
  return {
    awb: s.awb,
    brand: s.brand,
    reasonCode: s.reasonCode,
    courierRemark: s.courierRemark,
    paymentMode: s.paymentMode,
    codAmount: s.codAmount,
    status: s.status,
    city: s.address?.city || '',
    pincode: s.address?.pincode || '',
    nextAttempt: s.nextAttempt,
    optedOut: s.optedOut,
    items: s.items || [],
    customerFirstName: (s.customer?.name || 'Customer').split(' ')[0],
  };
}

/**
 * Load shipment chat context (PII masked — never returns full phone or street address).
 */
router.get('/:awb', async (req, res, next) => {
  try {
    const shipment = await Shipment.findOne({ awb: req.params.awb });
    if (!shipment) {
      return res.status(404).json({ error: `Shipment ${req.params.awb} not found` });
    }
    const conversation = await Conversation.findOne({ awb: shipment.awb }).sort({ createdAt: -1 });
    const messages = conversation
      ? await Message.find({ conversationId: conversation._id }).sort({ createdAt: 1 })
      : [];

    res.json({
      shipment: serializePublicShipment(shipment),
      conversation,
      messages,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * Start or resume the customer chat for an AWB.
 */
router.post('/:awb/start', async (req, res, next) => {
  try {
    let shipment = await Shipment.findOne({ awb: req.params.awb });

    // If not yet in DB, try fetching from live TMS
    if (!shipment && env.tmsApiKey) {
      const tmsClient = new TMSClient({ apiKey: env.tmsApiKey });
      const ndr = await tmsClient.getNdrByAwb(req.params.awb);
      if (ndr) {
        const ingested = await ingestSingleNdr(ndr, { source: 'manual' });
        shipment = ingested.shipment;
      }
    }

    if (!shipment) {
      return res.status(404).json({ error: `Shipment ${req.params.awb} not found` });
    }

    let conversation = await Conversation.findOne({ awb: shipment.awb }).sort({ createdAt: -1 });
    if (!conversation) {
      conversation = await Conversation.create({
        awb: shipment.awb,
        shipmentId: shipment._id,
        isActive: true,
        status: 'OPEN',
        language: ['en', 'hi', 'hinglish', 'ta'].includes(shipment.customer?.preferredLanguage)
          ? shipment.customer.preferredLanguage
          : 'en',
      });
    }

    const started = await startConversation({ shipment, conversation });
    const io = req.app.get('io');
    if (io && started.greetingCreated) {
      io.to(`awb:${shipment.awb}`).emit('chat:message', started.messages[0]);
      io.to('ops').emit('ops:update', { awb: shipment.awb, event: 'CONVERSATION_STARTED' });
    }

    res.json({
      shipment: serializePublicShipment(shipment),
      conversation: started.conversation,
      messages: started.messages,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * Customer sends a message in the chat UI.
 */
router.post('/:awb/messages', async (req, res, next) => {
  try {
    const text = String(req.body?.text || '').trim();
    if (!text) {
      return res.status(400).json({ error: 'Message text is required' });
    }

    const shipment = await Shipment.findOne({ awb: req.params.awb });
    if (!shipment) {
      return res.status(404).json({ error: `Shipment ${req.params.awb} not found` });
    }

    const conversation = await Conversation.findOne({ awb: shipment.awb }).sort({ createdAt: -1 });
    if (!conversation) {
      return res.status(404).json({ error: 'No conversation found for this shipment. Start the chat first.' });
    }

    const tmsClient = env.tmsApiKey ? new TMSClient({ apiKey: env.tmsApiKey }) : null;
    const result = await processCustomerMessage({
      shipment,
      conversation,
      text,
      tmsClient,
    });

    const allMessages = await Message.find({ conversationId: conversation._id }).sort({ createdAt: 1 });
    const io = req.app.get('io');
    if (io) {
      if (result.customerMessage) io.to(`awb:${shipment.awb}`).emit('chat:message', result.customerMessage);
      for (const m of result.replies || []) io.to(`awb:${shipment.awb}`).emit('chat:message', m);
      io.to('ops').emit('ops:update', {
        awb: shipment.awb,
        event: 'CHAT_UPDATED',
        outcome: result.conversation.outcome,
      });
    }

    res.json({
      shipment: serializePublicShipment(shipment),
      conversation: result.conversation,
      replies: result.replies,
      messages: allMessages,
      actionExecuted: result.actionExecuted,
      safetyEvent: result.safetyEvent,
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
