const { test, before, after, beforeEach, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const userRoutes = require('../routes/UserRoutes');
const auth = require('../controllers/AuthController');
process.env.JWT_SECRET = 'theme-preferences-isolated-test-secret';
const first = '111111111111111111111111', second = '222222222222222222222222';
const password = bcrypt.hashSync('PreviewPass1', 4);
let server, base, people, writes;
before(async () => {
  const app = express(); app.use(express.json()); app.use('/users', userRoutes);
  app.post('/login', (req,res,next) => auth.login(req,res).catch(next));
  app.use((error,req,res,next) => res.status(error.status || 500).json({ message: error.message }));
  server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
  base = 'http://127.0.0.1:' + server.address().port;
});
after(() => new Promise(resolve => server.close(resolve)));
beforeEach(() => {
  people = new Map([first, second].map((id,index) => [id, { _id: id, username: 'preview-' + index, email: `preview-${index}@example.test`, address: 'Test address', password, type: 'Customer', role: 'customer', theme: 'light' }]));
  writes = [];
  mock.method(User, 'findById', id => ({ select: () => ({ lean: async () => people.has(String(id)) ? { ...people.get(String(id)) } : null }) }));
  mock.method(User, 'findOne', async filter => [...people.values()].find(user => user.username === filter.username && user.type === filter.type));
  mock.method(User, 'findByIdAndUpdate', (id,update,options) => ({ select: async () => {
    writes.push({ id: String(id), update, options }); const user = people.get(String(id));
    if (!user) return null; Object.assign(user, update.$set); return { theme: user.theme };
  } }));
});
afterEach(() => mock.restoreAll());
async function request(path, { id = first, method = 'GET', body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (id) headers.Authorization = 'Bearer ' + jwt.sign({ id }, process.env.JWT_SECRET);
  const response = await fetch(base + path, { method, headers, body: body && JSON.stringify(body) });
  return { status: response.status, data: await response.json() };
}

test('theme is saved only to the signed-in account and is restored by profile and login responses', async () => {
  const saved = await request('/users/me/preferences', { method: 'PATCH', body: { theme: 'dark', userId: second, role: 'admin', password: 'ignored' } });
  assert.equal(saved.status, 200); assert.deepEqual(saved.data.preferences, { theme: 'dark' });
  assert.deepEqual(writes[0], { id: first, update: { $set: { theme: 'dark' } }, options: { new: true, runValidators: true } });
  assert.equal(people.get(second).theme, 'light'); assert.equal(people.get(first).role, 'customer');
  const profile = await request('/users/me'); assert.equal(profile.data.user.theme, 'dark'); assert.equal(profile.data.user.password, undefined);
  const login = await request('/login', { method: 'POST', id: null, body: { username: 'preview-0', password: 'PreviewPass1', type: 'Customer' } });
  assert.equal(login.data.data.user.theme, 'dark'); assert.equal(login.data.data.user.password, undefined);
});

test('preference changes require authentication and reject unsupported themes', async () => {
  assert.equal((await request('/users/me/preferences', { id: null, method: 'PATCH', body: { theme: 'dark' } })).status, 401);
  for (const theme of [null, 'system', true, {}, undefined]) assert.equal((await request('/users/me/preferences', { method: 'PATCH', body: { theme } })).status, 400);
  assert.equal(writes.length, 0);
});

test('existing accounts without a preference sign in with Light and the schema validates new preferences', async () => {
  delete people.get(first).theme;
  const result = await request('/login', { id: null, method: 'POST', body: { username: 'preview-0', password: 'PreviewPass1', type: 'Customer' } });
  assert.equal(result.data.data.user.theme, 'light');
  assert.equal(new User({}).theme, 'light');
  const invalid = new User({ ...people.get(first), theme: 'system' });
  await assert.rejects(invalid.validate(), /theme/);
});
