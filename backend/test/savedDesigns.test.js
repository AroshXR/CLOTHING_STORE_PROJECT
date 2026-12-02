const { test, beforeEach, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const Design = require('../models/ClothCustomizerModel');
const pricing = require('../services/pricingService');
const { defaultPrices } = require('../config/commerce');
const controller = require('../controllers/ClothCustomizerController');
const owner = '111111111111111111111111', other = '222222222222222222222222';
const input = () => ({ clothingType: 'shirt', sleeveLength: 'long', designVersion: 2, nickname: 'Evening shirt', color: '#880e4f', trimColor: '#ffffff',
  panelColors: { front: '#880e4f', back: '#880e4f', leftSleeve: '#880e4f', rightSleeve: '#880e4f' },
  placedDesigns: [], lettering: [{ layerId: 'message', side: 'back', text: 'Keep creating', color: '#ffffff' }], size: 'XL', quantity: 3 });
let records;
function response() { return { statusCode: 200, status(value) { this.statusCode = value; return this; }, json(value) { this.body = value; return this; } }; }
const request = (body = {}, userId = owner, id) => ({ body, user: { _id: userId }, params: { id }, query: {} });
const owned = filter => records.find(record => String(record._id) === String(filter._id) && String(record.userId) === String(filter.userId));
beforeEach(() => {
  records = [];
  mock.method(pricing, 'getPrices', async () => defaultPrices);
  mock.method(Design, 'create', async source => { const document = new Design(source); await document.validate(); records.push(document); return document; });
  mock.method(Design, 'findOne', async filter => owned(filter) || null);
  mock.method(Design, 'findOneAndUpdate', async (filter, update) => {
    const record = owned(filter); if (!record) return null;
    Object.assign(record, update.$set); record.revision += update.$inc.revision; await record.validate(); return record;
  });
  mock.method(Design, 'findOneAndDelete', async filter => {
    const record = owned(filter); if (!record) return null;
    records = records.filter(item => item !== record); return record;
  });
  mock.method(Design, 'find', filter => ({ sort() { return this; }, async lean() {
    return records.filter(record => String(record.userId) === String(filter.userId) && (filter.inCart === false ? !record.inCart : filter.inCart ? record.inCart : true));
  } }));
});
afterEach(() => mock.restoreAll());

test('draft create, list, edit and delete retain the garment configuration without adding it to cart', async () => {
  const created = response();
  await controller.addClothCustomizer(request({ ...input(), inCart: false, userId: other, totalPrice: .01 }), created);
  assert.equal(created.statusCode, 201); const design = created.body.data, id = String(design._id);
  assert.equal(String(design.userId), owner); assert.equal(design.inCart, false);
  assert.notEqual(design.totalPrice, .01); assert.equal(design.sleeveLength, 'long'); assert.equal(design.lettering[0].text, 'Keep creating');
  const cart = response(); await controller.getAllClothCustomizers(request(), cart); assert.equal(cart.body.data.length, 0);
  const listRequest = request(); listRequest.query.scope = 'all';
  const list = response(); await controller.getAllClothCustomizers(listRequest, list); assert.equal(list.body.data.length, 1);
  const reopened = response(); await controller.getClothCustomizerById(request({}, owner, id), reopened);
  assert.equal(reopened.body.data.nickname, 'Evening shirt');
  const edited = response(); await controller.updateClothCustomizer(request({ nickname: 'Updated shirt', quantity: 2, inCart: false }, owner, id), edited);
  assert.equal(edited.body.data.inCart, false); assert.equal(edited.body.data.nickname, 'Updated shirt');
  assert.equal(edited.body.data.quantity, 2); assert.equal(edited.body.data.sleeveLength, 'long'); assert.equal(edited.body.data.panelColors.back, '#880e4f');
  const removed = response(); await controller.deleteClothCustomizer(request({}, owner, id), removed);
  assert.equal(removed.body.status, 'ok'); assert.equal(records.length, 0);
});

test('drafts can be added to cart and existing cart saves remain backward compatible', async () => {
  const created = response(); await controller.addClothCustomizer(request({ ...input(), inCart: false }), created);
  const edited = response(); await controller.updateClothCustomizer(request({ inCart: true }, owner, String(created.body.data._id)), edited);
  assert.equal(edited.body.data.inCart, true);
  const cart = response(); await controller.addClothCustomizer(request(input()), cart); assert.equal(cart.body.data.inCart, true);
});

test('another account cannot list, reopen, edit or delete the saved draft', async () => {
  const created = response(); await controller.addClothCustomizer(request({ ...input(), inCart: false }), created);
  const id = String(created.body.data._id), listRequest = request({}, other); listRequest.query.scope = 'all';
  const list = response(); await controller.getAllClothCustomizers(listRequest, list); assert.equal(list.body.data.length, 0);
  for (const action of ['getClothCustomizerById', 'updateClothCustomizer', 'deleteClothCustomizer']) {
    await assert.rejects(() => controller[action](request({ nickname: 'Other account' }, other, id), response()), error => error.status === 404 || error.statusCode === 404);
  }
  assert.equal(records.length, 1); assert.equal(records[0].nickname, 'Evening shirt');
});
