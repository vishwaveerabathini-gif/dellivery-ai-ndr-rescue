const mongoose = require('mongoose');

const ItemSchema = new mongoose.Schema(
  {
    sku: String,
    name: String,
    qty: { type: Number, default: 1 },
  },
  { _id: false }
);

const ShipmentSchema = new mongoose.Schema(
  {
    awb: { type: String, required: true, unique: true, index: true },
    ndrId: { type: String, required: true, unique: true, index: true },
    brand: { type: String, default: 'Unknown', index: true },
    reasonCode: {
      type: String,
      required: true,
      index: true,
    },
    courierRemark: { type: String, default: '' },
    attemptNo: { type: Number, default: 1 },
    attemptedAt: { type: Date, index: true },
    paymentMode: { type: String, enum: ['COD', 'PREPAID', 'PREPAID_PENDING'], default: 'COD' },
    codAmount: { type: Number, default: 0 },
    status: {
      type: String,
      enum: ['NDR', 'RESCHEDULED', 'ADDRESS_UPDATED', 'PREPAID_SELECTED', 'RTO_CONFIRMED', 'OPTED_OUT', 'DELIVERED', 'HUMAN_TAKEOVER'],
      default: 'NDR',
      index: true,
    },
    customer: {
      name: { type: String, default: 'Customer' },
      phone: { type: String, default: '', select: false }, // Hidden by default for PII protection
      phoneMasked: { type: String, default: '' },
      preferredLanguage: { type: String, enum: ['en', 'hi', 'hinglish', 'ta', null], default: null },
    },
    address: {
      line1: { type: String, default: '', select: false }, // Hidden by default for PII protection
      landmark: { type: String, default: '' },
      city: { type: String, default: '' },
      pincode: { type: String, default: '' },
    },
    items: { type: [ItemSchema], default: [] },
    nextAttempt: {
      date: { type: String, default: null },
      slot: { type: String, enum: ['morning', 'afternoon', 'evening', null], default: null },
    },
    optedOut: { type: Boolean, default: false, index: true },
    source: { type: String, enum: ['webhook', 'poll', 'eval', 'manual'], default: 'poll' },
    tmsTenantTag: { type: String, default: 'default', index: true },
    lastSyncedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

ShipmentSchema.index({ createdAt: -1 });
ShipmentSchema.index({ reasonCode: 1, status: 1 });

module.exports = mongoose.model('Shipment', ShipmentSchema);
