const express = require('express');
const env = require('../config/env');
const { TMSClient } = require('../services/tms/tmsClient');
const { syncOpenNdrs, ingestSingleNdr } = require('../services/ingestion/ndrIngestionService');

const router = express.Router();

router.post('/ndr', async (req, res, next) => {
  try {
    const maxPages = Math.min(Number(req.query.maxPages || req.body?.maxPages || 1), 40);
    const perPage = Math.min(Number(req.query.perPage || req.body?.perPage || 50), 50);
    const apiKey = req.body?.tms_api_key || env.tmsApiKey;

    const tmsClient = new TMSClient({ apiKey });
    const summary = await syncOpenNdrs({ tmsClient, maxPages, perPage, source: 'manual' });
    res.json({ ok: true, summary });
  } catch (err) {
    next(err);
  }
});

// Single AWB fetch helper (handy for smoke tests)
router.post('/ndr/:awb', async (req, res, next) => {
  try {
    const apiKey = req.body?.tms_api_key || env.tmsApiKey;
    const tmsClient = new TMSClient({ apiKey });
    const ndr = await tmsClient.getNdrByAwb(req.params.awb);
    if (!ndr) {
      return res.status(404).json({ error: `NDR not found for AWB ${req.params.awb}` });
    }
    const result = await ingestSingleNdr(ndr, { source: 'manual' });
    res.json({ ok: true, created: result.created, shipment: result.shipment, conversationId: result.conversation?._id });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
