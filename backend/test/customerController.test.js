const test = require('node:test');
const assert = require('node:assert/strict');

const Customer = require('../src/models/Customer');
const User = require('../src/models/User');
const customerController = require('../src/controllers/customerController');

test('listCustomers includes the customer admin username', async () => {
  const originalCustomerFind = Customer.find;
  const originalUserFind = User.find;
  const customer = {
    _id: 'customer-1',
    toObject: () => ({ _id: 'customer-1', companyName: 'Alpha Gas' }),
  };
  let response;

  Customer.find = () => ({ sort: async () => [customer] });
  User.find = () => ({
    select: () => ({
      lean: async () => [{ customer: 'customer-1', username: 'alphaadmin' }],
    }),
  });

  try {
    await customerController.listCustomers({}, { json: (payload) => { response = payload; } });
    assert.equal(response.customers[0].adminUsername, 'alphaadmin');
  } finally {
    Customer.find = originalCustomerFind;
    User.find = originalUserFind;
  }
});

test('updateCustomer saves the address, admin credentials, and GST status', async () => {
  const originalFindById = Customer.findById;
  const originalUserFindOne = User.findOne;
  let savedPassword = '';
  let customerSaved = false;
  const customer = {
    _id: 'customer-1',
    companyName: 'Alpha Gas',
    mobileNumber: '9876543210',
    email: 'owner@alphagas.in',
    address: 'Old Address',
    gstRegistered: false,
    save: async () => { customerSaved = true; },
  };
  const adminUser = {
    _id: 'admin-1',
    username: 'alphaadmin',
    setPassword: async (password) => { savedPassword = password; },
    save: async () => {},
    toSafeJSON: () => ({ username: adminUser.username }),
  };
  let response;

  Customer.findById = async () => customer;
  User.findOne = async (query) => (query.username ? null : adminUser);

  try {
    await customerController.updateCustomer({
      params: { customerId: 'customer-1' },
      body: {
        address: 'New Address',
        adminUsername: 'newadmin',
        adminPassword: 'newpass123',
        gstRegistered: true,
      },
    }, {
      json: (payload) => { response = payload; },
    });

    assert.equal(customer.address, 'New Address');
    assert.equal(customer.gstRegistered, true);
    assert.equal(adminUser.username, 'newadmin');
    assert.equal(savedPassword, 'newpass123');
    assert.equal(customerSaved, true);
    assert.equal(response.adminUser.username, 'newadmin');
  } finally {
    Customer.findById = originalFindById;
    User.findOne = originalUserFindOne;
  }
});

test('updateCustomer changes the selected customer business type and clears the others', async () => {
  const originalFindById = Customer.findById;
  const originalUserFindOne = User.findOne;
  const customer = {
    _id: 'customer-1',
    gstRegistered: true,
    proprietor: true,
    partnership: false,
    save: async () => {},
  };
  Customer.findById = async () => customer;
  User.findOne = async () => null;
  const response = { json: (payload) => { response.body = payload; } };

  try {
    await customerController.updateCustomer({
      params: { customerId: 'customer-1' },
      body: { proprietor: true },
    }, response);
  } finally {
    Customer.findById = originalFindById;
    User.findOne = originalUserFindOne;
  }

  assert.equal(response.body.customer.gstRegistered, false);
  assert.equal(response.body.customer.proprietor, true);
  assert.equal(response.body.customer.partnership, false);
});

test('updateCustomer reports a missing admin account when login fields are changed', async () => {
  const originalFindById = Customer.findById;
  const originalUserFindOne = User.findOne;
  let customerSaved = false;
  const customer = {
    _id: 'customer-1',
    address: 'Old Address',
    save: async () => { customerSaved = true; },
  };
  const response = {
    statusCode: null,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; },
  };

  Customer.findById = async () => customer;
  User.findOne = async () => null;

  try {
    await customerController.updateCustomer({
      params: { customerId: 'customer-1' },
      body: { adminPassword: 'newpass123' },
    }, response);

    assert.equal(response.statusCode, 404);
    assert.equal(response.body.error, 'Customer admin account not found');
    assert.equal(customerSaved, false);
  } finally {
    Customer.findById = originalFindById;
    User.findOne = originalUserFindOne;
  }
});
