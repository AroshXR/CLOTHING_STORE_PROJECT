const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const express = require('express');
const { createLogger } = require('../utils/logger');
const requestLogger = require('../middleware/requestLogger');
const errorHandler = require('../middleware/errorHandler');

const temporaryRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'backend-logging-'));
after(() => {
  assert.equal(path.dirname(temporaryRoot), path.resolve(os.tmpdir()));
  assert.ok(path.basename(temporaryRoot).startsWith('backend-logging-'));
  fs.rmSync(temporaryRoot, { recursive: true, force: true });
});
const directoryFor = name => path.join(temporaryRoot, name);
const records = (directory, filename = 'application.log') => fs.readFileSync(path.join(directory, filename), 'utf8').trim().split('\n').filter(Boolean).map(line => JSON.parse(line));
const fileLogger = (directory, options = {}) => createLogger({ directory, files: true, console: false, ...options });

async function withServer(app, work) {
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  try { await work(`http://127.0.0.1:${server.address().port}`); }
  finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
}

test('persists structured errors, stack traces and causes while filtering sensitive data', () => {
  const directory = directoryFor('redaction');
  const logger = fileLogger(directory).child({ component: 'test-service' });
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'logging-test-secret-value';
  try {
    const error = new Error('Provider failed for mongodb+srv://admin:password@db.example.test/store and person@example.test',
      { cause: new Error('Bearer abc.def.ghi logging-test-secret-value') });
    error.body = { password: 'must-never-copy-error-input' };
    const details = { error, password: 'plain-password', authorization: 'Bearer token',
      nested: { api_key: 'private-api-key', smtp_pass: 'smtp-password' }, body: { secret: 'private-payload' }, count: 2n };
    details.self = details;
    logger.debug('Suppressed debug entry');
    logger.error('Checkout failed', details);
  } finally {
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  }
  const [entry] = records(directory);
  assert.equal(records(directory).length, 1);
  assert.equal(entry.level, 'error');
  assert.equal(entry.component, 'test-service');
  assert.match(entry.timestamp, /^\d{4}-\d{2}-\d{2}T/);
  assert.match(entry.error.stack, /logging.test.js/);
  assert.match(entry.error.cause.stack, /logging.test.js/);
  assert.equal(entry.count, '2');
  assert.equal(entry.self.self, '[CIRCULAR]');
  assert.equal(entry.password, '[REDACTED]');
  assert.equal(entry.nested.api_key, '[REDACTED]');
  assert.equal(entry.nested.smtp_pass, '[REDACTED]');
  const output = fs.readFileSync(path.join(directory, 'application.log'), 'utf8');
  for (const secret of ['plain-password', 'private-api-key', 'smtp-password', 'private-payload', 'logging-test-secret-value', 'abc.def.ghi', 'person@example.test', 'admin:password', 'must-never-copy-error-input']) assert.ok(!output.includes(secret), secret);
  assert.deepEqual(records(directory, 'error.log'), [entry]);
});

test('rotates application and error logs and removes the oldest backups', () => {
  const directory = directoryFor('rotation');
  const logger = fileLogger(directory, { maxBytes: 600, maxFiles: 2 });
  for (let index = 0; index < 25; index++) logger.error(`Diagnostic ${index}`, { detail: 'x'.repeat(100) });
  for (const filename of ['application.log', 'error.log']) {
    const files = fs.readdirSync(directory).filter(name => name === filename || name.startsWith(filename + '.'));
    assert.deepEqual(files.sort(), [filename, `${filename}.1`, `${filename}.2`].sort());
    for (const file of files) {
      assert.ok(fs.statSync(path.join(directory, file)).size <= 600);
      assert.ok(records(directory, file).length > 0);
    }
    assert.equal(records(directory, filename).at(-1).message, 'Diagnostic 24');
    assert.ok(!files.flatMap(file => records(directory, file)).some(entry => entry.message === 'Diagnostic 0'));
  }
  const restarted = fileLogger(directory, { maxBytes: 600, maxFiles: 1 });
  restarted.error('Persisted after restart');
  assert.equal(records(directory).at(-1).message, 'Persisted after restart');
  assert.ok(records(directory).some(entry => entry.message === 'Diagnostic 24'));
  for (let index = 0; index < 5; index++) restarted.error(`New diagnostic ${index}`, { detail: 'x'.repeat(100) });
  assert.deepEqual(fs.readdirSync(directory).sort(), ['application.log', 'application.log.1', 'error.log', 'error.log.1']);
});

test('falls back to stderr for every event when log storage cannot be written', t => {
  const directory = directoryFor('unwritable');
  fs.writeFileSync(directory, 'a file cannot also be a log directory');
  const output = [];
  const mock = t.mock.method(process.stderr, 'write', line => { output.push(String(line)); return true; });
  try {
    const logger = fileLogger(directory);
    assert.doesNotThrow(() => { logger.error('First diagnostic'); logger.error('Second diagnostic'); });
  } finally { mock.mock.restore(); }
  assert.ok(output.some(line => line.includes('Log file write failed')));
  assert.ok(output.some(line => line.includes('First diagnostic')));
  assert.ok(output.some(line => line.includes('Second diagnostic')));
});

test('keeps concurrent request IDs separate across async controller and completion logs', async () => {
  const directory = directoryFor('requests');
  const logger = fileLogger(directory);
  const app = express();
  app.use(requestLogger(logger));
  app.get('/work/:id', async (req, res) => {
    await new Promise(resolve => setTimeout(resolve, req.params.id === 'first' ? 15 : 5));
    logger.info('Controller work', { itemId: req.params.id });
    req.user = { _id: req.params.id };
    res.json({ requestId: req.requestId });
  });
  await withServer(app, async base => {
    const responses = await Promise.all(['first', 'second'].map(id => fetch(`${base}/work/${id}?token=private-query`, {
      headers: { Authorization: 'Bearer private-header', 'X-Request-ID': 'untrusted-client-id' }
    })));
    const ids = responses.map(response => response.headers.get('x-request-id'));
    assert.equal(new Set(ids).size, 2);
    assert.ok(!ids.includes('untrusted-client-id'));
    for (let index = 0; index < responses.length; index++) assert.equal((await responses[index].json()).requestId, ids[index]);
    const all = records(directory);
    for (const [index, itemId] of ['first', 'second'].entries()) {
      const related = all.filter(entry => entry.requestId === ids[index]);
      assert.equal(related.length, 2);
      assert.ok(related.every(entry => entry.path === `/work/${itemId}`));
      assert.equal(related[0].itemId, itemId);
      assert.equal(related[1].statusCode, 200);
      assert.equal(related[1].userId, itemId);
      assert.ok(related[1].durationMs >= 0);
    }
    assert.ok(!JSON.stringify(all).includes('private-query'));
    assert.ok(!JSON.stringify(all).includes('private-header'));
  });
});

test('records unexpected errors, safe responses, direct failures and aborted requests', async () => {
  const directory = directoryFor('failures');
  const logger = fileLogger(directory);
  const app = express();
  app.use(requestLogger(logger));
  app.get('/throw', async () => { throw new Error('Unexpected database failure'); });
  app.get('/direct', (_req, res) => res.sendStatus(503));
  app.get('/abort', (_req, res) => res.destroy());
  app.use(errorHandler);
  await withServer(app, async base => {
    const response = await fetch(base + '/throw');
    assert.equal(response.status, 500);
    assert.deepEqual(await response.json(), { status: 'error', message: 'Internal server error', requestId: response.headers.get('x-request-id') });
    assert.equal((await fetch(base + '/direct')).status, 503);
    await assert.rejects(fetch(base + '/abort', { signal: AbortSignal.timeout(1000) }));
  });
  const all = records(directory);
  const thrown = all.find(entry => entry.message === 'HTTP request failed');
  assert.equal(thrown.error.message, 'Unexpected database failure');
  assert.match(thrown.error.stack, /logging.test.js/);
  assert.ok(all.some(entry => entry.path === '/direct' && entry.level === 'error' && entry.statusCode === 503));
  assert.equal(all.filter(entry => entry.path === '/abort').length, 1);
  assert.ok(all.some(entry => entry.path === '/abort' && entry.aborted && entry.level === 'warn'));
});

test('application logs malformed JSON, CORS failures and unknown routes before reaching controllers', async () => {
  const directory = directoryFor('early-errors');
  const app = require('../createApp')({ logger: fileLogger(directory) });
  await withServer(app, async base => {
    const malformed = await fetch(base + '/login', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:3000' }, body: '{"password":"private-malformed-password",' });
    assert.equal(malformed.status, 400);
    assert.equal((await malformed.json()).message, 'Invalid JSON request body');
    assert.ok(malformed.headers.get('access-control-expose-headers').split(',').includes('X-Request-ID'));
    assert.equal((await fetch(base + '/login', { headers: { Origin: 'https://untrusted.example.test' } })).status, 403);
    assert.equal((await fetch(base + '/missing-route')).status, 404);
  });
  const all = records(directory);
  const parse = all.find(entry => entry.error?.message === 'Invalid JSON request body');
  assert.match(parse.error.stack, /\s+at /);
  assert.ok(!JSON.stringify(all).includes('private-malformed-password'));
  for (const status of [400, 403, 404]) assert.ok(all.some(entry => entry.statusCode === status && entry.message === 'HTTP request completed'));
});

test('startup failures persist the cause and exit with a failure status without connecting to a database', () => {
  const directory = directoryFor('startup');
  const child = spawnSync(process.execPath, ['app.js'], { cwd: path.resolve(__dirname, '..'),
    env: { ...process.env, MONGODB_URI: '', JWT_SECRET: '', LOG_DIR: directory, LOG_TO_FILE: 'true', LOG_CONSOLE: 'false' }, encoding: 'utf8', timeout: 15000 });
  assert.equal(child.error, undefined);
  assert.equal(child.status, 1, child.stderr);
  const failure = records(directory, 'error.log').find(entry => entry.message === 'Backend startup failed');
  assert.equal(failure.level, 'fatal');
  assert.match(failure.error.message, /MONGODB_URI and JWT_SECRET must be configured/);
  assert.match(failure.error.stack, /app.js/);
});

test('real controller catches keep stack traces and do not log a failed email as sent', () => {
  const directory = directoryFor('controllers');
  const script = `
    const express = require('express');
    const MaterialInventory = require('./models/MaterialInventoryModel');
    require('./services/emailService').sendLowStockAlert = async () => ({ success: false, error: 'SMTP unavailable' });
    const controller = require('./controllers/InventoryController');
    MaterialInventory.find = () => { throw new Error('Inventory database unavailable'); };
    MaterialInventory.findById = async () => ({ _id: 'inventory-test-id', quantity: 20, status: 'available',
      async save() { this.status = 'low_stock'; return this; } });
    const app = express();
    app.use(require('./middleware/requestLogger')());
    app.use(express.json());
    app.get('/inventory', controller.getAllInventoryItems);
    app.patch('/inventory/:id', controller.updateItemQuantity);
    const server = app.listen(0, '127.0.0.1', async () => {
      try {
        const base = 'http://127.0.0.1:' + server.address().port;
        const failed = await fetch(base + '/inventory');
        await failed.json();
        const updated = await fetch(base + '/inventory/inventory-test-id', { method: 'PATCH',
          headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ quantity: 2 }) });
        await updated.json();
        process.stdout.write(JSON.stringify({ status: failed.status, requestId: failed.headers.get('x-request-id'), updated: updated.status }));
      } catch (error) { process.stderr.write(error.stack); process.exitCode = 1; }
      finally { server.closeAllConnections(); server.close(); }
    });
  `;
  const child = spawnSync(process.execPath, ['-e', script], { cwd: path.resolve(__dirname, '..'),
    env: { ...process.env, LOG_DIR: directory, LOG_TO_FILE: 'true', LOG_CONSOLE: 'false', LOG_LEVEL: 'info' }, encoding: 'utf8', timeout: 15000 });
  assert.equal(child.error, undefined);
  assert.equal(child.status, 0, child.stderr);
  const response = JSON.parse(child.stdout);
  assert.equal(response.status, 500);
  assert.equal(response.updated, 200);
  const all = records(directory);
  const caught = all.find(entry => entry.message === 'Error fetching inventory items');
  assert.equal(caught.requestId, response.requestId);
  assert.equal(caught.component, 'InventoryController');
  assert.match(caught.error.stack, /Inventory database unavailable/);
  assert.ok(all.some(entry => entry.message === 'Low stock alert was not sent' && entry.reason === 'SMTP unavailable'));
  assert.ok(!all.some(entry => entry.message === 'Low stock alert sent'));
});
