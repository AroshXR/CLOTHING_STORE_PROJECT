const { test, describe, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');

const HttpError = require('../utils/HttpError');
const signToken = require('../utils/jwt');
const User = require('../models/User');
const {
  protect,
  optionalAuth,
  adminOnly,
  ownerOnly,
  selfOrAdmin,
  isAdmin,
} = require('../middleware/auth');
const upload = require('../middleware/multer');

function createRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

describe('HttpError', () => {
  test('sets statusCode, message, and Error prototype', () => {
    const err = new HttpError(403, 'Forbidden');
    assert.ok(err instanceof Error);
    assert.equal(err.statusCode, 403);
    assert.equal(err.message, 'Forbidden');
  });
});

describe('utils/jwt', () => {
  const originalSecret = process.env.JWT_SECRET;

  afterEach(() => {
    if (originalSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalSecret;
  });

  test('throws when JWT_SECRET is missing', () => {
    delete process.env.JWT_SECRET;
    assert.throws(() => signToken('507f1f77bcf86cd799439011'), /JWT_SECRET is required/);
  });

  test('signs an HS256 token containing string id and expiration', () => {
    process.env.JWT_SECRET = 'unit-test-jwt-secret';
    const token = signToken('507f1f77bcf86cd799439011');
    const decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
    assert.equal(decoded.id, '507f1f77bcf86cd799439011');
    assert.equal(typeof decoded.exp, 'number');
  });
});

describe('middleware/auth role guards', () => {
  test('isAdmin recognizes Admin type and admin role only', () => {
    assert.equal(isAdmin({ type: 'Admin', role: 'customer' }), true);
    assert.equal(isAdmin({ type: 'Customer', role: 'admin' }), true);
    assert.equal(isAdmin({ type: 'Customer', role: 'owner' }), false);
    assert.equal(isAdmin({ type: 'Applicant', role: 'customer' }), false);
    assert.equal(isAdmin(null), false);
  });

  test('adminOnly allows admin and rejects non-admin with 403', () => {
    let called = false;
    adminOnly({ user: { type: 'Admin' } }, createRes(), () => { called = true; });
    assert.equal(called, true);

    const res = createRes();
    let deniedNext = false;
    adminOnly({ user: { type: 'Customer', role: 'owner' } }, res, () => { deniedNext = true; });
    assert.equal(deniedNext, false);
    assert.equal(res.statusCode, 403);
  });

  test('ownerOnly allows owner and admin, rejects regular customer with 403', () => {
    let ownerNext = false;
    ownerOnly({ user: { type: 'Customer', role: 'owner' } }, createRes(), () => { ownerNext = true; });
    assert.equal(ownerNext, true);

    let adminNext = false;
    ownerOnly({ user: { type: 'Admin', role: 'customer' } }, createRes(), () => { adminNext = true; });
    assert.equal(adminNext, true);

    const res = createRes();
    ownerOnly({ user: { type: 'Customer', role: 'customer' } }, res, () => {});
    assert.equal(res.statusCode, 403);
  });

  test('selfOrAdmin allows own id or admin, rejects different user with 403', () => {
    let selfNext = false;
    selfOrAdmin({ user: { _id: 'abc', type: 'Customer' }, params: { id: 'abc' } }, createRes(), () => { selfNext = true; });
    assert.equal(selfNext, true);

    let adminNext = false;
    selfOrAdmin({ user: { _id: 'abc', type: 'Admin' }, params: { id: 'xyz' } }, createRes(), () => { adminNext = true; });
    assert.equal(adminNext, true);

    const res = createRes();
    selfOrAdmin({ user: { _id: 'abc', type: 'Customer' }, params: { id: 'xyz' } }, res, () => {});
    assert.equal(res.statusCode, 403);
  });
});

describe('middleware/auth protect and optionalAuth', () => {
  const originalSecret = process.env.JWT_SECRET;
  const originalFindById = User.findById;
  const validId = '507f1f77bcf86cd799439011';

  beforeEach(() => {
    process.env.JWT_SECRET = 'unit-test-jwt-secret';
  });

  afterEach(() => {
    User.findById = originalFindById;
    if (originalSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalSecret;
  });

  test('protect returns 401 when Authorization header is missing', async () => {
    const res = createRes();
    await protect({ headers: {} }, res, () => {});
    assert.equal(res.statusCode, 401);
  });

  test('protect passes 503 HttpError to next when JWT_SECRET is unset', async () => {
    delete process.env.JWT_SECRET;
    let passedErr = null;
    await protect({ headers: { authorization: 'Bearer some.token.here' } }, createRes(), (err) => { passedErr = err; });
    assert.ok(passedErr instanceof HttpError);
    assert.equal(passedErr.statusCode, 503);
  });

  test('protect returns 401 for tampered token or non-ObjectId subject', async () => {
    const res1 = createRes();
    await protect({ headers: { authorization: 'Bearer invalid.jwt.token' } }, res1, () => {});
    assert.equal(res1.statusCode, 401);

    const badSubToken = jwt.sign({ id: 'not-an-object-id' }, process.env.JWT_SECRET, { algorithm: 'HS256' });
    const res2 = createRes();
    await protect({ headers: { authorization: `Bearer ${badSubToken}` } }, res2, () => {});
    assert.equal(res2.statusCode, 401);
  });

  test('protect attaches req.user and calls next for valid token and active user', async () => {
    const mockUser = { _id: validId, type: 'Customer', role: 'customer', email: 'u@example.com' };
    User.findById = () => ({ select: () => ({ lean: async () => mockUser }) });

    const req = { headers: { authorization: `Bearer ${signToken(validId)}` } };
    let nextCalled = false;
    await protect(req, createRes(), () => { nextCalled = true; });
    assert.equal(nextCalled, true);
    assert.deepEqual(req.user, mockUser);
  });

  test('protect rejects unsupported legacy account types with 401', async () => {
    const legacyUser = { _id: validId, type: 'Tailor', role: 'customer' };
    User.findById = () => ({ select: () => ({ lean: async () => legacyUser }) });

    const res = createRes();
    await protect({ headers: { authorization: `Bearer ${signToken(validId)}` } }, res, () => {});
    assert.equal(res.statusCode, 401);
  });

  test('optionalAuth proceeds without req.user on missing or expired token, attaches user when valid', async () => {
    const req1 = { headers: {} };
    let next1 = false;
    await optionalAuth(req1, createRes(), () => { next1 = true; });
    assert.equal(next1, true);
    assert.equal(req1.user, undefined);

    const req2 = { headers: { authorization: 'Bearer invalid.token' } };
    let next2 = false;
    await optionalAuth(req2, createRes(), () => { next2 = true; });
    assert.equal(next2, true);
    assert.equal(req2.user, undefined);

    const mockUser = { _id: validId, type: 'Admin', role: 'admin' };
    User.findById = () => ({ select: () => ({ lean: async () => mockUser }) });
    const req3 = { headers: { authorization: `Bearer ${signToken(validId)}` } };
    let next3 = false;
    await optionalAuth(req3, createRes(), () => { next3 = true; });
    assert.equal(next3, true);
    assert.deepEqual(req3.user, mockUser);
  });
});

describe('middleware/multer fileFilter', () => {
  const runFilter = (fieldname, mimetype) =>
    new Promise((resolve) => {
      upload.fileFilter({}, { fieldname, mimetype }, (err, allowed) => resolve({ err, allowed }));
    });

  test('accepts standard image MIME types and rejects SVG/HTML/PDF on image fields', async () => {
    assert.deepEqual(await runFilter('image', 'image/png'), { err: null, allowed: true });
    assert.deepEqual(await runFilter('image', 'image/webp'), { err: null, allowed: true });

    const svgRes = await runFilter('image', 'image/svg+xml');
    assert.equal(svgRes.allowed, false);
    assert.ok(svgRes.err instanceof HttpError);
    assert.equal(svgRes.err.statusCode, 400);

    const pdfOnImage = await runFilter('image', 'application/pdf');
    assert.equal(pdfOnImage.allowed, false);
  });

  test('accepts PDF/DOC/DOCX on document field and rejects executable/HTML MIME types', async () => {
    assert.deepEqual(await runFilter('document', 'application/pdf'), { err: null, allowed: true });
    assert.deepEqual(
      await runFilter('document', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'),
      { err: null, allowed: true }
    );

    const htmlRes = await runFilter('document', 'text/html');
    assert.equal(htmlRes.allowed, false);
    assert.ok(htmlRes.err instanceof HttpError);
    assert.equal(htmlRes.err.statusCode, 400);
  });
});
