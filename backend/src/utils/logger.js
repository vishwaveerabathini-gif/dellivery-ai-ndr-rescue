const SECRET_KEYS = ['api_key', 'apiKey', 'authorization', 'tms_api_key', 'phone', 'line1', 'password', 'token'];

function redact(value) {
  if (!value || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(redact);

  const out = {};
  for (const [key, val] of Object.entries(value)) {
    if (SECRET_KEYS.some((sk) => key.toLowerCase().includes(sk.toLowerCase()))) {
      out[key] = '[REDACTED]';
    } else if (typeof val === 'object' && val !== null) {
      out[key] = redact(val);
    } else {
      out[key] = val;
    }
  }
  return out;
}

function log(level, message, meta) {
  const entry = {
    ts: new Date().toISOString(),
    level,
    msg: message,
    ...(meta ? { meta: redact(meta) } : {}),
  };
  const line = JSON.stringify(entry);
  if (level === 'error') {
    console.error(line);
  } else {
    console.log(line);
  }
}

module.exports = {
  info: (msg, meta) => log('info', msg, meta),
  warn: (msg, meta) => log('warn', msg, meta),
  error: (msg, meta) => log('error', msg, meta),
  redact,
};
