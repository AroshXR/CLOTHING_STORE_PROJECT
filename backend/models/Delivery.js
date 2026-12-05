const mongoose = require('mongoose');
const { deliveryStates, collectionStates } = require('../config/delivery');
const schema = new mongoose.Schema({
  reference: { type: String, required: true, unique: true },
  customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
  paymentId: { type: mongoose.Schema.Types.ObjectId, ref: 'PaymentDetails', required: true, immutable: true },
  orderIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true }],
  mode: { type: String, enum: ['delivery', 'collection'], required: true, immutable: true },
  rental: { type: Boolean, default: false, immutable: true },
  recipient: {
    name: String, phone: String, address: String, city: String, state: String, zipCode: String, country: String
  },
  status: { type: String, enum: [...new Set([...deliveryStates, ...collectionStates])], default: 'preparing', required: true },
  courier: { type: String, trim: true, maxlength: 100, default: '' },
  trackingNumber: { type: String, trim: true, maxlength: 100, default: '' },
  estimatedDate: Date,
  // Once handed over, a correction must never make a shipment cancellable again.
  handedOverAt: Date,
  deliveredAt: Date,
  returnedAt: Date,
  version: { type: Number, default: 0, required: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }
}, { timestamps: true, versionKey: false });
schema.index({ orderIds: 1 }, { unique: true });
schema.index({ customerId: 1, createdAt: -1 });
schema.index({ status: 1, estimatedDate: 1 });
schema.index({ paymentId: 1 });
module.exports = mongoose.model('Delivery', schema);
