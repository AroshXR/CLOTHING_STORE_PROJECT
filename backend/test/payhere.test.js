const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env.local') });
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
Object.assign(process.env, { JWT_SECRET: 'payhere-test-jwt-secret', PAYHERE_MERCHANT_ID: '1210000',
  PAYHERE_MERCHANT_SECRET: 'isolated-sandbox-test-secret', PAYHERE_SANDBOX: 'true', PAYHERE_CURRENCY: 'LKR',
  STORE_CURRENCY: 'LKR', PAYHERE_NOTIFY_URL: 'https://payments.example.test/payment/payhere/notify', PAYHERE_RESERVATION_MINUTES: '30' });
const createApp = require('../createApp');
const checkout = require('../services/checkoutService');
const gateway = require('../utils/payhere');
const User = require('../models/User');
const Product = require('../models/ClothingItemModel');
const Design = require('../models/ClothCustomizerModel');
const Outfit = require('../models/Outfit');
const Booking = require('../models/Booking');
const Payment = require('../models/PaymentDetailsModel');
const Order = require('../models/OrderModel');
const Production = require('../models/CustomOrder');
const History = require('../models/OrderStatus');
const dbName = `ph-test-${process.pid}-${Date.now().toString(36)}`;
let server, base, people, product, design, booking;
const details = { firstName: 'Sandbox', lastName: 'Buyer', email: 'buyer@example.test', phone: '0771234567',
  address: '10 Test Road', city: 'Colombo', state: 'Western', zipCode: '00100', country: 'Sri Lanka' };
const md5 = text => createHash('md5').update(text).digest('hex').toUpperCase();
const sign = (payment, code = 2, overrides = {}) => {
  const body = { merchant_id: process.env.PAYHERE_MERCHANT_ID, order_id: payment.payhere.orderId,
    payment_id: 'sandbox-payment-1', payhere_amount: payment.orderDetails.total.toFixed(2),
    payhere_currency: payment.currency, status_code: String(code), ...overrides };
  body.md5sig = md5(body.merchant_id + body.order_id + body.payhere_amount + body.payhere_currency + body.status_code + md5(process.env.PAYHERE_MERCHANT_SECRET));
  return body;
};
async function request(method, path, user, body, headers = {}) {
  const response = await fetch(base + path, { method, headers: {
    ...(user ? { Authorization: 'Bearer ' + jwt.sign({ id: String(user._id) }, process.env.JWT_SECRET) } : {}),
    ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers
  }, body: body ? JSON.stringify(body) : undefined });
  return { status: response.status, data: await response.json() };
}
async function notify(body) {
  const response = await fetch(base + '/payment/payhere/notify', { method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body) });
  return { status: response.status, text: await response.text() };
}
before(async () => {
  const uri = process.env.TEST_MONGODB_URI;
  if (!uri) throw new Error('TEST_MONGODB_URI must be set to a MongoDB replica set URI to run PayHere tests.');
  await mongoose.connect(uri, {
    dbName,
    family: 4,
    serverSelectionTimeoutMS: 30000,
    connectTimeoutMS: 30000
  });
  await Promise.all(Object.values(mongoose.models).map(model => model.init()));
  server = createApp().listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  base = 'http://127.0.0.1:' + server.address().port;
}, { timeout: 120000 });
after(async () => {
  if (server) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
  if (mongoose.connection.readyState === 1 && mongoose.connection.name === dbName) await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});
beforeEach(async () => {
  assert.equal(mongoose.connection.name, dbName);
  await Promise.all(Object.values(mongoose.models).map(model => model.deleteMany({})));
  const users = await User.create([
    { username: 'sandbox-buyer', email: 'buyer@example.test', address: 'Test address', password: 'test-hash', type: 'Customer', role: 'customer' },
    { username: 'sandbox-other', email: 'other@example.test', address: 'Test address', password: 'test-hash', type: 'Customer', role: 'customer' },
    { username: 'sandbox-admin', email: 'admin@example.test', address: 'Test address', password: 'test-hash', type: 'Admin', role: 'admin' },
    { username: 'sandbox-owner', email: 'owner@example.test', address: 'Test address', password: 'test-hash', type: 'Customer', role: 'owner' }
  ]);
  people = { buyer: users[0], other: users[1], admin: users[2], owner: users[3] };
  product = await Product.create({ name: 'Sandbox shirt', price: 100, currency: 'LKR', stock: 10, sizes: ['M'], colors: ['Black'],
    variants: [{ size: 'M', color: 'Black', stock: 10, priceDelta: 0 }] });
  design = await Design.create({ userId: people.buyer._id, clothingType: 'tshirt', nickname: 'Sandbox tee', color: '#112233', size: 'M', quantity: 1, totalPrice: 25, inCart: true });
  const outfit = await Outfit.create({ owner: people.owner._id, brand: 'Test', model: 'Suit', image: 'https://example.test/outfit.png',
    condition: 'Good', category: 'Suit', material: 'Cotton', color: 'Black', size: 'M', pricePerDay: 500, location: 'Colombo', description: 'Sandbox rental' });
  booking = await Booking.create({ outfit: outfit._id, user: people.buyer._id, owner: people.owner._id, status: 'confirmed', price: 1000,
    reservationDate: new Date('2027-01-01'), returnDate: new Date('2027-01-03'), phone: details.phone, email: details.email, document: 'sandbox-document.pdf' });
});
async function place({ mixed = true, key = 'sandbox-checkout-key-0001', method = 'payhere' } = {}) {
  const items = [{ kind: 'product', id: String(product._id), quantity: 2, size: 'M', color: 'Black' }];
  if (mixed) items.push({ kind: 'custom', id: String(design._id), quantity: 1 }, { kind: 'booking', id: String(booking._id), quantity: 1 });
  const quote = await checkout.quote(people.buyer._id, { items, shippingMethod: 'collection' });
  const result = await checkout.checkout(people.buyer._id, { items, shippingMethod: 'collection', deliveryDetails: details,
    expectedTotal: quote.total, ...(method === 'payhere' ? { paymentMethod: 'payhere' } : {}) }, key);
  return { result, payment: await Payment.findById(result.paymentId), items, total: quote.total };
}

test('checkout signs only the authenticated buyer invoice and never exposes the merchant secret', async () => {
  const { result, payment } = await place();
  assert.equal(result.currency, 'LKR'); assert.equal(payment.status, 'pending');
  assert.equal((await Product.findById(product._id)).stock, 8);
  assert.equal((await Booking.findById(booking._id)).paymentMethod, 'payhere');
  const start = await request('GET', '/payment/' + payment._id + '/payhere', people.buyer);
  assert.equal(start.status, 200); assert.equal(start.data.data.sandbox, true);
  assert.equal(start.data.data.amount, payment.orderDetails.total.toFixed(2));
  assert.equal(start.data.data.hash, md5(process.env.PAYHERE_MERCHANT_ID + payment.payhere.orderId + payment.orderDetails.total.toFixed(2) + 'LKR' + md5(process.env.PAYHERE_MERCHANT_SECRET)));
  assert.ok(!JSON.stringify(start.data).includes(process.env.PAYHERE_MERCHANT_SECRET));
  assert.equal((await request('GET', '/payment/' + payment._id + '/payhere', people.other)).status, 404);
  assert.equal((await request('GET', '/payment/' + payment._id + '/status', people.other)).status, 404);
  assert.equal((await request('GET', '/payment/' + payment._id + '/payhere')).status, 401);
});

test('only a verified form callback marks a mixed invoice and all its lines paid', async () => {
  const { payment } = await place();
  const production = await Production.findOne({ paymentId: payment._id });
  const productOrder = await Order.findOne({ ProductID: product._id });
  assert.equal((await request('PATCH', '/payment/' + payment._id + '/status', people.admin, { status: 'completed' })).status, 409);
  assert.equal((await request('PATCH', '/api/custom-orders/' + production._id + '/status', people.admin, { status: 'in_progress' })).status, 409);
  assert.equal((await request('PATCH', '/orders/' + productOrder._id + '/fulfillment', people.admin, { status: 'in_progress' })).status, 409);
  assert.equal((await request('POST', '/api/booking/' + booking._id + '/record-payment', people.owner)).status, 409);
  const body = sign(payment);
  assert.equal((await request('POST', '/payment/payhere/notify', null, body)).status, 415);
  assert.deepEqual(await notify(body), { status: 200, text: 'OK' });
  const paid = await Payment.findById(payment._id);
  assert.equal(paid.status, 'completed'); assert.equal(paid.payhere.state, 'paid'); assert.ok(paid.paidAt);
  assert.equal(await Order.countDocuments({ PaymentID: String(payment._id), paymentStatus: 'completed' }), 3);
  assert.equal((await Booking.findById(booking._id)).paymentStatus, 'paid');
  assert.equal((await Product.findById(product._id)).stock, 8);
  assert.equal((await Production.findById(production._id)).status, 'pending');
  assert.equal((await request('PATCH', '/api/custom-orders/' + production._id + '/status', people.admin, { status: 'in_progress' })).status, 200);
  assert.equal((await request('PATCH', '/orders/' + productOrder._id + '/fulfillment', people.admin, { status: 'in_progress' })).status, 200);
});

test('forged signatures, signed mismatched amounts/currencies, merchants and duplicate form values cannot settle an invoice', async () => {
  const { payment } = await place();
  for (const body of [{ ...sign(payment), md5sig: '0'.repeat(32) }, sign(payment, 2, { payhere_amount: '1.00' }),
    sign(payment, 2, { payhere_currency: 'USD' }), sign(payment, 2, { merchant_id: '1219999' })]) {
    assert.equal((await notify(body)).status, 400);
  }
  const params = new URLSearchParams(sign(payment)); params.append('status_code', '-2');
  assert.equal((await fetch(base + '/payment/payhere/notify', { method: 'POST', body: params })).status, 400);
  assert.equal((await Payment.findById(payment._id)).status, 'pending');
  assert.equal((await Payment.findById(payment._id)).payhere.receipts.length, 0);
});

test('concurrent and reordered callbacks are idempotent and cannot downgrade a paid invoice', async () => {
  const { payment } = await place();
  const responses = await Promise.all([notify(sign(payment)), notify(sign(payment)), notify(sign(payment))]);
  assert.ok(responses.every(result => result.status === 200));
  const before = await Payment.findById(payment._id);
  assert.equal(before.payhere.receipts.length, 1);
  await notify(sign(payment, -2)); await notify(sign(payment, 0));
  const after = await Payment.findById(payment._id);
  assert.equal(after.status, 'completed'); assert.equal(after.payhere.state, 'paid');
  assert.equal(after.paidAt.toISOString(), before.paidAt.toISOString());
  assert.equal((await Product.findById(product._id)).stock, 8);
});

for (const code of [-1, -2]) test('failed/cancelled callback ' + code + ' releases every reservation exactly once', async () => {
  const { payment } = await place();
  assert.equal((await notify(sign(payment, code))).status, 200);
  assert.equal((await notify(sign(payment, code))).status, 200);
  const closed = await Payment.findById(payment._id);
  assert.equal(closed.status, code === -1 ? 'cancelled' : 'failed');
  assert.ok(closed.payhere.reservationReleasedAt);
  const restored = await Product.findById(product._id);
  assert.equal(restored.stock, 10); assert.equal(restored.variants[0].stock, 10);
  assert.equal((await Design.findById(design._id)).inCart, true);
  const rental = await Booking.findById(booking._id);
  assert.equal(rental.paymentStatus, 'unpaid'); assert.equal(rental.paymentId, undefined);
  assert.equal((await Production.findOne({ paymentId: payment._id })).status, 'cancelled');
  assert.equal(await History.countDocuments({ status: 'cancelled' }), 1);
  assert.equal(await Order.countDocuments({ PaymentID: String(payment._id), fulfillmentStatus: 'cancelled' }), 3);
});

test('expiry frees unpaid reservations; a late success is retained for review without taking another order stock', async () => {
  const { payment } = await place();
  await checkout.expirePayHerePayments(new Date(Date.now() + 31 * 60000));
  assert.equal((await Payment.findById(payment._id)).payhere.state, 'expired');
  assert.equal((await Product.findById(product._id)).stock, 10);
  await place({ key: 'sandbox-replacement-order-0002' });
  assert.equal((await notify(sign(payment))).status, 200);
  const late = await Payment.findById(payment._id);
  assert.equal(late.payhere.state, 'review'); assert.equal(late.payhere.needsReview, true); assert.ok(late.paidAt);
  assert.equal((await Product.findById(product._id)).stock, 8);
  assert.equal(await Order.countDocuments({ PaymentID: String(payment._id), fulfillmentStatus: 'cancelled' }), 3);
});

test('a second successful transaction and a chargeback are recorded for manual review without restoring stock', async () => {
  const { payment } = await place();
  await notify(sign(payment));
  await notify(sign(payment, 2, { payment_id: 'sandbox-second-payment' }));
  let updated = await Payment.findById(payment._id);
  assert.equal(updated.payhere.needsReview, true); assert.equal(updated.payhere.state, 'review');
  assert.equal(updated.payhere.paymentId, 'sandbox-payment-1');
  await notify(sign(payment, -3));
  updated = await Payment.findById(payment._id);
  assert.equal(updated.payhere.state, 'charged_back'); assert.equal(updated.status, 'failed');
  assert.equal((await Product.findById(product._id)).stock, 8);
});

test('retries reuse the same invoice and reservation; cash checkout continues to work', async () => {
  const first = await place();
  const replay = await checkout.checkout(people.buyer._id, { items: first.items, shippingMethod: 'collection', deliveryDetails: details,
    expectedTotal: first.total, paymentMethod: 'payhere' }, 'sandbox-checkout-key-0001');
  assert.equal(replay.replayed, true); assert.equal(String(replay.paymentId), String(first.payment._id));
  assert.equal((await Product.findById(product._id)).stock, 8);
  const cash = await place({ mixed: false, key: 'sandbox-cash-checkout-0002', method: 'cash' });
  assert.equal(cash.payment.paymentDetails.method, 'cash_on_collection'); assert.equal(cash.payment.payhere, undefined);
  await checkout.updatePaymentStatus(String(cash.payment._id), 'completed', people.admin._id);
  assert.equal((await Payment.findById(cash.payment._id)).status, 'completed');
});

test('a public callback URL, supported matching currency and sandbox mode are required before reserving stock', async () => {
  const original = { url: process.env.PAYHERE_NOTIFY_URL, mode: process.env.PAYHERE_SANDBOX, currency: process.env.PAYHERE_CURRENCY };
  try {
    process.env.PAYHERE_NOTIFY_URL = 'http://localhost:5001/payment/payhere/notify';
    await assert.rejects(place(), /public HTTPS/);
    assert.equal((await Product.findById(product._id)).stock, 10);
    process.env.PAYHERE_NOTIFY_URL = original.url; process.env.PAYHERE_SANDBOX = 'false';
    assert.throws(() => gateway.getConfig(), /sandbox only/);
    process.env.PAYHERE_SANDBOX = 'true'; process.env.PAYHERE_CURRENCY = 'USD';
    assert.throws(() => gateway.getConfig(), /match the store/);
  } finally {
    process.env.PAYHERE_NOTIFY_URL = original.url; process.env.PAYHERE_SANDBOX = original.mode; process.env.PAYHERE_CURRENCY = original.currency;
  }
});
