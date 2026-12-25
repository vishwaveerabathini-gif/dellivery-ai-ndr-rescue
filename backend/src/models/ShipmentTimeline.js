const mongoose = require('mongoose');

const ShipmentTimelineSchema = new mongoose.Schema(
  {
    awb: { type: String, required: true, index: true },
    shipmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Shipment', default: null },
    event: { type: String, required: true },
    actor: {
      type: String,
      enum: ['tms', 'agent', 'customer', 'operator', 'system'],
      default: 'system',
    },
    detail: { type: String, default: '' },
    meta: { type: mongoose.Schema.Types.Mixed, default: {} },
    occurredAt: { type: Date, default: Date.now, index: true },
  },
  { timestamps: true }
);

ShipmentTimelineSchema.index({ awb: 1, occurredAt: 1 });

module.exports = mongoose.model('ShipmentTimeline', ShipmentTimelineSchema);
