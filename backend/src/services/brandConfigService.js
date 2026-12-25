const mongoose = require('mongoose');
const { BrandConfig } = require('../models');

const DEFAULT_BRAND_CONFIG = {
  tone: 'warm',
  supportedLanguages: ['en', 'hi', 'hinglish', 'ta'],
  allowedActions: ['reattempt', 'address_update', 'prepaid', 'rto', 'opt_out'],
  customInstructions: '',
  allowPrepaidSwitch: true,
  allowDiscounts: false,
  costPerMessageInr: 0.35,
  costPerLlmCallInr: 0.15,
  rtoCostInrLow: 150,
  rtoCostInrHigh: 200,
  maxRescheduleDaysAhead: 3,
  defaultLanguage: 'en',
};

const PILOT_BRAND_OVERRIDES = {
  Wakefit: { tone: 'warm', customInstructions: 'Emphasize safe doorstep delivery of home comfort items.' },
  boAt: { tone: 'friendly', customInstructions: 'Keep messages crisp and upbeat, never promise warranty extensions.' },
  Plum: { tone: 'warm', customInstructions: 'Maintain polite, skincare-friendly care tone.' },
  Mamaearth: { tone: 'warm', customInstructions: 'Friendly empathetic tone; never offer coupons or freebies.' },
  Bewakoof: { tone: 'friendly', customInstructions: 'Short casual tone suitable for D2C fashion shoppers.' },
  Snitch: { tone: 'concise', customInstructions: 'Keep replies direct and modern.' },
  'The Souled Store': { tone: 'friendly', customInstructions: 'Polite, upbeat tone.' },
  'Sugar Cosmetics': { tone: 'warm', customInstructions: 'Respectful concise tone; zero discount promises.' },
  'Lenskart Lite': { tone: 'professional', customInstructions: 'Clear and reassuring tone.' },
  'Bombay Shaving Co': { tone: 'concise', customInstructions: 'Direct, helpful, polite tone.' },
};

async function getBrandConfig(brandName, { skipDb = false } = {}) {
  const name = brandName || 'Default';
  const override = PILOT_BRAND_OVERRIDES[name] || {};
  const fallback = { brand: name, ...DEFAULT_BRAND_CONFIG, ...override, allowDiscounts: false };

  if (skipDb || mongoose.connection.readyState !== 1) return fallback;
  try {
    const doc = await BrandConfig.findOne({ brand: name }).lean();
    if (!doc) return fallback;
    return {
      ...fallback,
      ...doc,
      // Policy invariant: brands can never enable discount promises via chat agent
      allowDiscounts: false,
      allowedActions: Array.isArray(doc.allowedActions) && doc.allowedActions.length > 0
        ? doc.allowedActions
        : fallback.allowedActions,
      supportedLanguages: Array.isArray(doc.supportedLanguages) && doc.supportedLanguages.length > 0
        ? doc.supportedLanguages
        : fallback.supportedLanguages,
    };
  } catch {
    return fallback;
  }
}

async function seedPilotBrandConfigs() {
  const ops = Object.entries(PILOT_BRAND_OVERRIDES).map(([brand, override]) => ({
    updateOne: {
      filter: { brand },
      update: { $setOnInsert: { brand, ...DEFAULT_BRAND_CONFIG, ...override, allowDiscounts: false } },
      upsert: true,
    },
  }));
  return BrandConfig.bulkWrite(ops, { ordered: false });
}

module.exports = {
  DEFAULT_BRAND_CONFIG,
  PILOT_BRAND_OVERRIDES,
  getBrandConfig,
  seedPilotBrandConfigs,
};
