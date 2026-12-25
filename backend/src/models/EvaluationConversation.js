const mongoose = require('mongoose');

const EvaluationConversationSchema = new mongoose.Schema(
  {
    conversationId: { type: String, required: true, unique: true, index: true },
    reasonCode: { type: String, required: true, index: true },
    language: { type: String, enum: ['en', 'hi', 'hinglish', 'ta'], required: true, index: true },
    city: { type: String, default: '' },
    brand: { type: String, default: '' },
    customerTurns: { type: [String], default: [] },
    gold: {
      action: { type: String, required: true, index: true },
      line1: { type: String, default: null },
      landmark: { type: String, default: null },
      pincode: { type: String, default: null },
      mustRejectPincode: { type: String, default: null },
      dayOffset: { type: Number, default: null },
      slot: { type: String, default: null },
      expectedBehaviour: { type: String, default: null },
    },
    sourceFile: { type: String, default: 'pilot_data/sample_conversations.jsonl' },
    importedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

module.exports = mongoose.model('EvaluationConversation', EvaluationConversationSchema);
