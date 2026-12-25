const mongoose = require('mongoose');

const BrandConfigSchema = new mongoose.Schema(
  {
    brand: { type: String, required: true, unique: true, index: true },
    allowPrepaidSwitch: { type: Boolean, default: true },
    allowDiscounts: { type: Boolean, default: false }, // Always false by policy
    costPerMessageInr: { type: Number, default: 0.35 },
    costPerLlmCallInr: { type: Number, default: 0.15 },
    maxRescheduleDaysAhead: { type: Number, default: 3 },
    defaultLanguage: { type: String, enum: ['en', 'hi', 'hinglish', 'ta'], default: 'en' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('BrandConfig', BrandConfigSchema);
