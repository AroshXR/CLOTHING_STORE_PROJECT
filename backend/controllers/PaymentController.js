const mongoose = require('mongoose');
const PaymentDetails = require('../models/PaymentDetailsModel');
const checkout = require('../services/checkoutService');
const HttpError = require('../utils/HttpError');
const { isAdmin } = require('../middleware/auth');
const payhere = require('../utils/payhere');
const pageNumber = (value, fallback, max) => Math.min(max, Math.max(1, Number.parseInt(value, 10) || fallback));
const safeProjection = '-paymentDetails.cardDetails -requestFingerprint';

exports.quote = async (req, res) => res.json({ status: 'ok', data: await checkout.quote(req.user._id, req.body) });
exports.createPaymentDetails = async (req, res) => {
  const data = await checkout.checkout(req.user._id, req.body, req.get('Idempotency-Key'));
  res.status(data.replayed ? 200 : 201).json({ status: 'ok', message: data.paymentMethod === 'payhere'
    ? 'Order reserved. PayHere payment is awaiting confirmation.' : 'Order placed. Cash payment is due on delivery or collection.', data });
};
exports.paymentMethods = (req, res) => {
  let enabled = false;
  let currency = process.env.STORE_CURRENCY || 'USD';
  try { const config = payhere.getConfig(); enabled = true; currency = config.currency; }
  catch (error) {
    req.log?.warn('PayHere sandbox unavailable', { code: 'PAYHERE_CONFIGURATION_INVALID', reason: error.message });
  }
  res.json({ status: 'ok', data: { cash: true, payhere: { enabled, sandbox: true }, currency } });
};
exports.payhereNotify = async (req, res) => {
  if (!req.is('application/x-www-form-urlencoded')) throw new HttpError(415, 'PayHere notifications must use form encoding');
  await checkout.processPayHereNotification(req.body);
  res.status(200).type('text').send('OK');
};
const ownPayment = async (req) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'Invalid payment ID');
  const payment = await PaymentDetails.findOne({ _id: req.params.id, userId: req.user._id });
  if (!payment) throw new HttpError(404, 'Payment not found');
  return payment;
};
exports.startPayhere = async (req, res) => {
  const payment = await ownPayment(req);
  if (payment.paymentDetails.method !== 'payhere' || payment.payhere?.state !== 'pending') throw new HttpError(409, 'This payment is no longer awaiting PayHere checkout');
  if (payment.payhere.expiresAt <= new Date()) {
    await checkout.updatePaymentStatus(String(payment._id), 'cancelled', undefined, { expire: true });
    throw new HttpError(409, 'This payment reservation expired. Return to your cart to start again.');
  }
  res.set('Cache-Control', 'no-store');
  res.json({ status: 'ok', data: payhere.checkoutPayload(payment) });
};
exports.checkoutStatus = async (req, res) => {
  let payment = await ownPayment(req);
  if (payment.payhere?.state === 'pending' && payment.payhere.expiresAt <= new Date()) {
    payment = await checkout.updatePaymentStatus(String(payment._id), 'cancelled', undefined, { expire: true });
  }
  const Order = require('../models/OrderModel');
  const orders = await Order.find({ PaymentID: String(payment._id) }).select('_id OrderID itemSnapshot.name quantity Price').lean();
  res.set('Cache-Control', 'no-store');
  res.json({ status: 'ok', data: {
    paymentId: payment._id, status: payment.status, paymentMethod: payment.paymentDetails.method,
    currency: payment.currency || process.env.STORE_CURRENCY || 'USD', total: payment.orderDetails.total,
    payhereState: payment.payhere?.state, needsReview: payment.payhere?.needsReview || false, expiresAt: payment.payhere?.expiresAt,
    orders: orders.map(order => ({ _id: order._id, orderId: order.OrderID, itemName: order.itemSnapshot?.name, quantity: order.quantity, price: order.Price }))
  } });
};
exports.getAllPaymentDetails = async (req, res) => {
  const page = pageNumber(req.query.page, 1, 100000), limit = pageNumber(req.query.limit, 10, 100);
  const query = {};
  if (req.query.status) query.status = req.query.status;
  if (typeof req.query.search === 'string' && req.query.search.trim()) {
    const search = req.query.search.trim().slice(0, 200).replace(/[.*+?^{}()|[\]\\$]/g, '\\$&');
    query.$or = ['email', 'firstName', 'lastName'].map(field => ({ ['deliveryDetails.' + field]: { $regex: search, $options: 'i' } }));
  }
  if (req.query.userId) {
    if (!mongoose.isValidObjectId(req.query.userId)) throw new HttpError(400, 'Invalid user ID');
    query.userId = req.query.userId;
  }
  const [data, total] = await Promise.all([
    PaymentDetails.find(query).select(safeProjection).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).populate('userId', 'username email').lean(),
    PaymentDetails.countDocuments(query)
  ]);
  res.json({ status: 'ok', data, pagination: { currentPage: page, totalPages: Math.ceil(total / limit), totalItems: total, itemsPerPage: limit } });
};
exports.getPaymentDetailsById = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'Invalid payment ID');
  const query = { _id: req.params.id };
  if (!isAdmin(req.user)) query.userId = req.user._id;
  const data = await PaymentDetails.findOne(query).select(safeProjection).lean();
  if (!data) throw new HttpError(404, 'Payment not found');
  res.json({ status: 'ok', data });
};
exports.updatePaymentStatus = async (req, res) => {
  const data = await checkout.updatePaymentStatus(req.params.id, req.body.status, req.user._id);
  res.json({ status: 'ok', message: 'Cash payment status updated', data });
};
exports.deletePaymentDetails = async (req, res) => {
  await checkout.updatePaymentStatus(req.params.id, 'cancelled', req.user._id);
  res.json({ status: 'ok', message: 'Payment arrangement cancelled; order history has been retained' });
};
exports.getPaymentStatistics = async (_req, res) => {
  const rows = await PaymentDetails.aggregate([{ $group: { _id: '$status', count: { $sum: 1 }, total: { $sum: '$orderDetails.total' } } }]);
  const totalPayments = rows.reduce((sum, row) => sum + row.count, 0);
  const totalRevenue = rows.filter(row => row._id === 'completed').reduce((sum, row) => sum + row.total, 0);
  const completedCount = rows.filter(row => row._id === 'completed').reduce((sum, row) => sum + row.count, 0);
  res.json({ status: 'ok', data: { totalPayments, totalRevenue, averageOrderValue: completedCount ? totalRevenue / completedCount : 0, statusDistribution: Object.fromEntries(rows.map(row => [row._id, row.count])), statusBreakdown: rows } });
};
