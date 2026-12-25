const mongoose = require('mongoose');

const TMSOperationSchema = new mongoose.Schema(
  {
    awb: { type: String, required: true, index: true },
    conversationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Conversation', default: null },
    action: {
      type: String,
      enum: ['reattempt', 'address_update', 'payment_mode', 'rto', 'opt_out'],
      required: true,
    },
    idempotencyKey: { type: String, required: true, unique: true, index: true },
    requestHash: { type: String, default: null, index: true },
    endpoint: { type: String, required: true },
    payload: { type: mongoose.Schema.Types.Mixed, default: {} },
    status: {
      type: String,
      enum: ['PENDING', 'UNCERTAIN', 'SUCCEEDED', 'FAILED'],
      default: 'PENDING',
      index: true,
    },
    attempts: { type: Number, default: 0 },
    lastError: { type: String, default: null },
    lastHttpStatus: { type: Number, default: null },
    tmsResponse: { type: mongoose.Schema.Types.Mixed, default: null },
    reconciledFromState: { type: Boolean, default: false },
    reconciliationResult: { type: mongoose.Schema.Types.Mixed, default: null },
    completedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

TMSOperationSchema.index({ awb: 1, action: 1, createdAt: -1 });

module.exports = mongoose.model('TMSOperation', TMSOperationSchema);
