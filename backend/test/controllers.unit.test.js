const { test, describe, afterEach } = require('node:test');
const assert = require('node:assert/strict');

const CustomizerPrices = require('../models/CustomizerPricesModel');
const Job = require('../models/JobModel');
const Applicant = require('../models/ApplicantModel');
const User = require('../models/User');
const MaterialInventory = require('../models/MaterialInventoryModel');
const { defaultPrices } = require('../config/commerce');

const { getCustomizerPrices } = require('../controllers/CustomizerPricesController');
const { getAllJobs } = require('../controllers/JobController');
const { getAllApplicants } = require('../controllers/ApplicantController');
const { addUsers, updateCurrentUser, createNotification } = require('../controllers/UserController');
const { importCSV } = require('../controllers/InventoryController');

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

describe('CustomizerPricesController.getCustomizerPrices (L3)', () => {
  const originalFindOne = CustomizerPrices.findOne;
  const originalCreate = CustomizerPrices.create;

  afterEach(() => {
    CustomizerPrices.findOne = originalFindOne;
    CustomizerPrices.create = originalCreate;
  });

  test('returns defaultPrices without writing to DB when no document exists', async () => {
    let writeCalled = false;
    CustomizerPrices.findOne = () => ({ sort: () => ({ lean: async () => null }) });
    CustomizerPrices.create = async () => { writeCalled = true; };

    const res = createRes();
    await getCustomizerPrices({}, res);

    assert.equal(res.statusCode, 200);
    assert.equal(writeCalled, false);
    assert.deepEqual(res.body, { status: 'ok', data: defaultPrices });
  });
});

describe('Pagination clamping & empty job list (L2)', () => {
  const originalJobFind = Job.find;
  const originalJobCount = Job.countDocuments;
  const originalApplicantFind = Applicant.find;
  const originalApplicantCount = Applicant.countDocuments;

  afterEach(() => {
    Job.find = originalJobFind;
    Job.countDocuments = originalJobCount;
    Applicant.find = originalApplicantFind;
    Applicant.countDocuments = originalApplicantCount;
  });

  test('JobController.getAllJobs clamps invalid page/limit and returns 200 with empty array', async () => {
    let capturedLimit = null;
    let capturedSkip = null;
    Job.find = () => ({
      sort: () => ({
        limit(val) { capturedLimit = val; return this; },
        skip(val) { capturedSkip = val; return this; },
        lean: async () => [],
      }),
    });
    Job.countDocuments = async () => 0;

    const res = createRes();
    await getAllJobs({ query: { page: '-3', limit: '9999' } }, res);

    assert.equal(res.statusCode, 200);
    assert.equal(capturedLimit, 100);
    assert.equal(capturedSkip, 0);
    assert.deepEqual(res.body.data, []);
    assert.equal(res.body.pagination.page, 1);
    assert.equal(res.body.pagination.limit, 100);
  });

  test('ApplicantController.getAllApplicants clamps page=0 and limit=0 safely', async () => {
    let capturedLimit = null;
    let capturedSkip = null;
    Applicant.find = () => ({
      sort: () => ({
        limit(val) { capturedLimit = val; return this; },
        skip: async (val) => { capturedSkip = val; return []; },
      }),
    });
    Applicant.countDocuments = async () => 0;

    const res = createRes();
    await getAllApplicants({
      user: { _id: '507f1f77bcf86cd799439011', type: 'Admin', role: 'admin' },
      query: { page: '0', limit: '0' },
    }, res);

    assert.equal(res.statusCode, 200);
    assert.equal(capturedSkip, 0);
    assert.equal(capturedLimit, 10);
    assert.equal(res.body.pagination.page, 1);
    assert.equal(res.body.pagination.limit, 10);
  });
});

describe('UserController validation & createNotification (L1 & L3)', () => {
  const originalFindByIdAndUpdate = User.findByIdAndUpdate;
  const validId = '507f1f77bcf86cd799439011';

  afterEach(() => {
    User.findByIdAndUpdate = originalFindByIdAndUpdate;
  });

  test('addUsers rejects passwords shorter than 8 chars or exceeding 72 UTF-8 bytes', async () => {
    const resShort = createRes();
    await addUsers({
      body: { username: 'alice', email: 'alice@example.com', password: 'short', address: '1 Main St' },
    }, resShort);
    assert.equal(resShort.statusCode, 400);

    const resLong = createRes();
    await addUsers({
      body: { username: 'alice', email: 'alice@example.com', password: 'a'.repeat(73), address: '1 Main St' },
    }, resLong);
    assert.equal(resLong.statusCode, 400);
  });

  test('updateCurrentUser rejects invalid password before touching DB', async () => {
    const res = createRes();
    await updateCurrentUser({
      user: { _id: validId },
      body: { password: '123' },
    }, res);
    assert.equal(res.statusCode, 400);
  });

  test('createNotification passes runValidators: true and returns 400 on ValidationError', async () => {
    let receivedOptions = null;
    User.findByIdAndUpdate = (_id, _update, options) => {
      receivedOptions = options;
      return {
        select: async () => {
          const err = new Error('Invalid notification level');
          err.name = 'ValidationError';
          throw err;
        },
      };
    };

    const res = createRes();
    await createNotification({
      params: { id: validId },
      body: { message: 'Hello', level: 'invalid-level' },
    }, res);

    assert.deepEqual(receivedOptions, { new: true, runValidators: true });
    assert.equal(res.statusCode, 400);
  });
});

describe('InventoryController.importCSV blank supplierName matching (L7)', () => {
  const originalFind = MaterialInventory.find;
  const originalBulkWrite = MaterialInventory.bulkWrite;

  afterEach(() => {
    MaterialInventory.find = originalFind;
    MaterialInventory.bulkWrite = originalBulkWrite;
  });

  test('matches existing item by name when CSV supplierName is blank without overwriting supplier, and defaults new inserts to Unknown', async () => {
    let capturedOps = null;
    MaterialInventory.find = () => ({
      select: () => ({
        lean: async () => [
          { _id: 'existing-id-1', itemName: 'Cotton Fabric', supplierName: 'Acme Mills' },
        ],
      }),
    });
    MaterialInventory.bulkWrite = async (ops) => { capturedOps = ops; };

    const csv = [
      'itemName,category,supplierName,unit,currentStock,minimumStock,maximumStock,unitPrice',
      'Cotton Fabric,Fabric,,meters,50,10,200,12.5',
      'Silk Thread,Thread,,spools,30,5,100,4.0',
    ].join('\n');

    const res = createRes();
    await importCSV({ body: { csv } }, res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.updated, 1);
    assert.equal(res.body.created, 1);
    assert.equal(res.body.errors, 0);
    assert.equal(capturedOps.length, 2);

    // Update op matched by existingByName and did NOT set supplierName to 'Unknown'
    assert.equal(capturedOps[0].updateOne.filter._id, 'existing-id-1');
    assert.equal(capturedOps[0].updateOne.update.$set.supplierName, undefined);

    // New insert defaulted blank supplierName to 'Unknown'
    assert.equal(capturedOps[1].insertOne.document.itemName, 'Silk Thread');
    assert.equal(capturedOps[1].insertOne.document.supplierName, 'Unknown');
  });
});
