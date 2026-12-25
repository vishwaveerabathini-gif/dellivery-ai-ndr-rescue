const mongoose = require('mongoose');

const BrandConfigSchema = new mongoose.Schema(
  {
    brand: { type: String, required: true, unique: true, index: true },
    tone: {
      type: String,
      enum: ['warm', 'professional', 'concise', 'friendly'],
      default: 'warm',
    },
    supportedLanguages: {
      type: [String],
      default: ['en', 'hi', 'hinglish', 'ta'],
    },
    allowedActions: {
      type: [String],
      default: ['reattempt', 'address_update', 'prepaid', 'rto', 'opt_out'],
    },
    customInstructions: { type: String, default: '' },
    allowPrepaidSwitch: { type: Boolean, default: true },
    allowDiscounts: { type: Boolean, default: false }, // Always false by policy
    costPerMessageInr: { type: Number, default: 0.35 },
    costPerLlmCallInr: { type: Number, default: 0.15 },
    rtoCostInrLow: { type: Number, default: 150 },
    rtoCostInrHigh: { type: Number, default: 200 },
    maxRescheduleDaysAhead: { type: Number, default: 3 },
    defaultLanguage: { type: String, enum: ['en', 'hi', 'hinglish', 'ta'], default: 'en' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('BrandConfig', BrandConfigSchema);
