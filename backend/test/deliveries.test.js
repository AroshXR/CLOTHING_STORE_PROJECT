const { test, before, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env.local') });
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
process.env.JWT_SECRET = 'isolated-delivery-tests-not-a-production-secret';
process.env.NODE_ENV = 'test';
const createApp = require('../createApp');
const User = require('../models/User');
const Payment = require('../models/PaymentDetailsModel');
const Order = require('../models/OrderModel');
const Product = require('../models/ClothingItemModel');
const Production = require('../models/CustomOrder');
const Delivery = require('../models/Delivery');
const Event = require('../models/DeliveryEvent');
const Booking = require('../models/Booking');
const Outfit = require('../models/Outfit');
const dbName = `del-test-${process.pid}-${Date.now().toString(36)}`;
let server, base, users;
const recipient = { firstName: 'Fixture', lastName: 'Customer', email: 'fixture@example.test', phone: '0771234567', address: '1 Fixture Road', city: 'Colombo', state: 'Western', zipCode: '00100', country: 'Sri Lanka' };
async function request(method, path, user = users.admin, body) {
  const response = await fetch(base + path, { method, headers: { ...(user ? { Authorization: 'Bearer ' + jwt.sign({ id: String(user._id) }, process.env.JWT_SECRET) } : {}), ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { ...(await response.json()), status: response.status, cacheControl: response.headers.get('cache-control') };
}
before(async () => {
  assert.ok(process.env.TEST_MONGODB_URI, 'TEST_MONGODB_URI must be set to a MongoDB replica set URI to run delivery tests.');
  await mongoose.connect(process.env.TEST_MONGODB_URI, {
    dbName,
    family: 4,
    serverSelectionTimeoutMS: 30000,
    connectTimeoutMS: 30000
  });
  const app = createApp({ rateLimitOptions: { overrides: { api: { limit: 10000 }, account: { limit: 10000 }, writes: { limit: 10000 } } } });
  await Promise.all(Object.values(mongoose.models).map(model => model.init()));
  server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  base = 'http://127.0.0.1:' + server.address().port;
}, { timeout: 30000 });
beforeEach(async () => {
  assert.equal(mongoose.connection.name, dbName);
  await Promise.all(Object.values(mongoose.models).map(model => model.deleteMany({})));
  const people = await User.insertMany(['admin', 'customer', 'other', 'owner'].map(name => ({ username: name, email: name + '@example.test', address: 'Fixture address', password: 'unused-fixture-hash', type: name === 'admin' ? 'Admin' : 'Customer', role: name === 'admin' ? 'admin' : name === 'owner' ? 'owner' : 'customer' })));
  users = Object.fromEntries(people.map(user => [user.username, user]));
});
after(async () => {
  if (server) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
  if (mongoose.connection.readyState === 1 && mongoose.connection.name === dbName) await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});
async function fixture({ count = 1, customer = users.customer, online = false, collection = false, custom = false, rental = false } = {}) {
  const payment = await Payment.create({ userId: customer._id, deliveryDetails: recipient, shippingDetails: { method: collection || rental ? 'collection' : 'standard', cost: collection || rental ? 0 : 5 }, paymentDetails: { method: online ? 'payhere' : collection || rental ? 'cash_on_collection' : 'cash_on_delivery' },
    orderDetails: { subtotal: count * 100, tax: 0, total: count * 100 + 5 }, currency: 'LKR', ...(online ? { payhere: { orderId: 'PH-' + new mongoose.Types.ObjectId(), state: 'pending', expiresAt: new Date(Date.now() + 600000) } } : {}) });
  const orders = [];
  for (let i = 0; i < count; i++) {
    const product = await Product.create({ name: 'Fixture shirt ' + i, price: 100, stock: 4, status: 'active' });
    const kind = rental ? 'booking' : custom ? 'custom' : 'product';
    let booking;
    if (rental) {
      const outfit = await Outfit.create({ owner: users.owner._id, brand: 'Fixture', model: 'Suit', image: '/fixture.jpg', condition: 'Good', category: 'Suit', material: 'Cotton', color: 'Black', size: 'M', pricePerDay: 100, location: 'Colombo', description: 'Fixture outfit' });
      booking = await Booking.create({ outfit: outfit._id, owner: users.owner._id, user: customer._id, reservationDate: '2030-01-01', returnDate: '2030-01-02', status: 'confirmed', price: 100, phone: recipient.phone, email: recipient.email, document: 'fixture-only', paymentId: payment._id, paymentStatus: 'pending' });
    }
    const order = await Order.create({ OrderID: 'ORD-' + new mongoose.Types.ObjectId(), AdminID: customer._id, PaymentID: String(payment._id), ItemID: String(product._id), quantity: 1, Price: 100, itemType: kind,
      ProductID: kind === 'product' ? product._id : undefined, BookingID: booking?._id, DesignID: custom ? new mongoose.Types.ObjectId() : undefined,
      CustomerName: recipient.firstName + ' ' + recipient.lastName, itemSnapshot: { kind, sourceId: booking?._id || product._id, name: product.name, quantity: 1, unitPrice: 100, totalPrice: 100 } });
    if (custom) {
      const production = await Production.create({ customerId: customer._id, salesOrderId: order._id, paymentId: payment._id, config: { clothingType: 'tshirt', color: '#ffffff', size: 'M', quantity: 1 }, status: 'pending' });
      order.CustomOrderID = production._id; await order.save();
    }
    orders.push(order);
  }
  return { payment, orders };
}
const arrange = async (fixture, extra = {}) => {
  const response = await request('POST', '/deliveries', users.admin, { orderIds: fixture.orders.map(order => String(order._id)), ...extra });
  assert.equal(response.status, 201, JSON.stringify(response));
  return response.data;
};
const update = (delivery, status, extra = {}) => request('PATCH', '/deliveries/' + delivery._id, users.admin, { version: delivery.version, status, ...extra });
async function advance(delivery, states) {
  for (const state of states) { const response = await update(delivery, state); assert.equal(response.status, 200, JSON.stringify(response)); delivery = response.data; }
  return delivery;
}

test('authentication, administrator controls, and customer ownership are enforced on every endpoint', async () => {
  const f = await fixture(), d = await arrange(f, { internalNote: 'private-operation-note' });
  for (const path of ['/deliveries', '/deliveries/' + d._id, '/deliveries/order/' + f.orders[0]._id]) assert.equal((await request('GET', path, null)).status, 401);
  assert.equal((await request('GET', '/deliveries/eligible', users.customer)).status, 403);
  assert.equal((await request('POST', '/deliveries', users.customer, { orderIds: [String(f.orders[0]._id)] })).status, 403);
  assert.equal((await request('PATCH', '/deliveries/' + d._id, users.customer, { version: 0, status: 'delivered' })).status, 403);
  assert.equal((await request('GET', '/deliveries/' + d._id, users.other)).status, 404);
  assert.equal((await request('GET', '/deliveries/order/' + f.orders[0]._id, users.other)).status, 404);
  assert.equal((await request('GET', '/deliveries', users.other)).data.pagination.total, 0);
  const mine = await request('GET', '/deliveries/' + d._id, users.customer);
  assert.equal(mine.status, 200);
  assert.equal(mine.cacheControl, 'no-store');
  assert.equal((await request('GET', '/deliveries?mine=true')).data.pagination.total, 0);
  assert.equal(mine.data.events[0].internalNote, undefined);
  assert.equal(mine.data.events[0].createdBy, undefined);
  assert.equal(mine.data.customerId, undefined);
  assert.ok(!JSON.stringify(mine).includes('private-operation-note'));
});
test('grouped shipment creation snapshots the address and prevents duplicate or cross-checkout assignments', async () => {
  const f = await fixture({ count: 2 }), other = await fixture();
  assert.equal((await request('POST', '/deliveries', users.admin, { orderIds: [String(f.orders[0]._id), String(other.orders[0]._id)] })).status, 400);
  const d = await arrange(f);
  assert.equal(d.items.length, 2);
  assert.equal((await request('POST', '/deliveries', users.admin, { orderIds: f.orders.map(order => String(order._id)) })).status, 409);
  await Payment.updateOne({ _id: f.payment._id }, { $set: { 'deliveryDetails.address': 'Changed later' } });
  assert.equal((await request('GET', '/deliveries/' + d._id)).data.recipient.address, recipient.address);
  const queue = await request('GET', '/deliveries/eligible');
  assert.equal(queue.data.pagination.total, 1);
  assert.equal(queue.data.rows[0]._id, String(other.orders[0]._id));
  assert.equal((await request('GET', '/deliveries/eligible?q=Fixture')).data.rows.length, 1);
});
test('delivery workflow updates only assigned items, retains history, and never marks cash paid', async () => {
  const f = await fixture({ count: 2 });
  let d = await arrange({ orders: [f.orders[0]] }, { courier: 'Fixture courier', trackingNumber: 'TRACK-123' });
  assert.equal((await update(d, 'delivered')).status, 409);
  d = await advance(d, ['ready_for_dispatch', 'dispatched', 'out_for_delivery', 'delivered']);
  assert.equal(d.version, 4); assert.equal(d.events.length, 5); assert.ok(d.deliveredAt); assert.ok(d.handedOverAt);
  assert.equal((await Order.findById(f.orders[0]._id)).fulfillmentStatus, 'delivered');
  assert.equal((await Order.findById(f.orders[1]._id)).fulfillmentStatus, 'pending');
  assert.equal((await Payment.findById(f.payment._id)).status, 'pending');
  assert.equal((await Order.findById(f.orders[0]._id)).paymentStatus, 'pending');
  assert.equal((await User.findById(users.customer._id)).notifications.length, 5);
});
test('unverified and review PayHere payments cannot progress to handover', async () => {
  const f = await fixture({ online: true });
  const d = await arrange(f);
  assert.equal((await update(d, 'ready_for_dispatch')).status, 409);
  await Payment.updateOne({ _id: f.payment._id }, { $set: { status: 'completed', 'payhere.state': 'paid', 'payhere.needsReview': true } });
  assert.equal((await update(d, 'ready_for_dispatch')).status, 409);
  await Payment.updateOne({ _id: f.payment._id }, { $set: { 'payhere.needsReview': false } });
  assert.equal((await update(d, 'ready_for_dispatch')).status, 200);
});
test('custom production must finish first and its delivered state follows shipment handover', async () => {
  const f = await fixture({ custom: true });
  let d = await arrange(f, { courier: 'Fixture courier', trackingNumber: 'CUSTOM-123' });
  assert.equal((await update(d, 'ready_for_dispatch')).status, 409);
  assert.equal((await request('PATCH', '/api/custom-orders/' + f.orders[0].CustomOrderID + '/status', users.admin, { status: 'in_progress' })).status, 200);
  assert.equal((await request('PATCH', '/api/custom-orders/' + f.orders[0].CustomOrderID + '/status', users.admin, { status: 'completed' })).status, 200);
  assert.equal((await request('PATCH', '/api/custom-orders/' + f.orders[0].CustomOrderID + '/status', users.admin, { status: 'delivered' })).status, 409);
  d = await advance(d, ['ready_for_dispatch', 'dispatched', 'out_for_delivery', 'delivered']);
  assert.equal((await Production.findById(f.orders[0].CustomOrderID)).status, 'delivered');
});
test('rental collection has its own return workflow and does not collect payment automatically', async () => {
  const f = await fixture({ rental: true });
  let d = await arrange(f);
  assert.equal(d.mode, 'collection'); assert.equal(d.rental, true);
  assert.equal((await update(d, 'dispatched')).status, 400);
  d = await advance(d, ['ready_for_collection', 'collected', 'returned']);
  assert.ok(d.returnedAt);
  assert.equal((await Booking.findById(f.orders[0].BookingID)).paymentStatus, 'pending');
  const store = await fixture({ collection: true });
  const collection = await arrange(store);
  assert.equal((await update(collection, 'returned', { correctionReason: 'Invalid return' })).status, 400);
});
test('simultaneous creation assigns an item once and simultaneous updates reject stale versions', async () => {
  const f = await fixture();
  const attempts = await Promise.all([1, 2].map(() => request('POST', '/deliveries', users.admin, { orderIds: [String(f.orders[0]._id)] })));
  assert.deepEqual(attempts.map(result => result.status).sort(), [201, 409]);
  const d = attempts.find(result => result.status === 201).data;
  const edits = await Promise.all([update(d, 'ready_for_dispatch'), update(d, 'ready_for_dispatch')]);
  assert.deepEqual(edits.map(result => result.status).sort(), [200, 409]);
  assert.equal(await Event.countDocuments({ deliveryId: d._id }), 2);
});
test('courier and ETA corrections preserve old values and keep internal reasons private', async () => {
  const f = await fixture(), d = await arrange(f, { courier: 'Original courier', estimatedDate: '2030-01-02' });
  assert.equal((await update(d, 'preparing', { courier: 'Replacement courier' })).status, 400);
  const response = await update(d, 'preparing', { courier: 'Replacement courier', estimatedDate: '2030-01-03', correctionReason: 'Courier contract changed', internalNote: 'private-correction' });
  assert.equal(response.status, 200);
  assert.deepEqual(response.data.events[0].changes.courier, { before: 'Original courier', after: 'Replacement courier' });
  const visible = (await request('GET', '/deliveries/' + d._id, users.customer)).data.events[0];
  for (const field of ['changes', 'correctionReason', 'internalNote', 'createdBy']) assert.equal(visible[field], undefined);
});
test('delivery attempts need a customer explanation and support a subsequent successful retry', async () => {
  let d = await arrange(await fixture(), { courier: 'Fixture courier', trackingNumber: 'RETRY-123' });
  d = await advance(d, ['ready_for_dispatch', 'dispatched', 'out_for_delivery']);
  assert.equal((await update(d, 'delivery_attempted')).status, 400);
  const attempted = await update(d, 'delivery_attempted', { message: 'No answer at the door. We will try again tomorrow.' });
  assert.equal(attempted.status, 200);
  d = await advance(attempted.data, ['out_for_delivery', 'delivered']);
  assert.equal(d.status, 'delivered');
});
test('cancelling a pending payment cancels its preparation and releases stock atomically', async () => {
  const f = await fixture(), d = await arrange(f);
  const cancelled = await request('PATCH', '/payment/' + f.payment._id + '/status', users.admin, { status: 'cancelled' });
  assert.equal(cancelled.status, 200, JSON.stringify(cancelled));
  assert.equal((await Delivery.findById(d._id)).status, 'cancelled');
  assert.equal((await Event.find({ deliveryId: d._id }).sort({ version: -1 }))[0].type, 'cancelled');
  assert.equal((await Product.findById(f.orders[0].ProductID)).stock, 5);
  assert.equal((await Order.findById(f.orders[0]._id)).fulfillmentStatus, 'cancelled');
  assert.equal((await update({ ...d, version: 1 }, 'preparing', { correctionReason: 'Try to reopen' })).status, 409);
});
test('status correction never makes a dispatched shipment eligible for stock-release cancellation', async () => {
  const f = await fixture();
  let d = await arrange(f, { courier: 'Fixture courier', trackingNumber: 'HANDED-123' });
  d = await advance(d, ['ready_for_dispatch', 'dispatched']);
  const corrected = await update(d, 'preparing', { correctionReason: 'Correcting a mistaken status entry' });
  assert.equal(corrected.status, 200); assert.ok(corrected.data.handedOverAt);
  const cancelled = await request('PATCH', '/payment/' + f.payment._id + '/status', users.admin, { status: 'cancelled' });
  assert.equal(cancelled.status, 409);
  assert.equal((await Product.findById(f.orders[0].ProductID)).stock, 4);
  assert.equal((await Payment.findById(f.payment._id)).status, 'pending');
});
test('unassigned order tracking remains honest and malformed requests are rejected', async () => {
  const f = await fixture();
  const tracking = await request('GET', '/deliveries/order/' + f.orders[0]._id, users.customer);
  assert.equal(tracking.status, 200); assert.equal(tracking.data.delivery, null);
  assert.equal((await request('GET', '/deliveries/eligible?orderId=' + f.orders[0]._id)).data.rows.length, 1);
  assert.equal((await request('GET', '/deliveries/not-an-id')).status, 400);
  assert.equal((await request('GET', '/deliveries?page=-1')).status, 400);
  assert.equal((await request('POST', '/deliveries', users.admin, { orderIds: [String(f.orders[0]._id)], estimatedDate: '2030-02-30' })).status, 400);
  assert.equal((await request('POST', '/deliveries', users.admin, null)).status, 400);
  assert.equal((await request('PATCH', '/orders/' + f.orders[0]._id + '/fulfillment', users.admin, { status: 'delivered' })).status, 409);
});
test('order-number search and overdue status filters combine without exposing terminal shipments', async () => {
  const f = await fixture();
  let d = await arrange(f, { courier: 'Fixture courier', trackingNumber: 'FILTER-123', estimatedDate: '2000-01-01' });
  assert.equal((await request('GET', '/deliveries?q=' + f.orders[0].OrderID)).data.pagination.total, 1);
  assert.equal((await request('GET', '/deliveries?overdue=true&status=preparing')).data.pagination.total, 1);
  assert.equal((await request('GET', '/deliveries?overdue=true&status=delayed')).data.pagination.total, 0);
  d = await advance(d, ['ready_for_dispatch', 'dispatched', 'out_for_delivery', 'delivered']);
  assert.equal((await request('GET', '/deliveries?overdue=true')).data.pagination.total, 0);
});
test('concurrent cancellation and readiness cannot both release stock and prepare handover', async () => {
  const f = await fixture(), d = await arrange(f);
  const responses = await Promise.all([update(d, 'ready_for_dispatch'), request('PATCH', '/payment/' + f.payment._id + '/status', users.admin, { status: 'cancelled' })]);
  assert.deepEqual(responses.map(response => response.status).sort(), [200, 409]);
  const current = await Delivery.findById(d._id), payment = await Payment.findById(f.payment._id), product = await Product.findById(f.orders[0].ProductID);
  assert.equal(current.status === 'cancelled', payment.status === 'cancelled');
  assert.equal(product.stock, current.status === 'cancelled' ? 5 : 4);
});
test('delivery notifications preserve existing account notifications', async () => {
  await User.updateOne({ _id: users.customer._id }, { $push: { notifications: { $each: Array.from({ length: 105 }, (_, index) => ({ message: 'Existing notification ' + index, level: 'info' })) } } });
  await arrange(await fixture());
  const user = await User.findById(users.customer._id);
  assert.equal(user.notifications.length, 106);
  assert.equal(user.notifications[0].message, 'Existing notification 0');
});
test('cash receipt after rental handover does not reset delivery or order fulfillment', async () => {
  const f = await fixture({ rental: true });
  const d = await advance(await arrange(f), ['ready_for_collection', 'collected']);
  const collected = await request('POST', '/api/booking/' + f.orders[0].BookingID + '/record-payment', users.owner, {});
  assert.equal(collected.status, 200, JSON.stringify(collected));
  assert.equal((await Order.findById(f.orders[0]._id)).fulfillmentStatus, 'delivered');
  assert.equal((await Order.findById(f.orders[0]._id)).paymentStatus, 'completed');
  assert.equal((await Delivery.findById(d._id)).status, 'collected');
});
test('a physical return remains recordable after a PayHere chargeback without restoring stock or marking payment paid', async () => {
  const f = await fixture({ online: true });
  await Payment.updateOne({ _id: f.payment._id }, { $set: { status: 'completed', 'payhere.state': 'paid' } });
  let d = await arrange(f, { courier: 'Fixture courier', trackingNumber: 'RETURN-123' });
  d = await advance(d, ['ready_for_dispatch', 'dispatched']);
  await Payment.updateOne({ _id: f.payment._id }, { $set: { status: 'failed', 'payhere.state': 'charged_back', 'payhere.needsReview': true } });
  await Order.updateOne({ _id: f.orders[0]._id }, { $set: { paymentStatus: 'failed' } });
  const returned = await update(d, 'returned_to_sender', { message: 'The parcel was returned to the store. We will contact you about the payment review.' });
  assert.equal(returned.status, 200, JSON.stringify(returned));
  assert.equal((await Product.findById(f.orders[0].ProductID)).stock, 4);
  assert.equal((await Payment.findById(f.payment._id)).status, 'failed');
  assert.equal((await update(returned.data, 'dispatched', { correctionReason: 'Cannot dispatch a reviewed payment' })).status, 409);
});
