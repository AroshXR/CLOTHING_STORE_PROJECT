const { createHash, timingSafeEqual } = require('node:crypto');
const HttpError = require('./HttpError');

const md5 = value => createHash('md5').update(value, 'utf8').digest('hex').toUpperCase();
const currencies = ['LKR', 'USD'];

function publicHttpsUrl(value) {
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    return url.protocol === 'https:' && !url.username && !url.password && !url.hash &&
      !['localhost', '::1', '[::1]', '0.0.0.0'].includes(host) &&
      !/^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host) && !host.endsWith('.localhost');
  } catch (_) { return false; }
}

function getConfig({ requireNotify = true } = {}) {
  const merchantId = (process.env.PAYHERE_MERCHANT_ID || '').trim();
  const merchantSecret = (process.env.PAYHERE_MERCHANT_SECRET || '').trim();
  if (!/^\d{5,12}$/.test(merchantId) || !merchantSecret) throw new HttpError(503, 'PayHere sandbox credentials are not configured');
  if ((process.env.PAYHERE_SANDBOX || 'true').toLowerCase() !== 'true') throw new HttpError(503, 'This integration is configured for PayHere sandbox only');
  const currency = (process.env.PAYHERE_CURRENCY || process.env.STORE_CURRENCY || 'LKR').toUpperCase();
  if (!currencies.includes(currency)) throw new HttpError(503, 'PayHere currency must be LKR or USD');
  if (process.env.STORE_CURRENCY && currency !== process.env.STORE_CURRENCY.toUpperCase()) throw new HttpError(503, 'PayHere currency must match the store currency');
  const notifyUrl = process.env.PAYHERE_NOTIFY_URL || (process.env.PUBLIC_API_URL ? process.env.PUBLIC_API_URL.replace(/\/+$/, '') + '/payment/payhere/notify' : '');
  if (requireNotify && !publicHttpsUrl(notifyUrl)) throw new HttpError(503, 'Configure a public HTTPS PayHere notification URL before accepting online payments');
  const requestedMinutes = Number(process.env.PAYHERE_RESERVATION_MINUTES || 30);
  const reservationMinutes = Number.isInteger(requestedMinutes) && requestedMinutes >= 5 && requestedMinutes <= 120 ? requestedMinutes : 30;
  return { merchantId, merchantSecret, currency, notifyUrl, sandbox: true, reservationMinutes };
}

function formatAmount(value) {
  if (!Number.isFinite(Number(value)) || Number(value) <= 0 || Number(value) > 999999999999) throw new HttpError(400, 'PayHere requires a positive payment amount');
  return Number(value).toFixed(2);
}

function minorUnits(value) {
  if (typeof value !== 'string' || !/^\d{1,12}(?:\.\d{1,2})?$/.test(value)) throw new HttpError(400, 'Invalid PayHere payment amount');
  const [whole, fraction = ''] = value.split('.');
  return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'));
}

function checkoutPayload(payment, config = getConfig()) {
  const amount = formatAmount(payment.orderDetails.total);
  const currency = payment.currency;
  if (!currencies.includes(currency)) throw new HttpError(409, 'This payment does not have a supported currency');
  const customer = payment.deliveryDetails;
  for (const key of ['firstName', 'lastName', 'email', 'phone', 'address', 'city', 'country']) {
    if (typeof customer[key] !== 'string' || !customer[key].trim()) throw new HttpError(400, 'A billing ' + key + ' is required for PayHere');
  }
  return {
    sandbox: true, merchant_id: config.merchantId, return_url: undefined, cancel_url: undefined,
    notify_url: config.notifyUrl, order_id: payment.payhere.orderId,
    items: ('Store order ' + String(payment._id).slice(-8)).slice(0, 100), amount, currency,
    hash: md5(config.merchantId + payment.payhere.orderId + amount + currency + md5(config.merchantSecret)),
    first_name: customer.firstName, last_name: customer.lastName, email: customer.email, phone: customer.phone,
    address: customer.address, city: customer.city, country: customer.country
  };
}

function verifyNotification(body, config = getConfig({ requireNotify: false })) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'Invalid PayHere notification');
  const limits = { merchant_id: 32, order_id: 80, payment_id: 100, payhere_amount: 16, payhere_currency: 3, status_code: 3, md5sig: 32 };
  for (const [key, length] of Object.entries(limits)) {
    if (typeof body[key] !== 'string' || !body[key] || body[key].length > length) throw new HttpError(400, 'Invalid PayHere notification field: ' + key);
  }
  if (!/^[\w.-]+$/.test(body.order_id) || !/^[\w.-]+$/.test(body.payment_id) || !['2', '0', '-1', '-2', '-3'].includes(body.status_code) || !currencies.includes(body.payhere_currency)) {
    throw new HttpError(400, 'Invalid PayHere notification values');
  }
  minorUnits(body.payhere_amount);
  if (body.merchant_id !== config.merchantId || !/^[a-f\d]{32}$/i.test(body.md5sig)) throw new HttpError(400, 'Invalid PayHere notification signature');
  const expected = md5(body.merchant_id + body.order_id + body.payhere_amount + body.payhere_currency + body.status_code + md5(config.merchantSecret));
  if (!timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(body.md5sig, 'hex'))) throw new HttpError(400, 'Invalid PayHere notification signature');
  return { orderId: body.order_id, paymentId: body.payment_id, amount: body.payhere_amount,
    currency: body.payhere_currency, statusCode: Number(body.status_code) };
}

module.exports = { getConfig, publicHttpsUrl, formatAmount, minorUnits, checkoutPayload, verifyNotification };
