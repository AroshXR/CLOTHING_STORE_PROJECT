const Order = require('../models/OrderModel');
const Payment = require('../models/PaymentDetailsModel');
const Product = require('../models/ClothingItemModel');
const Material = require('../models/MaterialInventoryModel');
const Booking = require('../models/Booking');
const Applicant = require('../models/ApplicantModel');
const User = require('../models/User');
const HttpError = require('../utils/HttpError');

const TIMEZONE = 'Asia/Colombo';
const DAY = 86400000;
const UNKNOWN_CURRENCY = 'UNRECORDED';
const money = value => Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;
const localDay = value => new Date(new Date(value).getTime() + 19800000).toISOString().slice(0, 10);
const addDays = (day, count) => new Date(Date.parse(day + 'T00:00:00Z') + count * DAY).toISOString().slice(0, 10);
const text = (query, name, fallback = '') => {
  const value = query[name] ?? fallback;
  if (typeof value !== 'string') throw new HttpError(400, 'Invalid ' + name);
  return value.trim();
};
function choice(query, name, values, fallback = 'all') {
  const value = text(query, name, fallback);
  if (!values.includes(value)) throw new HttpError(400, 'Invalid ' + name);
  return value;
}
function dateValue(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value) throw new HttpError(400, 'Use a valid date in YYYY-MM-DD format');
  return new Date(value + 'T00:00:00+05:30');
}
function normalizeFilters(query = {}, now = new Date()) {
  const range = choice(query, 'range', ['period', 'all'], 'period');
  const today = localDay(now);
  const from = range === 'all' ? '' : text(query, 'from', addDays(today, -29));
  const to = range === 'all' ? '' : text(query, 'to', today);
  const start = from ? dateValue(from) : null, end = to ? new Date(dateValue(to).getTime() + DAY) : null;
  if (range !== 'all' && (!start || !end || start >= end)) throw new HttpError(400, 'The start date must be on or before the end date');
  const currency = text(query, 'currency', 'all');
  if (currency !== 'all' && currency !== UNKNOWN_CURRENCY && !/^[A-Z]{3}$/.test(currency)) throw new HttpError(400, 'Invalid currency');
  const q = text(query, 'q');
  if (q.length > 100) throw new HttpError(400, 'Search must be 100 characters or fewer');
  const page = Number(query.page ?? 1), limit = Number(query.limit ?? 20);
  if (!Number.isSafeInteger(page) || page < 1 || page > 100000 || !Number.isSafeInteger(limit) || limit < 1 || limit > 50) throw new HttpError(400, 'Invalid pagination');
  const dateBasis = choice(query, 'dateBasis', ['placed', 'collected'], 'placed');
  const paymentStatus = choice(query, 'paymentStatus', ['all', 'pending', 'processing', 'completed', 'cancelled', 'failed', 'unrecorded']);
  if (dateBasis === 'collected' && !['all', 'completed'].includes(paymentStatus)) throw new HttpError(400, 'Collection dates apply to completed payments. Choose order dates for other payment statuses.');
  return { range, from, to, start, end, timezone: TIMEZONE, currency, q, page, limit,
    dateBasis,
    itemType: choice(query, 'itemType', ['all', 'custom', 'product', 'booking']),
    paymentStatus,
    fulfillmentStatus: choice(query, 'fulfillmentStatus', ['all', 'pending', 'in_progress', 'completed', 'delivered', 'cancelled', 'failed']) };
}
function previousFilters(filters) {
  if (!filters.start) return null;
  const days = Math.round((filters.end - filters.start) / DAY);
  const from = addDays(filters.from, -days), to = addDays(filters.from, -1);
  return { ...filters, from, to, start: dateValue(from), end: dateValue(filters.from) };
}
const escaped = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function basePipeline(filters) {
  const pipeline = [];
  if (filters.start && filters.dateBasis === 'placed') pipeline.push({ $match: { CreatedAt: { $gte: filters.start, $lt: filters.end } } });
  pipeline.push(
    { $lookup: { from: Payment.collection.name, let: { id: { $convert: { input: '$PaymentID', to: 'objectId', onError: null, onNull: null } } }, pipeline: [
      { $match: { $expr: { $eq: ['$_id', '$$id'] } } }, { $project: { status: 1, currency: 1, paidAt: 1, createdAt: 1, userId: 1, 'orderDetails.total': 1, 'deliveryDetails.firstName': 1, 'deliveryDetails.lastName': 1, 'deliveryDetails.email': 1 } }
    ], as: 'payment' } },
    { $unwind: { path: '$payment', preserveNullAndEmptyArrays: true } },
    { $lookup: { from: User.collection.name, localField: 'AdminID', foreignField: '_id', pipeline: [{ $project: { username: 1, email: 1 } }], as: 'customer' } },
    { $lookup: { from: 'clothcustomizers', localField: 'DesignID', foreignField: '_id', pipeline: [{ $project: { nickname: 1, clothingType: 1, size: 1 } }], as: 'design' } },
    { $project: {
      _id: 0, id: { $toString: '$_id' }, orderNumber: { $ifNull: ['$OrderID', { $toString: '$_id' }] }, placedAt: '$CreatedAt',
      paymentId: { $ifNull: [{ $toString: '$payment._id' }, null] }, paidAt: { $ifNull: ['$payment.paidAt', null] },
      customerId: { $ifNull: [{ $toString: '$AdminID' }, null] },
      customerName: { $ifNull: ['$CustomerName', { $ifNull: [{ $arrayElemAt: ['$customer.username', 0] }, { $trim: { input: { $concat: [{ $ifNull: ['$payment.deliveryDetails.firstName', ''] }, ' ', { $ifNull: ['$payment.deliveryDetails.lastName', ''] }] } } }] }] },
      email: { $ifNull: ['$payment.deliveryDetails.email', { $ifNull: [{ $arrayElemAt: ['$customer.email', 0] }, ''] }] },
      sourceId: { $ifNull: ['$ItemID', { $toString: '$_id' }] },
      itemName: { $ifNull: ['$itemSnapshot.name', { $ifNull: [{ $arrayElemAt: ['$design.nickname', 0] }, 'Clothing order'] }] },
      itemType: { $ifNull: ['$itemSnapshot.kind', { $ifNull: ['$itemType', 'custom'] }] },
      quantity: { $ifNull: ['$itemSnapshot.quantity', '$quantity'] }, itemValue: { $ifNull: ['$itemSnapshot.totalPrice', '$Price'] },
      size: { $ifNull: ['$itemSnapshot.size', { $ifNull: [{ $arrayElemAt: ['$design.size', 0] }, ''] }] }, color: { $ifNull: ['$itemSnapshot.color', ''] },
      paymentStatus: { $ifNull: ['$payment.status', { $ifNull: ['$paymentStatus', 'unrecorded'] }] },
      fulfillmentStatus: { $let: { vars: { status: { $ifNull: ['$fulfillmentStatus', { $ifNull: ['$status', 'pending'] }] } }, in: { $switch: { branches: [
        { case: { $in: ['$$status', ['assigned', 'accepted']] }, then: 'pending' }, { case: { $eq: ['$$status', 'processing'] }, then: 'in_progress' }
      ], default: '$$status' } } } },
      currency: { $ifNull: ['$payment.currency', { $ifNull: ['$itemSnapshot.currency', UNKNOWN_CURRENCY] }] },
      checkoutTotal: { $ifNull: ['$payment.orderDetails.total', 0] }
    } }
  );
  const match = {};
  if (filters.itemType !== 'all') match.itemType = filters.itemType;
  if (filters.paymentStatus !== 'all') match.paymentStatus = filters.paymentStatus;
  if (filters.fulfillmentStatus !== 'all') match.fulfillmentStatus = filters.fulfillmentStatus;
  if (filters.currency !== 'all') match.currency = filters.currency;
  if (filters.dateBasis === 'collected') {
    match.paymentStatus = 'completed';
    match.paidAt = filters.start ? { $gte: filters.start, $lt: filters.end } : { $ne: null };
  }
  if (filters.q) match.$or = ['orderNumber', 'itemName', 'customerName', 'email'].map(field => ({ [field]: { $regex: escaped(filters.q), $options: 'i' } }));
  if (Object.keys(match).length) pipeline.push({ $match: match });
  pipeline.push({ $set: { active: { $and: [{ $not: [{ $in: ['$paymentStatus', ['cancelled', 'failed']] }] }, { $ne: ['$fulfillmentStatus', 'cancelled'] }, { $ne: ['$fulfillmentStatus', 'failed'] }] } } });
  return pipeline;
}
const uniquePayments = [
  { $match: { paymentId: { $ne: null } } },
  { $group: { _id: '$paymentId', currency: { $first: '$currency' }, total: { $first: '$checkoutTotal' }, status: { $first: '$paymentStatus' }, paidAt: { $first: '$paidAt' } } }
];
function summaryFacets() {
  return {
    totals: [{ $group: { _id: '$currency', lines: { $sum: 1 }, quantity: { $sum: { $cond: ['$active', '$quantity', 0] } }, itemValue: { $sum: { $cond: ['$active', '$itemValue', 0] } },
      pendingProduction: { $sum: { $cond: [{ $and: ['$active', { $in: ['$fulfillmentStatus', ['pending', 'in_progress']] }] }, 1, 0] } },
      cancelledLines: { $sum: { $cond: [{ $eq: ['$active', false] }, 1, 0] } }, unlinkedLines: { $sum: { $cond: [{ $eq: ['$paymentId', null] }, 1, 0] } } } }],
    payments: [...uniquePayments, { $group: { _id: '$currency', checkouts: { $sum: 1 },
      checkoutValue: { $sum: { $cond: [{ $in: ['$status', ['cancelled', 'failed']] }, 0, '$total'] } },
      collected: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, '$total', 0] } },
      outstanding: { $sum: { $cond: [{ $in: ['$status', ['pending', 'processing']] }, '$total', 0] } },
      missingCollectionDate: { $sum: { $cond: [{ $and: [{ $eq: ['$status', 'completed'] }, { $eq: ['$paidAt', null] }] }, 1, 0] } } } }],
    customers: [{ $group: { _id: '$customerId' } }, { $match: { _id: { $ne: null } } }, { $count: 'count' }]
  };
}
function mergeSummary(facets) {
  const currencies = new Map();
  for (const row of [...(facets.totals || []), ...(facets.payments || [])]) currencies.set(row._id, { ...(currencies.get(row._id) || {}), ...row, currency: row._id });
  const byCurrency = [...currencies.values()].map(({ _id, ...row }) => Object.fromEntries(Object.entries({ lines: 0, quantity: 0, itemValue: 0, pendingProduction: 0, cancelledLines: 0, unlinkedLines: 0, checkouts: 0, checkoutValue: 0, collected: 0, outstanding: 0, missingCollectionDate: 0, ...row }).map(([key, value]) => [key, typeof value === 'number' ? money(value) : value]))).sort((a, b) => a.currency.localeCompare(b.currency));
  return { byCurrency, lines: byCurrency.reduce((n, row) => n + row.lines, 0), checkouts: byCurrency.reduce((n, row) => n + row.checkouts, 0), quantity: byCurrency.reduce((n, row) => n + row.quantity, 0), pendingProduction: byCurrency.reduce((n, row) => n + row.pendingProduction, 0), customers: facets.customers?.[0]?.count || 0 };
}
function metadata(filters, actor) {
  return { generatedAt: new Date().toISOString(), generatedBy: actor?.username || 'Administrator', timezone: TIMEZONE,
    filters: { range: filters.range, from: filters.from, to: filters.to, itemType: filters.itemType, paymentStatus: filters.paymentStatus, fulfillmentStatus: filters.fulfillmentStatus, currency: filters.currency, q: filters.q, dateBasis: filters.dateBasis },
    notes: [
      'Checkouts are counted once per payment; item rows and quantities are counted separately.',
      'Item value excludes cancelled and failed items. Checkout value includes tax, delivery and gift wrapping.',
      'Cash received includes completed payments for the matching checkouts. Full checkout amounts are counted once, even when an item filter is applied.',
      filters.dateBasis === 'collected' ? 'Dates refer to the recorded cash collection date.' : 'Dates refer to the order placement date; cash received belongs to those checkouts.',
      'Completed payments without a recorded collection date are excluded from collection-date reports.',
      'Currencies are kept separate. UNRECORDED means the original record has no currency; no conversion or historical currency assignment has been applied.'
    ] };
}
async function operations() {
  const [stock, materials, bookings, applications, customers] = await Promise.all([
    Product.aggregate([{ $match: { status: 'active' } }, { $group: { _id: null, products: { $sum: 1 }, lowStock: { $sum: { $cond: [{ $and: [{ $gt: ['$stock', 0] }, { $lt: ['$stock', 10] }] }, 1, 0] } }, outOfStock: { $sum: { $cond: [{ $eq: ['$stock', 0] }, 1, 0] } } } }]),
    Material.countDocuments({ $expr: { $lte: ['$quantity', '$minimumStock'] } }),
    Booking.countDocuments({ status: 'confirmed', reservationDate: { $gte: new Date(localDay(new Date()) + 'T00:00:00+05:30'), $lt: new Date(addDays(localDay(new Date()), 7) + 'T00:00:00+05:30') } }),
    Applicant.countDocuments({ status: 'pending' }), User.countDocuments({ type: 'Customer' })
  ]);
  return { ...stock[0], lowMaterials: materials, upcomingCollections: bookings, pendingApplications: applications, customers };
}
async function dashboard(query, actor) {
  const filters = normalizeFilters(query), previous = previousFilters(filters);
  const bucket = filters.start && (filters.end - filters.start) / DAY <= 100 ? '%Y-%m-%d' : '%Y-%m';
  const facets = { ...summaryFacets(),
    rows: [{ $sort: { placedAt: -1, id: -1 } }, { $skip: (filters.page - 1) * filters.limit }, { $limit: filters.limit }],
    trend: [{ $match: { active: true } }, { $group: { _id: { day: { $dateToString: { date: filters.dateBasis === 'collected' ? '$paidAt' : '$placedAt', format: bucket, timezone: TIMEZONE } }, currency: '$currency' }, itemValue: { $sum: '$itemValue' }, quantity: { $sum: '$quantity' } } }, { $sort: { '_id.day': 1 } }],
    itemTypes: [{ $match: { active: true } }, { $group: { _id: { type: '$itemType', currency: '$currency' }, itemValue: { $sum: '$itemValue' }, quantity: { $sum: '$quantity' } } }],
    fulfillment: [{ $group: { _id: '$fulfillmentStatus', count: { $sum: 1 } } }],
    paymentStatuses: [...uniquePayments, { $group: { _id: '$status', count: { $sum: 1 } } }],
    topItems: [{ $match: { active: true } }, { $group: { _id: { sourceId: '$sourceId', currency: '$currency' }, name: { $first: '$itemName' }, type: { $first: '$itemType' }, quantity: { $sum: '$quantity' }, itemValue: { $sum: '$itemValue' } } }, { $sort: { quantity: -1, itemValue: -1, name: 1 } }, { $limit: 8 }]
  };
  const [currentResult, previousResult, live] = await Promise.all([
    Order.aggregate([...basePipeline(filters), { $facet: facets }]).allowDiskUse(true),
    previous ? Order.aggregate([...basePipeline(previous), { $facet: summaryFacets() }]).allowDiskUse(true) : null,
    operations()
  ]);
  const result = currentResult[0] || {}, summary = mergeSummary(result);
  return { ...metadata(filters, actor), summary, comparison: previousResult ? { from: previous.from, to: previous.to, summary: mergeSummary(previousResult[0] || {}) } : null,
    rows: result.rows || [], pagination: { page: filters.page, limit: filters.limit, total: summary.lines, pages: Math.ceil(summary.lines / filters.limit) },
    trend: (result.trend || []).map(row => ({ date: row._id.day, currency: row._id.currency, itemValue: money(row.itemValue), quantity: row.quantity })),
    itemTypes: (result.itemTypes || []).map(row => ({ type: row._id.type, currency: row._id.currency, itemValue: money(row.itemValue), quantity: row.quantity })),
    fulfillment: result.fulfillment || [], paymentStatuses: result.paymentStatuses || [],
    topItems: (result.topItems || []).map(row => ({ name: row.name, type: row.type, currency: row._id.currency, quantity: row.quantity, itemValue: money(row.itemValue) })), operations: live };
}
function summarizeRows(rows) {
  const totals = new Map(), payments = new Map(), customers = new Set();
  for (const row of rows) {
    const total = totals.get(row.currency) || { _id: row.currency, lines: 0, quantity: 0, itemValue: 0, pendingProduction: 0, cancelledLines: 0, unlinkedLines: 0 };
    total.lines++;
    if (row.active) { total.quantity += row.quantity; total.itemValue += row.itemValue; if (['pending', 'in_progress'].includes(row.fulfillmentStatus)) total.pendingProduction++; }
    else total.cancelledLines++;
    if (!row.paymentId) total.unlinkedLines++;
    totals.set(row.currency, total);
    if (row.customerId) customers.add(row.customerId);
    if (row.paymentId) payments.set(row.paymentId, row);
  }
  const cash = new Map();
  for (const row of payments.values()) {
    const total = cash.get(row.currency) || { _id: row.currency, checkouts: 0, checkoutValue: 0, collected: 0, outstanding: 0, missingCollectionDate: 0 };
    total.checkouts++;
    if (!['cancelled', 'failed'].includes(row.paymentStatus)) total.checkoutValue += row.checkoutTotal;
    if (row.paymentStatus === 'completed') { total.collected += row.checkoutTotal; if (!row.paidAt) total.missingCollectionDate++; }
    if (['pending', 'processing'].includes(row.paymentStatus)) total.outstanding += row.checkoutTotal;
    cash.set(row.currency, total);
  }
  return mergeSummary({ totals: [...totals.values()], payments: [...cash.values()], customers: [{ count: customers.size }] });
}
async function report(query, actor, maxRows = 100000) {
  const filters = normalizeFilters(query);
  const rows = await Order.aggregate([...basePipeline(filters), { $sort: { placedAt: -1, id: -1 } }, { $limit: maxRows + 1 }]).allowDiskUse(true);
  if (rows.length > maxRows) throw new HttpError(413, maxRows < 100000 ? 'This PDF report is too large. Narrow the date range or use CSV or Excel.' : 'This export is too large. Narrow the date range or add filters.');
  return { ...metadata(filters, actor), summary: summarizeRows(rows), rows };
}

module.exports = { TIMEZONE, UNKNOWN_CURRENCY, localDay, addDays, normalizeFilters, previousFilters, basePipeline, summaryFacets, mergeSummary, summarizeRows, metadata, dashboard, report };
