const { test, before, after, beforeEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const { setTimeout: delay } = require('node:timers/promises');
const fs = require('node:fs');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
process.env.JWT_SECRET = 'isolated-rate-limit-test-secret';
Object.assign(process.env, { PAYHERE_MERCHANT_ID: '1234567', PAYHERE_MERCHANT_SECRET: 'fake-rate-limit-test-secret',
  PAYHERE_SANDBOX: 'true', PAYHERE_CURRENCY: 'LKR', STORE_CURRENCY: 'LKR',
  PAYHERE_NOTIFY_URL: 'https://callbacks.example.test/payment/payhere/notify' });
const createApp = require('../createApp');
const User = require('../models/User');
const payhere = require('../utils/payhere');
const checkout = require('../services/checkoutService');
const { createHash } = require('node:crypto');
const ids = { customer: '000000000000000000000001', other: '000000000000000000000002', admin: '000000000000000000000003' };
const users = Object.fromEntries(Object.entries(ids).map(([username, _id]) => [username, {
  _id, username, email: username + '@example.test', type: username === 'admin' ? 'Admin' : 'Customer',
  role: username === 'admin' ? 'admin' : 'customer'
}]));
const counts = {};
const ok = name => (_req, res) => { counts[name] = (counts[name] || 0) + 1; res.json({ status: 'ok' }); };
before(async () => {
  const password = await bcrypt.hash('CorrectPassword123', 4);
  mock.method(User, 'findOne', async query => {
    const user = users[query.username];
    return user && user.type === query.type ? { ...user, password } : null;
  });
  mock.method(User, 'findById', id => ({ select: () => ({ lean: async () => Object.values(users).find(user => user._id === String(id)) }) }));
  const user = require('../controllers/UserController');
  mock.method(user, 'getCurrentUser', ok('read'));
  mock.method(user, 'updateCurrentUser', ok('write'));
  const payment = require('../controllers/PaymentController');
  mock.method(payment, 'quote', ok('quote'));
  mock.method(payment, 'createPaymentDetails', ok('checkout'));
  mock.method(payment, 'checkoutStatus', ok('status'));
  mock.method(require('../controllers/AdminAnalyticsController'), 'report', ok('report'));
  mock.method(require('../controllers/bookingController'), 'generateBookingReportPDF', ok('report'));
  mock.method(require('../controllers/bookingController'), 'checkAvailabilityOfOutfit', ok('availability'));
  mock.method(require('../controllers/ClothingController'), 'addReview', ok('review'));
  mock.method(require('../controllers/InventoryController'), 'checkLowStockAlerts', ok('email'));
  mock.method(require('../controllers/ApplicantController'), 'scheduleInterview', ok('email'));
  mock.method(checkout, 'processPayHereNotification', async body => {
    payhere.verifyNotification(body);
    counts.callback = (counts.callback || 0) + 1;
  });
});
after(() => mock.restoreAll());
beforeEach(() => { for (const key of Object.keys(counts)) delete counts[key]; });

async function appFor(t, overrides = {}, env = {}) {
  const logs = [];
  const logger = { child: context => Object.fromEntries(['debug', 'info', 'warn', 'error'].map(level => [
    level, (message, fields) => logs.push({ level, message, ...context, ...fields })
  ])) };
  const app = createApp({ logger, rateLimitOptions: { env, overrides } });
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(async () => {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  });
  const base = 'http://127.0.0.1:' + server.address().port;
  const request = (url, { user, body, headers = {}, method = body === undefined ? 'GET' : 'POST' } = {}) => fetch(base + url, {
    method, headers: {
      ...(user ? { Authorization: 'Bearer ' + jwt.sign({ id: ids[user] }, process.env.JWT_SECRET) } : {}),
      ...(body !== undefined && !(body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}), ...headers
    },
    ...(body !== undefined ? { body: body instanceof FormData || typeof body === 'string' ? body : JSON.stringify(body) } : {})
  });
  return { app, base, request, logs };
}
const sign = () => {
  const body = { merchant_id: process.env.PAYHERE_MERCHANT_ID, order_id: 'PH-rate-limit-test',
    payment_id: 'provider-test-123', payhere_amount: '100.00', payhere_currency: 'LKR', status_code: '2' };
  const md5 = value => createHash('md5').update(value).digest('hex').toUpperCase();
  body.md5sig = md5(body.merchant_id + body.order_id + body.payhere_amount + body.payhere_currency + body.status_code + md5(process.env.PAYHERE_MERCHANT_SECRET));
  return new URLSearchParams(body).toString();
};

test('API limits span paths and query strings, ignore spoofed forwarding headers, and log safe retry information', async t => {
  const { request, logs } = await appFor(t, { api: { limit: 2 } });
  assert.equal((await request('/missing?one=1', { headers: { 'X-Forwarded-For': '198.51.100.1' } })).status, 404);
  assert.equal((await request('/another', { headers: { 'X-Forwarded-For': '198.51.100.2' } })).status, 404);
  const response = await request('/other?secret=private-query', { headers: { Origin: 'http://localhost:3000', 'X-Forwarded-For': '198.51.100.3' } });
  assert.equal(response.status, 429);
  const body = await response.json();
  assert.equal(body.code, 'RATE_LIMITED');
  assert.equal(body.requestId, response.headers.get('x-request-id'));
  assert.ok(body.retryAfter >= 1 && body.retryAfter <= 60);
  assert.equal(response.headers.get('retry-after'), String(body.retryAfter));
  assert.match(response.headers.get('ratelimit'), /api/);
  assert.match(response.headers.get('ratelimit-policy'), /api/);
  assert.match(response.headers.get('access-control-expose-headers'), /Retry-After/);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const log = logs.find(entry => entry.message === 'Rate limit exceeded');
  assert.equal(log.policy, 'api');
  assert.equal(log.requestId, body.requestId);
  assert.ok(!JSON.stringify(logs).includes('private-query'));
});

test('CORS preflight requests do not use API allowance', async t => {
  const { request } = await appFor(t, { api: { limit: 1 } });
  for (let index = 0; index < 3; index++) assert.equal((await request('/payment', { method: 'OPTIONS',
    headers: { Origin: 'http://localhost:3000', 'Access-Control-Request-Method': 'POST' } })).status, 204);
  assert.equal((await request('/missing')).status, 404);
  assert.equal((await request('/another')).status, 429);
});

test('parallel requests cannot exceed the API budget', async t => {
  const { request } = await appFor(t, { api: { limit: 3 } });
  const responses = await Promise.all(Array.from({ length: 12 }, () => request('/missing')));
  assert.equal(responses.filter(response => response.status === 404).length, 3);
  assert.equal(responses.filter(response => response.status === 429).length, 9);
});

test('an exhausted API allowance recovers after its window', async t => {
  const { request } = await appFor(t, { api: { limit: 1, windowMs: 1000 } });
  assert.equal((await request('/missing')).status, 404);
  assert.equal((await request('/missing')).status, 429);
  await delay(1100);
  assert.equal((await request('/missing')).status, 404);
});

test('failed sign-ins share the trimmed username budget while successful sign-ins do not consume it', async t => {
  const { request } = await appFor(t, { loginIdentity: { limit: 2 } });
  const login = (username, password) => request('/login', { body: { username, password, type: 'Customer' } });
  for (let index = 0; index < 4; index++) assert.equal((await login('customer', 'CorrectPassword123')).status, 200);
  assert.equal((await login('customer', 'wrong-password')).status, 401);
  assert.equal((await login(' customer ', 'wrong-password')).status, 401);
  assert.equal((await login('customer', 'CorrectPassword123')).status, 429);
  assert.equal((await login('other', 'wrong-password')).status, 401);
});

test('rotating usernames cannot bypass the failed-login IP budget', async t => {
  const { request } = await appFor(t, { login: { limit: 2 } });
  for (const username of ['nonexistent-one', 'nonexistent-two']) {
    assert.equal((await request('/login', { body: { username, password: 'wrong', type: 'Customer' } })).status, 401);
  }
  assert.equal((await request('/LOGIN/', { body: { username: 'customer', password: 'CorrectPassword123', type: 'Customer' } })).status, 429);
});

test('registration limits apply before JSON parsing and cannot be bypassed with route case or a trailing slash', async t => {
  const { request } = await appFor(t, { registration: { limit: 2 } });
  assert.equal((await request('/register', { body: '{' })).status, 400);
  assert.equal((await request('/REGISTER/', { body: '{' })).status, 400);
  const response = await request('/register?retry=1', { body: '{' });
  assert.equal(response.status, 429);
  assert.match(response.headers.get('ratelimit'), /registration/);
});

test('authenticated read limits are shared across routes and separate between accounts', async t => {
  const { request } = await appFor(t, { account: { limit: 2 } });
  assert.equal((await request('/users/me', { user: 'customer' })).status, 200);
  assert.equal((await request('/payment/methods', { user: 'customer' })).status, 200);
  assert.equal((await request('/users/me', { user: 'customer', headers: { 'X-Forwarded-For': '203.0.113.1' } })).status, 429);
  assert.equal((await request('/users/me', { user: 'other' })).status, 200);
});

test('authenticated writes share a budget, ignore submitted user IDs, and leave read access available', async t => {
  const { request } = await appFor(t, { writes: { limit: 1 } });
  assert.equal((await request('/users/me', { method: 'PUT', user: 'customer', body: {} })).status, 200);
  assert.equal((await request('/payment/quote', { user: 'customer', body: { userId: ids.other } })).status, 429);
  assert.equal((await request('/users/me', { user: 'customer' })).status, 200);
  assert.equal((await request('/users/me', { method: 'PUT', user: 'other', body: {} })).status, 200);
});

test('checkout and quote quotas are independent and payment status polling stays available', async t => {
  const { request } = await appFor(t, { checkout: { limit: 1 }, quote: { limit: 2 } });
  assert.equal((await request('/payment', { user: 'customer', body: {} })).status, 200);
  assert.equal((await request('/PAYMENT/', { user: 'customer', body: {} })).status, 429);
  assert.equal((await request('/payment/quote', { user: 'customer', body: {} })).status, 200);
  assert.equal((await request('/payment/quote', { user: 'customer', body: {} })).status, 200);
  assert.equal((await request('/payment/quote', { user: 'customer', body: {} })).status, 429);
  for (let index = 0; index < 4; index++) assert.equal((await request('/payment/' + ids.customer + '/status', { user: 'customer' })).status, 200);
  assert.equal((await request('/payment', { user: 'other', body: {} })).status, 200);
  assert.equal(counts.checkout, 2);
});

test('the shared upload budget rejects multipart requests before multer or disk writes', async t => {
  const { request } = await appFor(t, { upload: { limit: 1 } });
  assert.equal((await request('/upload/image', { user: 'customer', body: {} })).status, 400);
  let writes = 0;
  t.mock.method(fs, 'mkdir', (_directory, _options, done) => { writes++; done(new Error('Unexpected file write')); });
  const form = new FormData();
  form.append('image', new Blob(['not-a-real-image'], { type: 'image/png' }), 'example.png');
  const response = await request('/api/owner/update-image', { user: 'customer', body: form });
  assert.equal(response.status, 429);
  assert.equal(writes, 0);
  assert.match(response.headers.get('ratelimit'), /upload/);
});

test('expensive reports and outbound email actions have shared per-account budgets', async t => {
  const { request } = await appFor(t, { report: { limit: 1 }, email: { limit: 1 } });
  assert.equal((await request('/analytics/reports?format=csv', { user: 'admin' })).status, 200);
  assert.equal((await request('/api/booking/admin/report/pdf', { user: 'admin' })).status, 429);
  assert.equal(counts.report, 1);
  assert.equal((await request('/inventory/alerts/check', { user: 'admin', body: {} })).status, 200);
  assert.equal((await request('/applicant/' + ids.customer + '/schedule-interview', { user: 'admin', body: {} })).status, 429);
  assert.equal(counts.email, 1);
});

test('anonymous availability checks and reviews each have their own budget', async t => {
  const { request } = await appFor(t, { availability: { limit: 1 }, review: { limit: 1 } });
  const body = { reservationDate: '2030-01-01', returnDate: '2030-01-02' };
  assert.equal((await request('/api/booking/check-availability', { body })).status, 200);
  assert.equal((await request('/api/booking/check-availability', { body })).status, 429);
  assert.equal((await request('/clothing/' + ids.customer + '/reviews', { body: {} })).status, 200);
  assert.equal((await request('/clothing/' + ids.customer + '/reviews', { body: {} })).status, 429);
});

test('signed PayHere notifications remain independent of exhausted buyer traffic and retain their own limit', async t => {
  const { request } = await appFor(t, { api: { limit: 1 }, payhereNotify: { limit: 2 } });
  assert.equal((await request('/missing')).status, 404);
  assert.equal((await request('/another')).status, 429);
  const options = { body: sign(), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } };
  for (let index = 0; index < 2; index++) {
    const response = await request('/payment/payhere/notify', options);
    assert.equal(response.status, 200);
    assert.equal(await response.text(), 'OK');
  }
  const response = await request('/PAYMENT/payhere/notify/', options);
  assert.equal(response.status, 429);
  assert.match(response.headers.get('ratelimit'), /payhereNotify/);
  assert.equal(counts.callback, 2);
});

test('callback isolation preserves form encoding and signature validation', async t => {
  const { request } = await appFor(t);
  assert.equal((await request('/payment/payhere/notify', { body: {} })).status, 415);
  assert.equal((await request('/payment/payhere/notify', { body: 'md5sig=forged',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' } })).status, 400);
  assert.equal(counts.callback, undefined);
});

test('explicitly trusted proxies use client IPs, normalize mapped IPv4, and group rotating IPv6 addresses by subnet', async t => {
  const { request } = await appFor(t, { api: { limit: 2 } }, { TRUST_PROXY: '127.0.0.1/32,::1/128' });
  const get = ip => request('/missing', { headers: { 'X-Forwarded-For': ip } });
  assert.equal((await get('192.0.2.1')).status, 404);
  assert.equal((await get('::ffff:192.0.2.1')).status, 404);
  assert.equal((await get('192.0.2.1')).status, 429);
  assert.equal((await get('192.0.2.2')).status, 404);
  assert.equal((await get('2001:db8:abcd:1200::1')).status, 404);
  assert.equal((await get('2001:db8:abcd:12ff::2')).status, 404);
  assert.equal((await get('2001:db8:abcd:1201::3')).status, 429);
  assert.equal((await get('2001:db8:abcd:1300::1')).status, 404);
});

test('invalid rate settings and blanket proxy trust fail at startup', () => {
  for (const TRUST_PROXY of ['true', '1', '0.0.0.0/0', '::/0', 'not-an-address']) {
    assert.throws(() => createApp({ rateLimitOptions: { env: { TRUST_PROXY } } }));
  }
  for (const value of ['0', '-1', 'bad', '1.5']) {
    assert.throws(() => createApp({ rateLimitOptions: { env: { RATE_LIMIT_API_MAX: value } } }), /positive integer/);
  }
  assert.throws(() => createApp({ rateLimitOptions: { env: { RATE_LIMIT_API_WINDOW_MS: '2147483648' } } }), /at most/);
});
