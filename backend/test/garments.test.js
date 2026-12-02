const { test } = require('node:test');
const assert = require('node:assert/strict');
const { garmentTypes, garmentPanels } = require('../config/garments');
const { defaultPrices } = require('../config/commerce');
const { priceCustomization } = require('../services/pricingService');
const Design = require('../models/ClothCustomizerModel');
const Prices = require('../models/CustomizerPricesModel');

const input = clothingType => ({
  clothingType, designVersion: 2, color: '#263238', trimColor: '#ffffff', size: 'L', quantity: 2,
  panelColors: Object.fromEntries(garmentPanels(clothingType).map(side => [side, '#263238'])),
  placedDesigns: [{ id: 1, layerId: 'art', side: 'back', preview: '/static/media/print1.jpg', mode: 'repeat', repeat: 4 }],
  lettering: [{ layerId: 'message', side: 'front', text: 'Made by me', color: '#ffffff' }]
});
test('all garment types retain customization and use server-owned prices', async () => {
  for (const type of garmentTypes) {
    const { design } = priceCustomization({ ...input(type), totalPrice: .01 }, { ...defaultPrices, basePrices: { ...defaultPrices.basePrices, [type]: 37 } });
    assert.equal(design.clothingType, type);
    assert.equal(design.totalPrice, 110);
    assert.equal(design.placedDesigns[0].side, 'back');
    assert.equal(design.lettering[0].text, 'Made by me');
    assert.deepEqual(Object.keys(design.panelColors), garmentPanels(type));
    const document = new Design({ ...design, userId: '507f1f77bcf86cd799439011' });
    await document.validate();
  }
});
test('older price records provide defaults for new types and preserve free garment prices', () => {
  const older = { ...defaultPrices, basePrices: { tshirt: 30 } };
  assert.equal(priceCustomization(input('hoodie'), older).unitPrice, 43);
  assert.equal(priceCustomization(input('cap'), { ...older, basePrices: { cap: 0 } }).unitPrice, 18);
  const prices = new Prices({ basePrices: { tshirt: 30 }, customUploadPrice: 25 });
  assert.equal(prices.basePrices.hoodie, 25);
});

test('all garment base prices retain required nonnegative price validation', async () => {
  for (const type of garmentTypes) {
    await new Prices({ basePrices: { [type]: 0 } }).validate();
    for (const value of [-1, null]) {
      await assert.rejects(new Prices({ basePrices: { [type]: value } }).validate(), error =>
        error.name === 'ValidationError' && Boolean(error.errors['basePrices.' + type]));
    }
  }
});
test('unknown garments and sleeve artwork on hats and shorts are rejected', () => {
  assert.throws(() => priceCustomization(input('unknown')), /Unsupported clothing type/);
  for (const type of ['cap', 'bucket-hat', 'shorts']) {
    const source = input(type); source.placedDesigns[0].side = 'leftSleeve';
    assert.throws(() => priceCustomization(source), /Invalid garment panel/);
  }
});

test('hoodie hood artwork and color survive saved design reloads and edits', async () => {
  const source = input('hoodie');
  source.panelColors.hood = '#880e4f';
  source.placedDesigns.push({ id: 2, layerId: 'hood-art', side: 'hood', preview: '/static/media/print2.jpg', mode: 'repeat', repeat: 5, rotation: 30, size: 60, position: { x: 17, y: -22 } });
  const { design } = priceCustomization(source);
  const stored = new Design({ ...design, userId: '507f1f77bcf86cd799439011' });
  await stored.validate();
  const reloaded = Design.hydrate(JSON.parse(JSON.stringify(stored)));
  const { design: edited } = priceCustomization({ ...reloaded.toObject(), nickname: 'Printed hood' });
  assert.equal(edited.panelColors.hood, '#880e4f');
  assert.deepEqual(edited.placedDesigns.find(layer => layer.side === 'hood'), {
    id: '2', name: defaultPrices.presetDesigns.find(preset => preset.id === 2).name,
    price: 20, preview: '/static/media/print2.jpg', mode: 'repeat', repeat: 5, rotation: 30,
    size: 60, position: { x: 17, y: -22 }, isCustomUpload: false, side: 'hood', layerId: 'hood-art'
  });
  assert.equal(edited.totalPrice, 126);
});

test('older hoodie designs retain the hood trim color until a separate hood color is chosen', () => {
  const source = input('hoodie');
  delete source.panelColors.hood;
  source.trimColor = '#880e4f';
  assert.equal(priceCustomization(source).design.panelColors.hood, '#880e4f');
  source.panelColors.hood = '#4db6ac';
  assert.equal(priceCustomization(source).design.panelColors.hood, '#4db6ac');
  delete source.panelColors.hood;
  delete source.trimColor;
  assert.equal(priceCustomization(source).design.panelColors.hood, source.color);
  source.trimColor = 'red';
  assert.throws(() => priceCustomization(source), /Choose a valid panel color/);
});

test('hood artwork and hood colors are rejected for every other garment, and hood text remains unsupported', () => {
  for (const type of garmentTypes.filter(type => type !== 'hoodie')) {
    const artwork = input(type); artwork.placedDesigns[0].side = 'hood';
    assert.throws(() => priceCustomization(artwork), /Invalid garment panel/);
    const colors = input(type); colors.panelColors.hood = '#880e4f';
    assert.throws(() => priceCustomization(colors), /Invalid panel colors/);
  }
  const text = input('hoodie'); text.lettering[0].side = 'hood';
  assert.throws(() => priceCustomization(text), /front or back/);
});

test('cap and bucket hat brim and band artwork retain their saved colors and placements', async () => {
  for (const type of ['cap', 'bucket-hat']) {
    const source = input(type);
    source.panelColors.brim = '#880e4f'; source.panelColors.band = '#4db6ac';
    source.placedDesigns.push(
      { id: 101, layerId: 'brim-art', side: 'brim', preview: '/artwork/patterns/tropical-canopy.svg', mode: 'repeat', repeat: 5, rotation: 30, size: 60, position: { x: 12, y: -23 } },
      { id: 201, layerId: 'band-art', side: 'band', preview: '/artwork/patterns/heritage-stripes.svg', mode: 'half-right', repeat: 4, rotation: -12, size: 70, position: { x: -17, y: 8 } }
    );
    const { design } = priceCustomization(source);
    const stored = new Design({ ...design, userId: '507f1f77bcf86cd799439011' });
    await stored.validate();
    const reloaded = Design.hydrate(JSON.parse(JSON.stringify(stored)));
    const { design: edited } = priceCustomization({ ...reloaded.toObject(), nickname: 'Printed hat details' });
    assert.equal(edited.panelColors.brim, '#880e4f'); assert.equal(edited.panelColors.band, '#4db6ac');
    assert.deepEqual(edited.placedDesigns.map(layer => layer.side), ['back', 'brim', 'band']);
    for (const side of ['brim', 'band']) {
      const expected = source.placedDesigns.find(layer => layer.side === side), layer = edited.placedDesigns.find(layer => layer.side === side);
      for (const key of ['layerId', 'side', 'preview', 'mode', 'repeat', 'rotation', 'size']) assert.equal(layer[key], expected[key]);
      assert.deepEqual(layer.position, expected.position);
      assert.equal(layer.price, 12);
    }
    assert.equal(edited.totalPrice, 134);
  }
});

test('older hats inherit brim and band color from trim until those colors are chosen separately', () => {
  for (const type of ['cap', 'bucket-hat']) {
    const source = input(type);
    delete source.panelColors.brim; delete source.panelColors.band;
    source.trimColor = '#880e4f';
    let design = priceCustomization(source).design;
    assert.equal(design.panelColors.brim, '#880e4f'); assert.equal(design.panelColors.band, '#880e4f');
    source.panelColors.brim = '#4db6ac';
    design = priceCustomization(source).design;
    assert.equal(design.panelColors.brim, '#4db6ac'); assert.equal(design.panelColors.band, '#880e4f');
    delete source.panelColors.brim; delete source.trimColor;
    design = priceCustomization(source).design;
    assert.equal(design.panelColors.brim, source.color); assert.equal(design.panelColors.band, source.color);
    source.trimColor = 'red';
    assert.throws(() => priceCustomization(source), /Choose a valid panel color/);
  }
});

test('brim and band panels are restricted to hats and do not permit text layers', () => {
  for (const side of ['brim', 'band']) {
    for (const type of garmentTypes.filter(type => !['cap', 'bucket-hat'].includes(type))) {
      const artwork = input(type); artwork.placedDesigns[0].side = side;
      assert.throws(() => priceCustomization(artwork), /Invalid garment panel/);
      const colors = input(type); colors.panelColors[side] = '#880e4f';
      assert.throws(() => priceCustomization(colors), /Invalid panel colors/);
    }
    for (const type of ['cap', 'bucket-hat']) {
      const text = input(type); text.lettering[0].side = side;
      assert.throws(() => priceCustomization(text), /front or back/);
    }
  }
});

test('shirt sleeve variants validate, survive model persistence, and use the shirt price', async () => {
  for (const sleeveLength of ['short', 'long']) {
    const { design } = priceCustomization({ ...input('shirt'), sleeveLength });
    assert.equal(design.sleeveLength, sleeveLength);
    assert.equal(design.totalPrice, 86);
    const document = new Design({ ...design, userId: '507f1f77bcf86cd799439011' });
    await document.validate();
    assert.equal(document.toObject().sleeveLength, sleeveLength);
  }
  assert.equal(priceCustomization(input('shirt')).design.sleeveLength, 'short');
  assert.throws(() => priceCustomization({ ...input('shirt'), sleeveLength: 'sleeveless' }), /Select short or long shirt sleeves/);
});

test('checkout keeps the sleeve choice in order and production snapshots', async () => {
  const { createCheckoutService } = require('../services/checkoutService');
  const id = digit => digit.repeat(24);
  const source = { _id: id('1'), userId: id('2'), inCart: true, ...input('shirt'), sleeveLength: 'long' };
  let production, orderSnapshot;
  const designQuery = () => ({ session: async () => [source], then: resolve => Promise.resolve([source]).then(resolve) });
  const models = {
    Design: { find: designQuery, updateOne: async () => ({ modifiedCount: 1 }) },
    Product: {}, Booking: {}, Outfit: {},
    Payment: { findOne: () => ({ select: async () => null }), create: async () => [{ _id: id('3') }] },
    Order: {
      create: async docs => { orderSnapshot = docs[0].itemSnapshot; return docs.map(doc => ({ ...doc, _id: id('4') })); },
      bulkWrite: async () => ({})
    },
    Production: { create: async docs => { production = docs[0]; return docs.map(doc => ({ ...doc, _id: id('5') })); } },
    History: { create: async () => [] }
  };
  const checkout = createCheckoutService({ models, transaction: work => work({}), getPrices: async () => defaultPrices });
  const request = { items: [{ kind: 'custom', id: source._id, quantity: 1 }], shippingMethod: 'standard' };
  const quote = await checkout.quote(source.userId, request);
  await checkout.checkout(source.userId, { ...request, expectedTotal: quote.total, deliveryDetails: { firstName: 'Test', lastName: 'Buyer', email: 'test@example.com', phone: '0771234567', address: '1 Test Road', city: 'Colombo', state: 'Western', zipCode: '00100', country: 'Sri Lanka' } }, 'sleeve-checkout-123456');
  assert.equal(orderSnapshot.design.sleeveLength, 'long');
  assert.equal(production.config.sleeveLength, 'long');
  assert.equal(production.design.designMeta.sleeveLength, 'long');
  const Production = require('../models/CustomOrder');
  const storedProduction = new Production(production);
  await storedProduction.validate();
  assert.equal(storedProduction.toObject().config.sleeveLength, 'long');
});
