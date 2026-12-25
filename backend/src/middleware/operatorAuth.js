const crypto = require('crypto');
const env = require('../config/env');

function safeEqual(a, b) {
  const bufA = Buffer.from(String(a || ''));
  const bufB = Buffer.from(String(b || ''));
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Protects operator-only endpoints (takeover, resume, manual reply, brand config edits).
 * Accepts either `x-operator-key` header or `Authorization: Bearer <key>`.
 */
function requireOperatorAuth(req, res, next) {
  if (!env.operatorApiKey) {
    return res.status(503).json({
      error: 'Operator authentication is not configured. Set OPERATOR_API_KEY in backend/.env.',
      code: 'OPERATOR_AUTH_NOT_CONFIGURED',
    });
  }

  const headerKey = req.headers['x-operator-key'];
  const authHeader = req.headers.authorization || '';
  const bearerKey = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : '';
  const provided = headerKey || bearerKey;

  if (!provided || !safeEqual(provided, env.operatorApiKey)) {
    return res.status(401).json({
      error: 'Unauthorized operator request',
      code: 'OPERATOR_UNAUTHORIZED',
    });
  }

  req.operatorId = req.headers['x-operator-name'] || 'ops-agent';
  next();
}

module.exports = { requireOperatorAuth };
