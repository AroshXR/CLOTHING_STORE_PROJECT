const mongoose = require('mongoose');
const { randomUUID } = require('node:crypto');
const Delivery = require('../models/Delivery');
const Event = require('../models/DeliveryEvent');
const Order = require('../models/OrderModel');
const Payment = require('../models/PaymentDetailsModel');
const Production = require('../models/CustomOrder');
const History = require('../models/OrderStatus');
const Booking = require('../models/Booking');
const User = require('../models/User');
const HttpError = require('../utils/HttpError');
const { isAdmin } = require('../middleware/auth');
const { runTransaction } = require('./checkoutService');
const { deliveryStates, collectionStates, next, labels, terminal } = require('../config/delivery');
const log = require('../utils/logger').child({ component: 'deliveries' });
const id = value => typeof value === 'string' && /^[a-f\d]{24}$/i.test(value);
const fail = (status, message) => { throw new HttpError(status, message); };
const escape = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const itemFields = '_id OrderID itemType itemSnapshot.name itemSnapshot.size itemSnapshot.color itemSnapshot.rentalPeriod quantity fulfillmentStatus paymentStatus CustomOrderID BookingID deliveryId';
function text(value, max, name) {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || value.length > max || /[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(value)) fail(400, 'Invalid ' + name);
  return value.trim();
}
function details(body) {
  const result = {};
  for (const [key, max] of [['courier', 100], ['trackingNumber', 100], ['message', 500], ['internalNote', 1000], ['correctionReason', 500]]) {
    const value = text(body[key], max, key);
    if (value !== undefined) result[key] = value;
  }
  if (body.estimatedDate !== undefined) {
    if (body.estimatedDate === '' || body.estimatedDate === null) result.estimatedDate = null;
    else {
      if (typeof body.estimatedDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(body.estimatedDate)) fail(400, 'Estimated date must use YYYY-MM-DD');
      const parsed = new Date(body.estimatedDate + 'T00:00:00.000Z');
      if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== body.estimatedDate) fail(400, 'Invalid estimated date');
      result.estimatedDate = parsed;
    }
  }
  return result;
}
const paymentSummary = payment => payment ? { status: payment.status, method: payment.paymentDetails?.method, needsReview: Boolean(payment.payhere?.needsReview), currency: payment.currency } : null;
function assertPayment(payment) {
  if (!payment || ['cancelled', 'failed'].includes(payment.status)) fail(409, 'This payment arrangement is no longer active');
  if (payment.paymentDetails.method === 'payhere' && (payment.status !== 'completed' || payment.payhere?.state !== 'paid' || payment.payhere?.needsReview)) {
    fail(409, 'Wait for verified PayHere payment before preparing handover');
  }
}
async function notify(delivery, message, session) {
  await User.updateOne({ _id: delivery.customerId }, { $push: { notifications: {
    $each: [{ message: delivery.reference + ': ' + message, level: ['delivered', 'collected', 'returned'].includes(delivery.status) ? 'success' : 'info', read: false, createdAt: new Date() }]
  } } }, { session });
}
function paging(query) {
  const page = Number(query.page || 1), limit = Number(query.limit || 20);
  if (!Number.isSafeInteger(page) || page < 1 || page > 100000 || !Number.isSafeInteger(limit) || limit < 1 || limit > 50) fail(400, 'Invalid page or limit');
  const q = text(query.q, 100, 'search') || '';
  return { page, limit, q };
}
function requireAdmin(user) { if (!isAdmin(user)) fail(403, 'Administrator access required'); }
async function get(deliveryId, user) {
  if (!id(deliveryId)) fail(400, 'Invalid delivery ID');
  const delivery = await Delivery.findOne({ _id: deliveryId, ...(!isAdmin(user) ? { customerId: user._id } : {}) }).lean();
  if (!delivery) fail(404, 'Delivery not found');
  const [items, events, payment] = await Promise.all([
    Order.find({ _id: { $in: delivery.orderIds } }).select(itemFields).lean(),
    Event.find({ deliveryId: delivery._id }).sort({ version: -1 }).select(isAdmin(user) ? '' : '-internalNote -correctionReason -changes -createdBy').lean(),
    Payment.findById(delivery.paymentId).select('status paymentDetails.method payhere.state payhere.needsReview currency').lean()
  ]);
  const allowed = (delivery.mode === 'collection' ? collectionStates : deliveryStates).filter(state => state !== 'returned' || delivery.rental);
  const nextStatuses = (next[delivery.status] || []).filter(state => allowed.includes(state));
  const { createdBy, customerId, ...visible } = delivery;
  return { ...visible, ...(isAdmin(user) ? { createdBy, customerId } : {}), items, events, payment: paymentSummary(payment), nextStatuses };
}
async function forOrder(orderId, user) {
  if (!id(orderId)) fail(400, 'Invalid order ID');
  const order = await Order.findById(orderId).select(itemFields + ' AdminID PaymentID').lean();
  if (!order) fail(404, 'Order not found');
  const payment = id(order.PaymentID) ? await Payment.findById(order.PaymentID).select('userId status paymentDetails.method payhere.needsReview currency shippingDetails.method').lean() : null;
  if (!isAdmin(user) && String(payment?.userId || order.AdminID) !== String(user._id)) fail(404, 'Order not found');
  return { order: { _id: order._id, OrderID: order.OrderID, name: order.itemSnapshot?.name, itemType: order.itemType, fulfillmentStatus: order.fulfillmentStatus },
    payment: paymentSummary(payment), mode: order.itemType === 'booking' || payment?.shippingDetails?.method === 'collection' ? 'collection' : 'delivery',
    delivery: order.deliveryId ? await get(String(order.deliveryId), user) : null };
}
async function list(user, query = {}) {
  const { page, limit, q } = paging(query);
  const filter = isAdmin(user) && query.mine !== 'true' ? {} : { customerId: user._id };
  if (query.status) {
    if (![...deliveryStates, ...collectionStates].includes(query.status)) fail(400, 'Invalid delivery status');
    filter.status = query.status;
  }
  if (query.mode) {
    if (!['delivery', 'collection'].includes(query.mode)) fail(400, 'Invalid delivery method');
    filter.mode = query.mode;
  }
  if (q) {
    const pattern = new RegExp(escape(q), 'i');
    const matching = await Order.distinct('deliveryId', { OrderID: pattern, deliveryId: { $ne: null } });
    filter.$or = ['reference', 'courier', 'trackingNumber', ...(isAdmin(user) ? ['recipient.name'] : [])].map(key => ({ [key]: pattern }));
    filter.$or.push({ _id: { $in: matching } });
  }
  if (query.overdue === 'true') {
    // Estimated dates are calendar days, evaluated using the store's Sri Lanka timezone.
    filter.estimatedDate = { $lt: new Date(new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10)) };
    filter.$and = [{ status: { $nin: [...terminal, 'collected'] } }];
  }
  const [rows, total] = await Promise.all([
    Delivery.find(filter).select('reference status mode rental courier trackingNumber estimatedDate updatedAt recipient.name orderIds').sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    Delivery.countDocuments(filter)
  ]);
  return { rows, pagination: { page, limit, total, pages: Math.ceil(total / limit) } };
}
async function eligible(user, query = {}) {
  requireAdmin(user);
  const { page, limit, q } = paging(query);
  const match = { deliveryId: null, fulfillmentStatus: { $nin: ['delivered', 'cancelled'] }, paymentStatus: { $nin: ['cancelled', 'failed'] }, status: { $nin: ['cancelled', 'failed'] } };
  if (query.orderId) { if (!id(query.orderId)) fail(400, 'Invalid order ID'); match._id = new mongoose.Types.ObjectId(query.orderId); }
  const pipeline = [{ $match: match }, { $lookup: {
    from: Payment.collection.name, let: { paymentId: '$PaymentID' }, pipeline: [
      { $match: { $expr: { $eq: [{ $toString: '$_id' }, '$$paymentId'] } } },
      { $project: { userId: 1, deliveryDetails: 1, shippingDetails: 1, status: 1, 'paymentDetails.method': 1 } }
    ], as: 'payment'
  } }, { $unwind: '$payment' }, { $match: { 'payment.userId': { $type: 'objectId' }, 'payment.status': { $nin: ['cancelled', 'failed'] } } }];
  if (q) pipeline.push({ $match: { $or: ['OrderID', 'CustomerName', 'itemSnapshot.name'].map(key => ({ [key]: new RegExp(escape(q), 'i') })) } });
  pipeline.push({ $sort: { CreatedAt: -1, _id: 1 } }, { $facet: {
    rows: [{ $skip: (page - 1) * limit }, { $limit: limit }, { $project: { OrderID: 1, PaymentID: 1, CustomerName: 1, itemType: 1, quantity: 1, fulfillmentStatus: 1, 'itemSnapshot.name': 1, 'payment.status': 1, 'payment.shippingDetails.method': 1, 'payment.paymentDetails.method': 1 } }], total: [{ $count: 'count' }]
  } });
  const [result] = await Order.aggregate(pipeline);
  const total = result.total[0]?.count || 0;
  return { rows: result.rows, pagination: { page, limit, total, pages: Math.ceil(total / limit) } };
}
async function create(user, body) {
  requireAdmin(user);
  if (!body || typeof body !== 'object' || Array.isArray(body)) fail(400, 'Invalid delivery request');
  if (!Array.isArray(body.orderIds) || !body.orderIds.length || body.orderIds.length > 100 || body.orderIds.some(value => !id(value)) || new Set(body.orderIds).size !== body.orderIds.length) fail(400, 'Choose between 1 and 100 different order items');
  const input = details(body);
  let deliveryId;
  try {
    deliveryId = await runTransaction(async session => {
      const orders = await Order.find({ _id: { $in: body.orderIds } }).session(session);
      if (orders.length !== body.orderIds.length) fail(404, 'Order item not found');
      if (orders.some(order => order.deliveryId || ['delivered', 'cancelled'].includes(order.fulfillmentStatus) || ['cancelled', 'failed'].includes(order.status) || ['cancelled', 'failed'].includes(order.paymentStatus))) fail(409, 'An item is already assigned or no longer available');
      if (new Set(orders.map(order => order.PaymentID)).size !== 1) fail(400, 'Group items from the same checkout');
      const payment = id(orders[0].PaymentID) ? await Payment.findById(orders[0].PaymentID).session(session) : null;
      if (!payment?.userId || ['cancelled', 'failed'].includes(payment.status)) fail(409, 'This checkout is no longer available');
      const rental = orders[0].itemType === 'booking';
      if (orders.some(order => (order.itemType === 'booking') !== rental)) fail(400, 'Arrange rental collection separately from clothing delivery');
      if (rental) {
        const bookings = await Booking.find({ _id: { $in: orders.map(order => order.BookingID) }, status: 'confirmed', paymentId: payment._id }).session(session);
        if (bookings.length !== orders.length || new Set(bookings.map(booking => String(booking.owner))).size !== 1) fail(409, 'Group active rentals from the same owner');
      }
      const mode = rental || payment.shippingDetails.method === 'collection' ? 'collection' : 'delivery';
      if (mode === 'collection' && (input.courier || input.trackingNumber)) fail(400, 'Courier details apply to deliveries only');
      const d = payment.deliveryDetails;
      if (!d?.firstName || !d.lastName || !d.phone || (mode === 'delivery' && (!d.address || !d.city))) fail(409, 'The original checkout is missing delivery contact or address details');
      const [delivery] = await Delivery.create([{
        reference: 'DLV-' + randomUUID().slice(0, 12).toUpperCase(), customerId: payment.userId, paymentId: payment._id, orderIds: orders.map(order => order._id), mode, rental,
        recipient: { name: [d.firstName, d.lastName].filter(Boolean).join(' '), phone: d.phone, ...(mode === 'delivery' ? { address: d.address, city: d.city, state: d.state, zipCode: d.zipCode, country: d.country } : {}) },
        courier: input.courier || '', trackingNumber: input.trackingNumber || '', estimatedDate: input.estimatedDate,
        createdBy: user._id
      }], { session });
      const assigned = await Order.updateMany({ _id: { $in: body.orderIds }, deliveryId: null }, { $set: { deliveryId: delivery._id } }, { session });
      if (assigned.modifiedCount !== orders.length) fail(409, 'Order assignments changed; please refresh');
      const message = input.message || (mode === 'collection' ? 'Your collection is being prepared.' : 'Your delivery is being prepared.');
      await Event.create([{ deliveryId: delivery._id, version: 0, type: 'created', status: 'preparing', message, internalNote: input.internalNote, createdBy: user._id }], { session });
      await notify(delivery, message, session);
      return String(delivery._id);
    });
  } catch (error) { if (error.code === 11000) fail(409, 'An order item already belongs to a delivery; please refresh'); throw error; }
  log.info('Delivery created', { deliveryId, actorId: String(user._id), itemCount: body.orderIds.length });
  return get(deliveryId, user);
}
async function update(deliveryId, user, body) {
  requireAdmin(user);
  if (!body || typeof body !== 'object' || Array.isArray(body)) fail(400, 'Invalid delivery update');
  if (!id(deliveryId) || !Number.isSafeInteger(body.version) || body.version < 0) fail(400, 'A valid delivery ID and version are required');
  const input = details(body);
  await runTransaction(async session => {
    const delivery = await Delivery.findById(deliveryId).session(session);
    if (!delivery) fail(404, 'Delivery not found');
    if (delivery.version !== body.version) fail(409, 'This delivery changed; refresh before saving');
    if (delivery.status === 'cancelled') fail(409, 'This delivery was cancelled with its payment arrangement');
    const status = body.status === undefined ? delivery.status : body.status;
    const allowed = delivery.mode === 'collection' ? collectionStates.filter(state => state !== 'returned' || delivery.rental) : deliveryStates;
    if (!allowed.includes(status) || status === 'cancelled') fail(400, 'Invalid delivery status');
    if (delivery.mode === 'collection' && (input.courier || input.trackingNumber)) fail(400, 'Courier details apply to deliveries only');
    const changedStatus = status !== delivery.status;
    const normalTransition = (next[delivery.status] || []).includes(status);
    if (changedStatus && !normalTransition && !input.correctionReason) fail(409, 'Invalid status transition; a correction requires a reason');
    if (['delayed', 'delivery_attempted', 'returned_to_sender'].includes(status) && changedStatus && !input.message) fail(400, 'Explain the delivery issue and next action for the customer');
    const payment = await Payment.findById(delivery.paymentId).session(session);
    const orders = await Order.find({ _id: { $in: delivery.orderIds }, deliveryId: delivery._id }).session(session);
    if (orders.length !== delivery.orderIds.length) fail(409, 'Delivery order assignments changed');
    if (status !== 'preparing') {
      const forwardHandover = ['ready_for_dispatch', 'ready_for_collection', 'dispatched', 'out_for_delivery', 'delivered', 'collected'].includes(status);
      if (changedStatus && forwardHandover) assertPayment(payment);
      if (orders.some(order => order.paymentStatus === 'cancelled' || (forwardHandover && order.paymentStatus === 'failed') || order.fulfillmentStatus === 'cancelled')) fail(409, 'An order item is no longer active');
      const customIds = orders.filter(order => order.itemType === 'custom').map(order => order.CustomOrderID);
      if (customIds.length) {
        const ready = await Production.countDocuments({ _id: { $in: customIds }, status: { $in: ['completed', 'delivered'] } }).session(session);
        if (ready !== customIds.length) fail(409, 'Complete custom clothing production before preparing handover');
      }
      if (delivery.rental) {
        const active = await Booking.countDocuments({ _id: { $in: orders.map(order => order.BookingID) }, status: 'confirmed', paymentId: delivery.paymentId }).session(session);
        if (active !== orders.length) fail(409, 'A rental booking is no longer active');
      }
    }
    const changes = {};
    for (const key of ['courier', 'trackingNumber', 'estimatedDate']) if (input[key] !== undefined) {
      const before = delivery[key] instanceof Date ? delivery[key].toISOString() : delivery[key] || null;
      const after = input[key] instanceof Date ? input[key].toISOString() : input[key] || null;
      if (before !== after) {
        if (before && !input.correctionReason) fail(400, 'Explain why you are changing existing delivery details');
        changes[key] = { before, after }; delivery[key] = input[key];
      }
    }
    if (delivery.mode === 'delivery' && ['dispatched', 'out_for_delivery', 'delivered', 'delivery_attempted', 'returned_to_sender'].includes(status) && (!delivery.courier || !delivery.trackingNumber)) fail(400, 'Enter the courier and tracking number before dispatch');
    if (!changedStatus && !Object.keys(changes).length && !input.message && !input.internalNote) fail(400, 'There are no delivery changes to save');
    const previous = delivery.status, now = new Date();
    if (['dispatched', 'out_for_delivery', 'delivered', 'collected', 'returned', 'delivery_attempted', 'returned_to_sender'].includes(status)) delivery.handedOverAt ||= now;
    if (['delivered', 'collected', 'returned'].includes(status)) delivery.deliveredAt ||= now;
    else if (changedStatus) delivery.deliveredAt = undefined;
    if (['returned', 'returned_to_sender'].includes(status)) delivery.returnedAt = now;
    else if (changedStatus) delivery.returnedAt = undefined;
    delivery.status = status; delivery.version += 1;
    const saved = await Delivery.updateOne({ _id: delivery._id, version: body.version }, { $set: {
      status, courier: delivery.courier, trackingNumber: delivery.trackingNumber, estimatedDate: delivery.estimatedDate || null,
      handedOverAt: delivery.handedOverAt || null, deliveredAt: delivery.deliveredAt || null, returnedAt: delivery.returnedAt || null, version: delivery.version
    } }, { session, runValidators: true });
    if (!saved.modifiedCount) fail(409, 'This delivery changed; refresh before saving');
    // Writing the assigned orders serializes delivery changes with cancellation/payment and production updates.
    const received = ['delivered', 'collected', 'returned'].includes(status);
    await Order.updateMany({ _id: { $in: delivery.orderIds } }, { $set: { deliveryId: delivery._id,
      ...(received ? { fulfillmentStatus: 'delivered', status: 'completed' } : status !== 'preparing' || delivery.handedOverAt ? { fulfillmentStatus: 'completed', status: 'processing' } : {})
    }, $inc: { __v: 1 } }, { session });
    const productionStatus = received ? 'delivered' : 'completed';
    for (const order of orders.filter(order => order.CustomOrderID)) {
      const production = await Production.findById(order.CustomOrderID).session(session);
      if (production && ['completed', 'delivered'].includes(production.status) && production.status !== productionStatus) {
        production.status = productionStatus; await production.save({ session });
        await History.create([{ customOrderId: production._id, clothCustomizerId: production.sourceDesignId, status: productionStatus, note: 'Delivery ' + delivery.reference, createdBy: user._id }], { session });
      }
    }
    const message = input.message || (changedStatus ? labels[status] : Object.keys(changes).length ? 'Delivery details updated.' : '');
    await Event.create([{ deliveryId: delivery._id, version: delivery.version, type: input.correctionReason ? 'correction' : changedStatus ? 'status' : 'details', fromStatus: previous, status,
      message, internalNote: input.internalNote, correctionReason: input.correctionReason, changes, createdBy: user._id }], { session });
    if (message) await notify(delivery, message, session);
  });
  log.info('Delivery updated', { deliveryId, actorId: String(user._id), version: body.version + 1, correction: Boolean(input.correctionReason) });
  return get(deliveryId, user);
}
// Called inside checkout's cancellation transaction, so stock and delivery history commit together.
async function cancelForPayment(paymentId, actorId, session) {
  const deliveries = await Delivery.find({ paymentId }).session(session);
  for (const delivery of deliveries) {
    if (delivery.handedOverAt) fail(409, 'This shipment has already been handed over; arrange a return instead');
    if (delivery.status === 'cancelled') continue;
    const previous = delivery.status;
    delivery.status = 'cancelled'; delivery.version += 1;
    await delivery.save({ session });
    await Event.create([{ deliveryId: delivery._id, version: delivery.version, type: 'cancelled', fromStatus: previous, status: 'cancelled', message: 'The payment arrangement and its delivery were cancelled.', createdBy: actorId || delivery.customerId }], { session });
    await notify(delivery, 'The payment arrangement and its delivery were cancelled.', session);
  }
}
module.exports = { list, eligible, get, forOrder, create, update, cancelForPayment };
