const express = require('express');
const {
  Shipment,
  Conversation,
  Message,
  ShipmentTimeline,
  TMSOperation,
  BrandConfig,
  AuditLog,
} = require('../models');
const { requireOperatorAuth } = require('../middleware/operatorAuth');
const { DEFAULT_BRAND_CONFIG, PILOT_BRAND_OVERRIDES, getBrandConfig } = require('../services/brandConfigService');

const router = express.Router();

const RESCUED_OUTCOMES = ['RETRY_SCHEDULED', 'ADDRESS_UPDATED', 'PREPAID_SELECTED'];
const FINAL_OUTCOMES = ['RETRY_SCHEDULED', 'ADDRESS_UPDATED', 'PREPAID_SELECTED', 'RTO_CONFIRMED', 'OPTED_OUT'];

/**
 * GET /api/metrics — Real MongoDB aggregations (never fabricated sample numbers).
 */
router.get('/metrics', async (req, res, next) => {
  try {
    const [
      totalNdr,
      contacted,
      resolved,
      rescued,
      rtoConfirmed,
      optedOut,
      escalated,
      pending,
      costAgg,
      resTimeAgg,
      byReason,
      byLanguage,
    ] = await Promise.all([
      Shipment.countDocuments(),
      Conversation.countDocuments({ lastAgentMessageAt: { $ne: null } }),
      Conversation.countDocuments({ outcome: { $in: FINAL_OUTCOMES } }),
      Conversation.countDocuments({ outcome: { $in: RESCUED_OUTCOMES } }),
      Conversation.countDocuments({ outcome: 'RTO_CONFIRMED' }),
      Conversation.countDocuments({ outcome: 'OPTED_OUT' }),
      Conversation.countDocuments({ humanTakeover: true }),
      Conversation.countDocuments({ outcome: 'PENDING' }),
      Conversation.aggregate([{ $group: { _id: null, totalCost: { $sum: '$estimatedCostInr' } } }]),
      Conversation.aggregate([
        { $match: { resolvedAt: { $ne: null } } },
        {
          $project: {
            diffMinutes: { $divide: [{ $subtract: ['$resolvedAt', '$createdAt'] }, 60000] },
          },
        },
        { $group: { _id: null, avgMinutes: { $avg: '$diffMinutes' } } },
      ]),
      Shipment.aggregate([{ $group: { _id: '$reasonCode', count: { $sum: 1 } } }]),
      Conversation.aggregate([{ $group: { _id: '$language', count: { $sum: 1 } } }]),
    ]);

    const totalCostInr = Number((costAgg[0]?.totalCost || 0).toFixed(2));
    const eligibleNdr = Math.max(0, contacted - optedOut);
    const rescuePct = eligibleNdr > 0 ? Number(((rescued / eligibleNdr) * 100).toFixed(1)) : 0;
    const contactRatePct = totalNdr > 0 ? Number(((contacted / totalNdr) * 100).toFixed(1)) : 0;
    const rtoRatePct = resolved > 0 ? Number(((rtoConfirmed / resolved) * 100).toFixed(1)) : 0;
    const avgResolutionMinutes = resTimeAgg[0]?.avgMinutes ? Number(resTimeAgg[0].avgMinutes.toFixed(1)) : 0;
    const costPerRescuedInr = rescued > 0 ? Number((totalCostInr / rescued).toFixed(2)) : 0;

    res.json({
      totalNdr,
      contacted,
      resolved,
      rescued,
      rtoConfirmed,
      optedOut,
      escalated,
      pending,
      eligibleNdr,
      contactRatePct,
      rescuePct,
      rtoRatePct,
      avgResolutionMinutes,
      totalCostInr,
      costPerRescuedInr,
      freightSavedInrLow: rescued * 150,
      freightSavedInrHigh: rescued * 200,
      byReason: byReason.reduce((acc, r) => ({ ...acc, [r._id]: r.count }), {}),
      byLanguage: byLanguage.reduce((acc, l) => ({ ...acc, [l._id]: l.count }), {}),
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/shipments — Paginated, filterable shipment + conversation status list.
 */
router.get('/shipments', async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 25));
    const skip = (page - 1) * limit;

    const filter = {};
    if (req.query.reason) filter.reasonCode = req.query.reason;
    if (req.query.status) filter.status = req.query.status;
    if (req.query.brand) filter.brand = req.query.brand;
    if (req.query.search) {
      const q = String(req.query.search).trim();
      filter.$or = [
        { awb: { $regex: q, $options: 'i' } },
        { 'customer.name': { $regex: q, $options: 'i' } },
      ];
    }
    if (req.query.date) {
      const start = new Date(`${req.query.date}T00:00:00.000Z`);
      const end = new Date(`${req.query.date}T23:59:59.999Z`);
      if (!Number.isNaN(start.getTime())) {
        filter.attemptedAt = { $gte: start, $lte: end };
      }
    }

    // Outcome / language filters join through Conversation
    if (req.query.outcome || req.query.language || req.query.convStatus) {
      const convFilter = {};
      if (req.query.outcome) convFilter.outcome = req.query.outcome;
      if (req.query.language) convFilter.language = req.query.language;
      if (req.query.convStatus) convFilter.status = req.query.convStatus;
      const matchingAwbs = await Conversation.find(convFilter).distinct('awb');
      filter.awb = { ...(typeof filter.awb === 'object' ? filter.awb : {}), $in: matchingAwbs };
    }

    const [shipments, total] = await Promise.all([
      Shipment.find(filter).sort({ updatedAt: -1 }).skip(skip).limit(limit).lean(),
      Shipment.countDocuments(filter),
    ]);

    const awbs = shipments.map((s) => s.awb);
    const convs = await Conversation.find({ awb: { $in: awbs } }).sort({ createdAt: -1 }).lean();
    const convByAwb = {};
    for (const c of convs) {
      if (!convByAwb[c.awb]) convByAwb[c.awb] = c;
    }

    const rows = shipments.map((s) => {
      const c = convByAwb[s.awb] || null;
      return {
        _id: s._id,
        awb: s.awb,
        ndrId: s.ndrId,
        brand: s.brand,
        customerName: s.customer?.name || 'Customer',
        phoneMasked: s.customer?.phoneMasked || '',
        reasonCode: s.reasonCode,
        status: s.status,
        city: s.address?.city || '',
        pincode: s.address?.pincode || '',
        codAmount: s.codAmount,
        paymentMode: s.paymentMode,
        language: c?.language || s.customer?.preferredLanguage || 'en',
        conversationId: c?._id || null,
        conversationStatus: c?.status || 'NOT_STARTED',
        outcome: c?.outcome || 'PENDING',
        humanTakeover: Boolean(c?.humanTakeover),
        reminderCount: c?.reminderCount || 0,
        updatedAt: c?.updatedAt || s.updatedAt,
      };
    });

    res.json({
      data: rows,
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/shipments/:awb — Complete detail view: shipment, chat, TMS ops, timeline.
 */
router.get('/shipments/:awb', async (req, res, next) => {
  try {
    const shipment = await Shipment.findOne({ awb: req.params.awb }).lean();
    if (!shipment) {
      return res.status(404).json({ error: `Shipment ${req.params.awb} not found` });
    }
    const conversation = await Conversation.findOne({ awb: shipment.awb }).sort({ createdAt: -1 }).lean();
    const [messages, timeline, tmsOperations] = await Promise.all([
      conversation ? Message.find({ conversationId: conversation._id }).sort({ createdAt: 1 }).lean() : [],
      ShipmentTimeline.find({ awb: shipment.awb }).sort({ occurredAt: 1 }).lean(),
      TMSOperation.find({ awb: shipment.awb }).sort({ createdAt: -1 }).lean(),
    ]);

    res.json({ shipment, conversation, messages, timeline, tmsOperations });
  } catch (err) {
    next(err);
  }
});

/**
 * Operator Human Takeover (protected by OPERATOR_API_KEY).
 */
router.post('/conversations/:id/takeover', requireOperatorAuth, async (req, res, next) => {
  try {
    const conv = await Conversation.findById(req.params.id);
    if (!conv) return res.status(404).json({ error: 'Conversation not found' });

    conv.humanTakeover = true;
    conv.takenOverBy = req.operatorId;
    conv.takenOverAt = new Date();
    conv.status = 'HUMAN_TAKEOVER';
    await conv.save();

    await ShipmentTimeline.create({
      awb: conv.awb,
      shipmentId: conv.shipmentId,
      event: 'HUMAN_TAKEOVER',
      actor: 'operator',
      detail: `Operator ${req.operatorId} took over conversation; AI paused`,
    });
    await AuditLog.create({
      actor: req.operatorId,
      action: 'TAKEOVER',
      resourceType: 'Conversation',
      resourceId: String(conv._id),
      awb: conv.awb,
    });

    const io = req.app.get('io');
    if (io) io.to('ops').emit('ops:update', { awb: conv.awb, event: 'HUMAN_TAKEOVER' });

    res.json({ ok: true, conversation: conv });
  } catch (err) {
    next(err);
  }
});

/**
 * Resume AI Automation (protected by OPERATOR_API_KEY).
 */
router.post('/conversations/:id/resume', requireOperatorAuth, async (req, res, next) => {
  try {
    const conv = await Conversation.findById(req.params.id);
    if (!conv) return res.status(404).json({ error: 'Conversation not found' });
    if (conv.optedOut) {
      return res.status(400).json({ error: 'Cannot resume automation on an opted-out conversation' });
    }

    conv.humanTakeover = false;
    conv.status = conv.isActive ? 'AWAITING_CUSTOMER' : conv.status;
    await conv.save();

    await ShipmentTimeline.create({
      awb: conv.awb,
      shipmentId: conv.shipmentId,
      event: 'AUTOMATION_RESUMED',
      actor: 'operator',
      detail: `Operator ${req.operatorId} resumed AI automation`,
    });
    await AuditLog.create({
      actor: req.operatorId,
      action: 'RESUME_AUTOMATION',
      resourceType: 'Conversation',
      resourceId: String(conv._id),
      awb: conv.awb,
    });

    const io = req.app.get('io');
    if (io) io.to('ops').emit('ops:update', { awb: conv.awb, event: 'AUTOMATION_RESUMED' });

    res.json({ ok: true, conversation: conv });
  } catch (err) {
    next(err);
  }
});

/**
 * Operator sends manual reply during takeover (protected by OPERATOR_API_KEY).
 */
router.post('/conversations/:id/operator-message', requireOperatorAuth, async (req, res, next) => {
  try {
    const text = String(req.body?.text || '').trim();
    if (!text) return res.status(400).json({ error: 'Reply text is required' });

    const conv = await Conversation.findById(req.params.id);
    if (!conv) return res.status(404).json({ error: 'Conversation not found' });
    if (conv.optedOut) {
      return res.status(400).json({ error: 'Customer has opted out; messaging blocked' });
    }

    const msg = await Message.create({
      conversationId: conv._id,
      awb: conv.awb,
      sender: 'operator',
      text,
      language: conv.language || 'en',
      messageType: 'chat',
    });

    conv.lastAgentMessageAt = new Date();
    await conv.save();

    await ShipmentTimeline.create({
      awb: conv.awb,
      shipmentId: conv.shipmentId,
      event: 'OPERATOR_MESSAGE_SENT',
      actor: 'operator',
      detail: `Operator ${req.operatorId} sent manual reply`,
    });
    await AuditLog.create({
      actor: req.operatorId,
      action: 'OPERATOR_MESSAGE',
      resourceType: 'Conversation',
      resourceId: String(conv._id),
      awb: conv.awb,
    });

    const io = req.app.get('io');
    if (io) {
      io.to(`awb:${conv.awb}`).emit('chat:message', msg);
      io.to('ops').emit('ops:update', { awb: conv.awb, event: 'OPERATOR_MESSAGE_SENT' });
    }

    res.json({ ok: true, message: msg });
  } catch (err) {
    next(err);
  }
});

/**
 * G2 Brand Configuration endpoints.
 */
router.get('/brands', async (req, res, next) => {
  try {
    const dbBrands = await BrandConfig.find().lean();
    const map = new Map();
    for (const [name, ov] of Object.entries(PILOT_BRAND_OVERRIDES)) {
      map.set(name, { brand: name, ...DEFAULT_BRAND_CONFIG, ...ov, allowDiscounts: false });
    }
    for (const doc of dbBrands) {
      map.set(doc.brand, { ...DEFAULT_BRAND_CONFIG, ...doc, allowDiscounts: false });
    }
    res.json({ brands: [...map.values()].sort((a, b) => a.brand.localeCompare(b.brand)) });
  } catch (err) {
    next(err);
  }
});

router.get('/brands/:brand', async (req, res, next) => {
  try {
    const cfg = await getBrandConfig(req.params.brand);
    res.json(cfg);
  } catch (err) {
    next(err);
  }
});

router.put('/brands/:brand', requireOperatorAuth, async (req, res, next) => {
  try {
    const brand = req.params.brand;
    const body = req.body || {};
    const update = {
      brand,
      tone: ['warm', 'professional', 'concise', 'friendly'].includes(body.tone) ? body.tone : 'warm',
      supportedLanguages: Array.isArray(body.supportedLanguages)
        ? body.supportedLanguages.filter((l) => ['en', 'hi', 'hinglish', 'ta'].includes(l))
        : DEFAULT_BRAND_CONFIG.supportedLanguages,
      allowedActions: Array.isArray(body.allowedActions)
        ? body.allowedActions.filter((a) => ['reattempt', 'address_update', 'prepaid', 'rto', 'opt_out'].includes(a))
        : DEFAULT_BRAND_CONFIG.allowedActions,
      customInstructions: String(body.customInstructions || '').slice(0, 500),
      allowPrepaidSwitch: body.allowPrepaidSwitch !== false,
      allowDiscounts: false, // Immutable policy
      defaultLanguage: ['en', 'hi', 'hinglish', 'ta'].includes(body.defaultLanguage) ? body.defaultLanguage : 'en',
    };

    const doc = await BrandConfig.findOneAndUpdate({ brand }, { $set: update }, { upsert: true, new: true });
    await AuditLog.create({
      actor: req.operatorId,
      action: 'UPDATE_BRAND_CONFIG',
      resourceType: 'BrandConfig',
      resourceId: brand,
    });
    res.json({ ok: true, config: doc });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
