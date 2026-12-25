const env = require('../../config/env');
const { Conversation, Shipment } = require('../../models');
const { TMSClient } = require('../tms/tmsClient');
const { syncOpenNdrs } = require('../ingestion/ndrIngestionService');
const { sendSingleReminder } = require('../agent/agentService');
const logger = require('../../utils/logger');

let pollTimer = null;
let reminderTimer = null;

async function runReminderSweep({ delayMs = env.reminderDelayMs, io = null } = {}) {
  const cutoff = new Date(Date.now() - delayMs);
  const due = await Conversation.find({
    isActive: true,
    optedOut: false,
    humanTakeover: false,
    reminderCount: 0,
    lastCustomerMessageAt: null,
    lastAgentMessageAt: { $lte: cutoff },
    status: 'AWAITING_CUSTOMER',
  }).limit(25);

  let sentCount = 0;
  for (const conv of due) {
    const shipment = await Shipment.findById(conv.shipmentId);
    if (!shipment || shipment.optedOut) continue;
    const res = await sendSingleReminder({ conversationId: conv._id, shipment });
    if (res.sent) {
      sentCount += 1;
      if (io) {
        io.to(`awb:${shipment.awb}`).emit('chat:message', res.message);
        io.to('ops').emit('ops:update', { awb: shipment.awb, event: 'REMINDER_SENT' });
      }
    }
  }
  return sentCount;
}

function startBackgroundJobs({ io = null } = {}) {
  if (!env.enableBackgroundPoller) {
    logger.info('Background poller disabled (ENABLE_BACKGROUND_POLLER=false)');
    return;
  }

  pollTimer = setInterval(async () => {
    try {
      if (!env.tmsApiKey) return;
      const tmsClient = new TMSClient({ apiKey: env.tmsApiKey });
      await syncOpenNdrs({ tmsClient, maxPages: 1, perPage: 50, source: 'poll' });
    } catch (err) {
      logger.warn('Background NDR poll failed', { error: err.message });
    }
  }, env.pollIntervalMs);

  reminderTimer = setInterval(async () => {
    try {
      const sent = await runReminderSweep({ delayMs: env.reminderDelayMs, io });
      if (sent > 0) logger.info('Reminder sweep complete', { sent });
    } catch (err) {
      logger.warn('Reminder sweep failed', { error: err.message });
    }
  }, Math.min(env.pollIntervalMs, 60000));

  logger.info('Background polling & reminder jobs started', {
    pollIntervalMs: env.pollIntervalMs,
    reminderDelayMs: env.reminderDelayMs,
  });
}

function stopBackgroundJobs() {
  if (pollTimer) clearInterval(pollTimer);
  if (reminderTimer) clearInterval(reminderTimer);
  pollTimer = null;
  reminderTimer = null;
}

module.exports = { startBackgroundJobs, stopBackgroundJobs, runReminderSweep };
