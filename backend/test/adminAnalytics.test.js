const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env.local') });
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
process.env.JWT_SECRET = 'isolated-admin-analytics-tests';
const analytics = require('../services/adminAnalyticsService');
const reports = require('../services/adminReportService');
const Payment = require('../models/PaymentDetailsModel');
const Order = require('../models/OrderModel');
const User = require('../models/User');
const createApp = require('../createApp');
const dbName = `anly-test-${process.pid}-${Date.now().toString(36)}`;
let server, base, customer, admin;
const period = { from: '2026-12-01', to: '2026-12-03' };
const newId = () => new mongoose.Types.ObjectId();
before(async () => {
  const uri = process.env.TEST_MONGODB_URI;
  if (!uri) throw new Error('TEST_MONGODB_URI must be set to run admin analytics tests.');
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
}, { timeout: 600000 });
after(async () => {
  await reports.closeBrowser();
  if (server) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
  if (mongoose.connection.readyState === 1 && mongoose.connection.name === dbName) await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});
async function payment(status, total, currency = 'USD', placedAt = '2026-12-02T06:00:00Z', paidAt = '2026-12-03T06:00:00Z') {
  return Payment.create({ userId: customer._id, status, currency, ...(status === 'completed' && paidAt ? { paidAt } : {}),
    deliveryDetails: { firstName: 'Test', lastName: 'Customer', email: customer.email, phone: '0771234567' }, shippingDetails: { method: 'collection', cost: 0 },
    paymentDetails: { method: 'cash_on_collection' }, orderDetails: { subtotal: total, tax: 0, total, cartItems: [] }, createdAt: new Date(placedAt) });
}
async function item(p, name, value, quantity = 1, type = 'product', status = 'pending', placedAt = '2026-12-02T06:00:00Z') {
  const sourceId = newId();
  return Order.create({ OrderID: 'ORD-' + newId(), PaymentID: p ? String(p._id) : 'legacy-missing-payment', AdminID: customer._id, CustomerName: customer.username,
    itemType: type, ItemID: String(sourceId), ...(type === 'custom' ? { DesignID: sourceId } : {}), quantity, Price: value, fulfillmentStatus: status,
    paymentStatus: p?.status === 'processing' ? 'pending' : p?.status || 'pending', CreatedAt: new Date(placedAt),
    itemSnapshot: { kind: type, sourceId, name, quantity, unitPrice: value / quantity, totalPrice: value, size: 'M' } });
}
beforeEach(async () => {
  assert.equal(mongoose.connection.name, dbName);
  await Promise.all(Object.values(mongoose.models).map(model => model.deleteMany({})));
  [customer, admin] = await User.create([{ username: 'Customer', email: 'customer@example.test', address: 'Colombo', password: 'unused-test-hash', type: 'Customer', role: 'customer' }, { username: 'Admin', email: 'admin@example.test', address: 'Colombo', password: 'unused-test-hash', type: 'Admin', role: 'admin' }]);
  const settled = await payment('completed', 108), pending = await payment('pending', 54), cancelled = await payment('cancelled', 21.6), rupees = await payment('completed', 5000, 'LKR'), legacy = await payment('completed', 12, undefined, undefined, null);
  await Payment.updateOne({ _id: legacy._id }, { $unset: { currency: 1 } });
  await item(settled, 'Weekend (hoodie)', 60, 2, 'custom', 'in_progress');
  await item(settled, 'Linen shirt', 40);
  await item(pending, 'Cotton tee', 50, 3);
  await item(cancelled, 'Cancelled shirt', 20, 1, 'product', 'cancelled');
  await item(rupees, 'Rental suit', 5000, 1, 'booking');
  await item(legacy, 'Older shirt', 10);
  await item(null, 'Unlinked shirt', 7);
  const old = await payment('completed', 30, 'USD', '2026-11-29T06:00:00Z', '2026-11-29T07:00:00Z');
  await item(old, 'Previous period item', 30, 1, 'product', 'delivered', '2026-11-29T06:00:00Z');
});
test('dashboard deduplicates checkouts, separates currencies and excludes cancelled value', async () => {
  const result = await analytics.dashboard(period, admin);
  assert.equal(result.summary.lines, 7); assert.equal(result.summary.checkouts, 5); assert.equal(result.summary.quantity, 9);
  const usd = result.summary.byCurrency.find(row => row.currency === 'USD');
  assert.equal(usd.itemValue, 150); assert.equal(usd.checkoutValue, 162); assert.equal(usd.collected, 108); assert.equal(usd.outstanding, 54); assert.equal(usd.checkouts, 3);
  assert.equal(result.summary.byCurrency.find(row => row.currency === 'LKR').collected, 5000);
  const unrecorded = result.summary.byCurrency.find(row => row.currency === 'UNRECORDED');
  assert.equal(unrecorded.itemValue, 17); assert.equal(unrecorded.unlinkedLines, 1); assert.equal(unrecorded.missingCollectionDate, 1);
  assert.equal(result.comparison.from, '2026-11-28'); assert.equal(result.comparison.to, '2026-11-30'); assert.equal(result.comparison.summary.checkouts, 1);
});
test('item drillthrough counts each full matching checkout once and escapes search text', async () => {
  const result = await analytics.dashboard({ ...period, itemType: 'custom', q: 'Weekend (hoodie)' }, admin);
  assert.equal(result.rows.length, 1); assert.equal(result.summary.checkouts, 1);
  assert.equal(result.summary.byCurrency[0].itemValue, 60); assert.equal(result.summary.byCurrency[0].collected, 108);
  assert.equal((await analytics.dashboard({ ...period, q: '.*' }, admin)).summary.lines, 0);
});
test('Colombo date boundaries include the whole final day and exclude the following day', async () => {
  const p = await payment('pending', 2);
  await item(p, 'Last moment', 1, 1, 'product', 'pending', '2026-12-03T18:29:59.999Z');
  await item(p, 'Next day', 1, 1, 'product', 'pending', '2026-12-03T18:30:00.000Z');
  const result = await analytics.dashboard({ ...period, q: 'Last moment' }, admin);
  assert.equal(result.summary.lines, 1);
  assert.equal((await analytics.dashboard({ ...period, q: 'Next day' }, admin)).summary.lines, 0);
});
test('collection date filtering excludes completed payments without a recorded collection date', async () => {
  const result = await analytics.dashboard({ from: '2026-12-03', to: '2026-12-03', dateBasis: 'collected' }, admin);
  assert.equal(result.summary.lines, 3); assert.equal(result.summary.checkouts, 2);
  assert.ok(result.rows.every(row => row.paidAt && row.paymentStatus === 'completed'));
});
test('exports contain all filtered records and reconcile with the paginated dashboard', async () => {
  const p = await payment('pending', 25);
  for (let i = 0; i < 25; i++) await item(p, 'Export item ' + i, 1);
  const query = { ...period, q: 'Export item', page: '2', limit: '5' };
  const dashboard = await analytics.dashboard(query, admin), report = await analytics.report(query, admin);
  assert.equal(dashboard.rows.length, 5); assert.equal(report.rows.length, 25);
  assert.deepEqual(report.summary, dashboard.summary);
  assert.equal(reports.checkoutRows(report.rows).length, 1);
  const csv = reports.csv(report, { name: 'Test Store' }); assert.match(csv, /Export item 24/); assert.match(csv, /Asia\/Colombo/);
  const readXlsxFile = require('read-excel-file/node');
  const sheets = await readXlsxFile(await reports.xlsx(report, { name: 'Test Store' }));
  assert.equal(sheets.find(s => s.sheet === 'Order items').data.length, 26);
  assert.equal(sheets.find(s => s.sheet === 'Checkouts').data.length, 2);
  await assert.rejects(analytics.report(query, admin, 10), error => error.status === 413 || error.statusCode === 413);
});
test('report text cannot inject HTML or spreadsheet formulas', async () => {
  const report = await analytics.report(period, admin);
  report.rows[0].customerName = '=HYPERLINK("https://example.test")'; report.rows[0].itemName = '<script>alert(1)</script>';
  assert.match(reports.csv(report, { name: 'Test' }), /'=HYPERLINK/);
  const html = reports.html(report, { name: '<img src=x onerror=alert(1)>' });
  assert.ok(!html.includes('<script>')); assert.ok(html.includes('&lt;script&gt;')); assert.ok(!html.includes('<img src=x'));
});
test('invalid filters are rejected before querying the database', () => {
  assert.throws(() => analytics.normalizeFilters({ dateBasis: 'collected', paymentStatus: 'pending' }));
  for (const query of [{ from: '2026-02-31' }, { from: '2026-12-04', to: '2026-12-03' }, { itemType: { $ne: '' } }, { currency: 'USD,LKR' }, { q: 'a'.repeat(101) }, { page: '0' }, { limit: '10000' }]) assert.throws(() => analytics.normalizeFilters(query));
});
test('dashboard and downloads require an administrator', async () => {
  const token = user => jwt.sign({ id: String(user._id) }, process.env.JWT_SECRET, { expiresIn: '5m' });
  for (const url of ['/analytics/dashboard?range=all', '/analytics/reports?range=all&format=csv', '/analytics/reports?range=all&format=xlsx', '/analytics/reports?range=all&format=pdf']) {
    assert.equal((await fetch(base + url)).status, 401);
    assert.equal((await fetch(base + url, { headers: { Authorization: 'Bearer ' + token(customer) } })).status, 403);
    const response = await fetch(base + url, { headers: { Authorization: 'Bearer ' + token(admin) } });
    assert.equal(response.status, 200); assert.match(response.headers.get('cache-control'), /no-store/);
    if (url.endsWith('pdf')) assert.equal(Buffer.from(await response.arrayBuffer()).subarray(0, 4).toString(), '%PDF');
    if (url.endsWith('xlsx')) assert.equal(Buffer.from(await response.arrayBuffer()).subarray(0, 2).toString(), 'PK');
  }
});
