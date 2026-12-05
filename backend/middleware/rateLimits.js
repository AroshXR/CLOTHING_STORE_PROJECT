const { createHash } = require('node:crypto');
const { isIP } = require('node:net');
const { rateLimit, ipKeyGenerator } = require('express-rate-limit');

const minute = 60 * 1000;
// Each policy owns its counter; uploads and checkout do not share a small quota.
const policies = {
  api: { limit: 600, windowMs: minute, scope: 'ip', env: 'API' },
  login: { limit: 30, windowMs: 15 * minute, scope: 'ip', env: 'LOGIN', failuresOnly: true },
  loginIdentity: { limit: 5, windowMs: 15 * minute, scope: 'login', env: 'LOGIN_IDENTITY', failuresOnly: true },
  registration: { limit: 5, windowMs: 60 * minute, scope: 'ip', env: 'REGISTRATION' },
  account: { limit: 300, windowMs: minute, scope: 'account', env: 'ACCOUNT' },
  writes: { limit: 60, windowMs: minute, scope: 'account', env: 'WRITES' },
  checkout: { limit: 10, windowMs: minute, scope: 'account', env: 'CHECKOUT' },
  quote: { limit: 30, windowMs: minute, scope: 'account', env: 'QUOTE' },
  upload: { limit: 30, windowMs: 15 * minute, scope: 'account', env: 'UPLOAD' },
  report: { limit: 10, windowMs: 5 * minute, scope: 'account', env: 'REPORT' },
  email: { limit: 5, windowMs: 15 * minute, scope: 'account', env: 'EMAIL' },
  review: { limit: 10, windowMs: 60 * minute, scope: 'account', env: 'REVIEW' },
  availability: { limit: 60, windowMs: minute, scope: 'ip', env: 'AVAILABILITY' },
  payhereNotify: { limit: 600, windowMs: minute, scope: 'ip', env: 'PAYHERE_NOTIFY' }
};

function positiveInteger(value, fallback, name, maximum = Number.MAX_SAFE_INTEGER) {
  if (value === undefined || value === '') return fallback;
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed <= 0 || parsed > maximum) {
    throw new Error(`${name} must be a positive integer${maximum === Number.MAX_SAFE_INTEGER ? '' : ` at most ${maximum}`}`);
  }
  return parsed;
}

function clientKey(req) {
  let ip = req.ip || req.socket?.remoteAddress || 'unknown';
  // Node often represents IPv4 peers using the IPv4-mapped IPv6 notation.
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (mapped && isIP(mapped[1]) === 4) ip = mapped[1];
  return ipKeyGenerator(ip, 56);
}
const accountKey = req => req.user?._id ? 'user:' + String(req.user._id) : 'ip:' + clientKey(req);
const loginKey = req => clientKey(req) + ':' + createHash('sha256')
  .update(typeof req.body?.username === 'string' ? req.body.username.trim() : '').digest('hex');

function configureTrustProxy(app, value) {
  const setting = String(value || '').trim();
  if (!setting || setting === 'false') { app.set('trust proxy', false); return; }
  const trusted = setting.split(',').map(item => item.trim()).filter(Boolean);
  if (!trusted.length || trusted.some(item => item === 'true' || /^\d+$/.test(item) || /\/0+$/.test(item))) {
    throw new Error('TRUST_PROXY must name trusted proxy IP addresses or subnets, not all proxies or a hop count');
  }
  app.set('trust proxy', trusted);
}

function createRateLimits({ env = process.env, overrides = {} } = {}) {
  const result = {};
  for (const [name, policy] of Object.entries(policies)) {
    const prefix = 'RATE_LIMIT_' + policy.env;
    const limit = positiveInteger(overrides[name]?.limit ?? env[prefix + '_MAX'], policy.limit, prefix + '_MAX');
    const windowMs = positiveInteger(overrides[name]?.windowMs ?? env[prefix + '_WINDOW_MS'], policy.windowMs, prefix + '_WINDOW_MS', 2147483647);
    const keyGenerator = policy.scope === 'login' ? loginKey : policy.scope === 'account' ? accountKey : clientKey;
    result[name] = rateLimit({
      windowMs, limit, keyGenerator, identifier: name, requestPropertyName: 'rateLimit',
      standardHeaders: 'draft-8', legacyHeaders: false,
      skipSuccessfulRequests: Boolean(policy.failuresOnly),
      skip: req => req.method === 'OPTIONS' || (name === 'writes' && !['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)),
      handler(req, res) {
        const resetTime = req.rateLimit?.resetTime?.getTime() || Date.now() + windowMs;
        const retryAfter = Math.max(1, Math.ceil((resetTime - Date.now()) / 1000));
        res.set('Retry-After', String(retryAfter));
        res.set('Cache-Control', 'no-store');
        req.log?.warn('Rate limit exceeded', { policy: name, limit, windowMs, retryAfter,
          userId: req.user?._id ? String(req.user._id) : undefined });
        res.status(429).json({ status: 'error', code: 'RATE_LIMITED',
          message: 'Too many requests. Please try again later.', retryAfter, requestId: req.requestId });
      }
    });
  }
  return result;
}

function limit(name) {
  return (req, res, next) => {
    const middleware = req.app.locals.rateLimits?.[name];
    if (!middleware) return next(new Error('Rate limiter is not initialized: ' + name));
    return middleware(req, res, next);
  };
}
const account = limit('account'), writes = limit('writes');
function authenticatedLimits(req, res, next) {
  account(req, res, error => error ? next(error) : writes(req, res, next));
}

module.exports = { createRateLimits, configureTrustProxy, limit, authenticatedLimits };
