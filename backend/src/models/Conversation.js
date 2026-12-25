const mongoose = require('mongoose');

const OUTCOMES = [
  'PENDING',
  'RETRY_SCHEDULED',
  'ADDRESS_UPDATED',
  'PREPAID_SELECTED',
  'RTO_CONFIRMED',
  'HUMAN_TAKEOVER',
  'OPTED_OUT',
];

const ConversationSchema = new mongoose.Schema(
  {
    awb: { type: String, required: true, index: true },
    shipmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Shipment', required: true },
    isActive: { type: Boolean, default: true },
    status: {
      type: String,
      enum: ['OPEN', 'AWAITING_CUSTOMER', 'AWAITING_CONFIRMATION', 'RESOLVED', 'HUMAN_TAKEOVER', 'CLOSED', 'OPTED_OUT'],
      default: 'OPEN',
      index: true,
    },
    language: {
      type: String,
      enum: ['en', 'hi', 'hinglish', 'ta'],
      default: 'en',
      index: true,
    },
    outcome: {
      type: String,
      enum: OUTCOMES,
      default: 'PENDING',
      index: true,
    },
    // Stateful slot collection so the agent never re-asks already answered fields
    collectedData: {
      date: { type: String, default: null },
      slot: { type: String, enum: ['morning', 'afternoon', 'evening', null], default: null },
      line1: { type: String, default: null },
      landmark: { type: String, default: null },
      city: { type: String, default: null },
      pincode: { type: String, default: null },
      pincodeVerified: { type: Boolean, default: false },
      prepaidPreference: { type: Boolean, default: false },
      refusalConfirmed: { type: Boolean, default: false },
      pendingAction: {
        type: String,
        enum: ['reattempt', 'address_update', 'prepaid', 'rto', null],
        default: null,
      },
      invalidPincodes: { type: [String], default: [] },
    },
    humanTakeover: { type: Boolean, default: false, index: true },
    takenOverBy: { type: String, default: null },
    takenOverAt: { type: Date, default: null },
    reminderCount: { type: Number, default: 0, max: 1 },
    reminderSentAt: { type: Date, default: null },
    optedOut: { type: Boolean, default: false },
    lastCustomerMessageAt: { type: Date, default: null },
    lastAgentMessageAt: { type: Date, default: null },
    resolvedAt: { type: Date, default: null },
    estimatedCostInr: { type: Number, default: 0 },
    isEval: { type: Boolean, default: false, index: true },
    tmsTenantTag: { type: String, default: 'default', index: true },
  },
  { timestamps: true }
);

// Prevent duplicate active conversations for the same shipment
ConversationSchema.index(
  { awb: 1 },
  {
    unique: true,
    partialFilterExpression: { isActive: true },
    name: 'uniq_active_conversation_per_awb',
  }
);

ConversationSchema.index({ outcome: 1, updatedAt: -1 });

module.exports = mongoose.model('Conversation', ConversationSchema);
module.exports.OUTCOMES = OUTCOMES;
