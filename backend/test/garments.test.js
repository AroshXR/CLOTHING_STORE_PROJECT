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
