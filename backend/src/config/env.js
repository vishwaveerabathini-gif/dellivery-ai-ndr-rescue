const dotenv = require('dotenv');
const path = require('path');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const llmProvider = (process.env.LLM_PROVIDER || (process.env.OPENAI_API_KEY && !process.env.GEMINI_API_KEY ? 'openai' : 'gemini')).toLowerCase();

const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT) || 5000,
  mongodbUri: process.env.MONGODB_URI || '',
  tmsBaseUrl: (process.env.TMS_BASE_URL || 'https://d2fx6o52qv8n2b.cloudfront.net').replace(/\/+$/, ''),
  tmsApiKey: process.env.TMS_API_KEY || '',
  tmsMaxRpm: Math.min(Number(process.env.TMS_MAX_RPM) || 28, 30),
  tmsTimeoutMs: Number(process.env.TMS_TIMEOUT_MS) || 12000,
  llmProvider,
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  geminiModel: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
  openaiApiKey: process.env.OPENAI_API_KEY || '',
  openaiModel: process.env.OPENAI_MODEL || 'gpt-4o-mini',
  operatorApiKey: process.env.OPERATOR_API_KEY || '',
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:5173',
  enableEvalEndpoints: String(process.env.ENABLE_EVAL_ENDPOINTS).toLowerCase() === 'true',
  enableBackgroundPoller: String(process.env.ENABLE_BACKGROUND_POLLER).toLowerCase() === 'true',
  pollIntervalMs: Number(process.env.POLL_INTERVAL_MS) || 60000,
  reminderDelayMs: Number(process.env.REMINDER_DELAY_MS) || 300000,
};

env.llmConfigured = Boolean(
  (env.llmProvider === 'gemini' && env.geminiApiKey) ||
  (env.llmProvider === 'openai' && env.openaiApiKey)
);

module.exports = env;
