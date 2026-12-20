const test = require('node:test');
const assert = require('node:assert/strict');
const TollRouteFile = require('../src/models/TollRouteFile');
const Customer = require('../src/models/Customer');
const {
  createTollRouteFile,
  downloadTollRouteFile,
} = require('../src/controllers/tollRouteController');

function response() {
  return {
    statusCode: 200,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
    setHeader() {
      return this;
    },
    send(body) {
      this.body = body;
      return this;
    },
  };
}

const customerId = '507f1f77bcf86cd799439012';
const otherCustomerId = '507f1f77bcf86cd799439013';
const userId = '507f1f77bcf86cd799439014';

test('rejects a toll route file already uploaded for the same customer', async (t) => {
  const originalExists = TollRouteFile.exists;
  const originalCustomerExists = Customer.exists;
  const originalCreate = TollRouteFile.create;
  let created = false;
  TollRouteFile.exists = async () => ({ _id: 'existing-file' });
  Customer.exists = async () => ({ _id: customerId });
  TollRouteFile.create = async () => {
    created = true;
  };
  t.after(() => {
    TollRouteFile.exists = originalExists;
    Customer.exists = originalCustomerExists;
    TollRouteFile.create = originalCreate;
  });

  const res = response();
  await createTollRouteFile({
    user: { id: userId, role: 'customer_admin', customer: customerId },
    body: { customerId },
    file: { originalname: 'route.csv', buffer: Buffer.from('Route,Toll\nA,10\n') },
  }, res);

  assert.equal(res.statusCode, 409);
  assert.equal(created, false);
});

test('does not let a customer admin download another customer\'s toll route file', async (t) => {
  const originalFindById = TollRouteFile.findById;
  TollRouteFile.findById = () => ({
    select: async () => ({
      customer: otherCustomerId,
      contentType: 'text/csv',
      originalName: 'route.csv',
      fileData: Buffer.from('Route,Toll\n'),
    }),
  });
  t.after(() => {
    TollRouteFile.findById = originalFindById;
  });

  const res = response();
  await downloadTollRouteFile({
    user: { id: userId, role: 'customer_admin', customer: customerId },
    params: { fileId: '507f1f77bcf86cd799439015' },
  }, res);

  assert.equal(res.statusCode, 403);
  assert.equal(res.body.error, 'You do not have permission to access this file');
});
