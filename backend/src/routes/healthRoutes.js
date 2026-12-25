const express = require('express');
const { getDBStatus } = require('../config/db');
const env = require('../config/env');

const router = express.Router();

router.get('/', (req, res) => {
  res.json({
    status: 'ok',
    service: 'dellivery-ai-server',
    db: getDBStatus(),
    tmsConfigured: Boolean(env.tmsApiKey),
    llmProvider: env.llmProvider,
    llmConfigured: env.llmConfigured,
    evalEndpointsEnabled: env.enableEvalEndpoints,
    timestamp: new Date().toISOString(),
  });
});

module.exports = router;
