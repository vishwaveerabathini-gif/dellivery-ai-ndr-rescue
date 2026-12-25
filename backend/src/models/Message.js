const mongoose = require('mongoose');

const MessageSchema = new mongoose.Schema(
  {
    conversationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Conversation',
      required: true,
      index: true,
    },
    awb: { type: String, required: true, index: true },
    sender: {
      type: String,
      enum: ['customer', 'agent', 'operator', 'system'],
      required: true,
    },
    text: { type: String, required: true },
    language: { type: String, enum: ['en', 'hi', 'hinglish', 'ta'], default: 'en' },
    messageType: {
      type: String,
      enum: ['chat', 'reminder', 'confirmation', 'safety', 'takeover_note'],
      default: 'chat',
    },
    aiMeta: {
      provider: { type: String, default: null },
      intent: { type: String, default: null },
      usedFallback: { type: Boolean, default: false },
    },
  },
  { timestamps: true }
);

MessageSchema.index({ conversationId: 1, createdAt: 1 });

module.exports = mongoose.model('Message', MessageSchema);
