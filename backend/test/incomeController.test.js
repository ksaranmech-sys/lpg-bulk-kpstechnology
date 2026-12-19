const test = require('node:test');
const assert = require('node:assert/strict');
const Trip = require('../src/models/Trip');
const Customer = require('../src/models/Customer');
const RateKmSheet = require('../src/models/RateKmSheet');
const { getCustomerMonthlyIncome, updateCustomerMonthlyIncomeRow } = require('../src/controllers/incomeController');

test('monthly income uses the customer GST type to return IGST rules', async () => {
  const originalTripFind = Trip.find;
  const originalCustomerFindById = Customer.findById;
  const originalSheetFind = RateKmSheet.find;
  RateKmSheet.find = () => ({ select() { return this; }, lean: async () => [] });
  Trip.find = (filter) => {
    assert.equal(filter.customer, 'customer-1');
    return {
      populate() { return this; },
      lean: async () => [],
    };
  };
  Customer.findById = (customerId) => {
    assert.equal(customerId, 'customer-1');
    return { lean: async () => ({ gstRegistered: true, proprietor: false, partnership: false }) };
  };
  const response = {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; },
  };

  try {
    await getCustomerMonthlyIncome({
      params: { customerId: 'customer-1' },
      query: { month: '2026-09' },
    }, response);
  } finally {
    Trip.find = originalTripFind;
    Customer.findById = originalCustomerFindById;
    RateKmSheet.find = originalSheetFind;
  }
  assert.equal(response.body.rates.tds, 0);
  assert.equal(response.body.rates.igst, 0.18);
});

test('monthly income edits update trip weight and per-leg overrides', async () => {
  const originalFindOne = Trip.findOne;
  const trip = {
    isDiverted: true,
    divertUnloadingLocation: 'Salem',
    divertDate: new Date('2026-09-04T09:00:00Z'),
    loadingDate: new Date(),
    incomeAdjustments: [],
    save: async () => {},
  };
  Trip.findOne = async (filter) => {
    assert.deepEqual(filter, { _id: 'trip-1', customer: 'customer-1' });
    return trip;
  };
  const response = {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; },
  };

  try {
    await updateCustomerMonthlyIncomeRow({
      params: { customerId: 'customer-1', tripId: 'trip-1' },
      body: {
        leg: 'load',
        loadingWeightTons: 17.5,
        incomeKmOverride: 600,
        incomeRateOverride: 4.5,
        tdsOverride: 500,
        shortageOverride: 250,
        recoveryExtra: -100,
      },
    }, response);
  } finally {
    Trip.findOne = originalFindOne;
  }

  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.body, { success: true });
  assert.equal(trip.loadingWeightTons, 17.5);
  assert.deepEqual(trip.incomeAdjustments.map((entry) => ({
    leg: entry.leg,
    incomeKmOverride: entry.incomeKmOverride,
    incomeRateOverride: entry.incomeRateOverride,
    tdsOverride: entry.tdsOverride,
    shortageOverride: entry.shortageOverride,
    recoveryExtra: entry.recoveryExtra,
  })), [{
    leg: 'load',
    incomeKmOverride: 600,
    incomeRateOverride: 4.5,
    tdsOverride: 500,
    shortageOverride: 250,
    recoveryExtra: -100,
  }]);
  assert.deepEqual(trip.incomeAdjustments.map((entry) => ({
    leg: entry.leg,
    shortageOverride: entry.shortageOverride,
    recoveryExtra: entry.recoveryExtra,
  })), [{ leg: 'load', shortageOverride: 250, recoveryExtra: -100 }]);
});

test('monthly income edits reject a divert adjustment for a non-diverted trip', async () => {
  const originalFindOne = Trip.findOne;
  Trip.findOne = async () => ({ isDiverted: false, loadingDate: new Date(), incomeAdjustments: [], save: async () => {} });
  const response = {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; },
  };

  try {
    await updateCustomerMonthlyIncomeRow({
      params: { customerId: 'customer-1', tripId: 'trip-1' },
      body: { leg: 'divert', recoveryExtra: 100 },
    }, response);
  } finally {
    Trip.findOne = originalFindOne;
  }

  assert.equal(response.statusCode, 400);
  assert.equal(response.body.error, 'Divert income adjustments require a diverted trip');
});
