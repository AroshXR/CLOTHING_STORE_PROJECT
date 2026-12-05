const mongoose = require('mongoose');
const schema = new mongoose.Schema({
  deliveryId: { type: mongoose.Schema.Types.ObjectId, ref: 'Delivery', required: true, immutable: true },
  version: { type: Number, required: true, immutable: true },
  type: { type: String, enum: ['created', 'status', 'details', 'correction', 'cancelled'], required: true, immutable: true },
  fromStatus: { type: String, immutable: true },
  status: { type: String, required: true, immutable: true },
  message: { type: String, maxlength: 500, immutable: true },
  internalNote: { type: String, maxlength: 1000, immutable: true },
  correctionReason: { type: String, maxlength: 500, immutable: true },
  // Changes preserve old courier/date values when administrators correct them.
  changes: { type: mongoose.Schema.Types.Mixed, immutable: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
  createdAt: { type: Date, default: Date.now, immutable: true }
}, { versionKey: false });
schema.index({ deliveryId: 1, version: 1 }, { unique: true });
module.exports = mongoose.model('DeliveryEvent', schema);
