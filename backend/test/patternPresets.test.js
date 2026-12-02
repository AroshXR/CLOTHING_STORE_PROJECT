const { test } = require('node:test');
const assert = require('node:assert/strict');
const { defaultPrices } = require('../config/commerce');
const { patternPresets, withPatternPresets } = require('../config/patternPresets');
const { getPrices, priceCustomization } = require('../services/pricingService');
const Prices = require('../models/CustomizerPricesModel');
const Design = require('../models/ClothCustomizerModel');
const controller = require('../controllers/CustomizerPricesController');

const olderPrices = () => ({ ...defaultPrices, presetDesigns: defaultPrices.presetDesigns.filter(preset => preset.id < 100).map(preset => ({ ...preset })) });
const input = (id = 101, preview = '/artwork/patterns/tropical-canopy.svg') => ({
  clothingType: 'shirt', sleeveLength: 'short', designVersion: 2, color: '#ffffff', trimColor: '#ffffff',
  size: 'M', quantity: 1, panelColors: {}, lettering: [],
  placedDesigns: [{ id, preview, layerId: 'pattern', side: 'back', price: .01, name: 'Untrusted client name', mode: 'repeat', repeat: 4, rotation: 25, position: { x: 12, y: -8 } }]
});
const response = () => ({ code: null, payload: null, status(code) { this.code = code; return this; }, json(payload) { this.payload = payload; return this; } });

test('old pricing configurations gain the shipped pattern catalog without losing admin settings or mutating the source', () => {
  const source = olderPrices();
  source.presetDesigns.push({ id: 101, name: 'Free canopy', price: 0, isActive: false, preview: 'old-preview' });
  const before = JSON.stringify(source), merged = withPatternPresets(source);
  assert.equal(JSON.stringify(source), before);
  assert.equal(merged.presetDesigns.length, 30);
  assert.equal(new Set(merged.presetDesigns.map(preset => preset.id)).size, 30);
  const canopy = merged.presetDesigns.find(preset => preset.id === 101);
  assert.equal(canopy.name, 'Free canopy'); assert.equal(canopy.price, 0); assert.equal(canopy.isActive, false);
  assert.equal(canopy.preview, '/artwork/patterns/tropical-canopy.svg');
  assert.equal(canopy.category, 'tropical'); assert.equal(canopy.mode, 'repeat'); assert.equal(canopy.repeat, 3);
  assert.equal(merged.presetDesigns.filter(preset => preset.category === 'stripes').length, 12);
  assert.equal(withPatternPresets(merged).presetDesigns.length, 30);
});

test('server repricing accepts every exact bundled path from older records and uses server-owned prices', async () => {
  for (const preset of patternPresets) {
    const { design, unitPrice } = priceCustomization(input(preset.id, preset.preview), olderPrices());
    assert.equal(unitPrice, 37);
    assert.equal(design.placedDesigns[0].name, preset.name);
    assert.equal(design.placedDesigns[0].preview, preset.preview);
    assert.equal(design.placedDesigns[0].price, 12);
  }
  const source = olderPrices();
  source.presetDesigns.push({ id: 101, name: 'Configured canopy', price: 0, preview: 'unused', isActive: true });
  const { design } = priceCustomization(input(), source);
  assert.equal(design.totalPrice, 25);
  assert.equal(design.placedDesigns[0].name, 'Configured canopy');
  const saved = new Design({ ...design, userId: '507f1f77bcf86cd799439011' });
  await saved.validate();
  const restored = Design.hydrate(JSON.parse(JSON.stringify(saved)));
  const layer = restored.toObject().placedDesigns[0];
  assert.equal(layer.preview, '/artwork/patterns/tropical-canopy.svg');
  assert.equal(layer.mode, 'repeat'); assert.equal(layer.repeat, 4); assert.equal(layer.rotation, 25);
  assert.deepEqual(layer.position, { x: 12, y: -8 });
  source.presetDesigns[6].isActive = false;
  assert.throws(() => priceCustomization(input(), source), /available preset/);
});

test('SVG artwork is restricted to its exact shipped preset ID and path', () => {
  for (const [id, preview] of [
    [101, '/artwork/patterns/aqua-palms.svg'], [101, '/assets/untrusted.svg'],
    [101, '/artwork/patterns/missing.svg'], [1, '/artwork/patterns/tropical-canopy.svg'],
    [999, '/artwork/patterns/tropical-canopy.svg']
  ]) assert.throws(() => priceCustomization(input(id, preview)), /preset artwork|available preset/);
  const custom = olderPrices();
  custom.presetDesigns.push({ id: 999, name: 'Untrusted SVG', price: 12, preview: '/assets/untrusted.svg', isActive: true });
  assert.throws(() => priceCustomization(input(999, '/assets/untrusted.svg'), custom), /Invalid preset artwork/);
  const uploaded = input(); uploaded.placedDesigns[0].isCustomUpload = true;
  assert.throws(() => priceCustomization(uploaded), /image uploader/);
  assert.throws(() => priceCustomization(input(101, 'data:image/svg+xml,<svg/>')), /Invalid artwork URL/);
  assert.equal(priceCustomization(input(1, '/assets/print-1.hash.jpg')).design.placedDesigns[0].id, '1');
});

test('price reads expose missing patterns without writing an old record or initializing a database document', async t => {
  const older = new Prices(olderPrices());
  let saves = 0;
  t.mock.method(Prices.prototype, 'save', async function () { saves++; return this; });
  let source = older;
  t.mock.method(Prices, 'findOne', () => ({ sort: () => Promise.resolve(source) }));
  const existing = response(); await controller.getCustomizerPrices({}, existing);
  assert.equal(existing.code, 200); assert.equal(existing.payload.data.presetDesigns.length, 30);
  assert.equal(older.presetDesigns.length, 6);
  source = null;
  const empty = response(); await controller.getCustomizerPrices({}, empty);
  assert.equal(empty.code, 200); assert.equal(empty.payload.data.presetDesigns.length, 30);
  assert.equal(saves, 0);
});

test('checkout price loading merges older records and preserves configured disabled patterns', async t => {
  const source = olderPrices();
  source.presetDesigns.push({ id: 201, name: 'Heritage Stripes', price: 7, isActive: false });
  const session = {}, query = { sort() { return this; }, lean() { return this; }, session(value) { this.activeSession = value; return this; }, then(resolve, reject) { return Promise.resolve(source).then(resolve, reject); } };
  t.mock.method(Prices, 'findOne', () => query);
  const prices = await getPrices(session);
  assert.equal(query.activeSession, session);
  assert.equal(prices.presetDesigns.length, 30);
  assert.equal(prices.presetDesigns.find(preset => preset.id === 201).price, 7);
  assert.throws(() => priceCustomization(input(201, '/artwork/patterns/heritage-stripes.svg'), prices), /available preset/);
});

test('admin edits preserve pattern metadata and deleting a bundled pattern remains disabled after merging', async t => {
  const stored = new Prices(olderPrices());
  t.mock.method(Prices, 'findOne', () => ({ sort: () => Promise.resolve(stored) }));
  t.mock.method(Prices.prototype, 'save', async function () { await this.validate(); return this; });
  const req = { user: { _id: '507f1f77bcf86cd799439011' }, params: { designId: '101' }, body: { name: 'My canopy', price: 5, preview: '/assets/wrong.svg', category: 'original', mode: 'graphic' } };
  const edited = response(); await controller.updatePresetDesign(req, edited);
  assert.equal(edited.code, 200);
  const preset = edited.payload.data.presetDesigns.find(item => item.id === 101);
  assert.equal(preset.price, 5); assert.equal(preset.name, 'My canopy');
  assert.equal(preset.preview, '/artwork/patterns/tropical-canopy.svg');
  assert.equal(preset.category, 'tropical'); assert.equal(preset.mode, 'repeat');
  const deleted = response(); await controller.deletePresetDesign(req, deleted);
  assert.equal(deleted.code, 200);
  assert.equal(withPatternPresets(stored).presetDesigns.find(item => item.id === 101).isActive, false);
});
