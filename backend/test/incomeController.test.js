const test = require('node:test');
const assert = require('node:assert/strict');
const Trip = require('../src/models/Trip');
const Customer = require('../src/models/Customer');
const RateKmSheet = require('../src/models/RateKmSheet');
const { getCustomerMonthlyIncome, downloadCustomerMonthlyIncomePdf, downloadCustomerMonthlyIncomeXlsx, updateCustomerMonthlyIncomeRow } = require('../src/controllers/incomeController');
const { buildMonthlyIncomeXlsx } = require('../src/utils/monthlyIncomeXlsx');
const ExcelJS = require('exceljs');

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

test('monthly income PDF download is an A4 landscape attachment for the month', async () => {
  const originalTripFind = Trip.find;
  const originalCustomerFindById = Customer.findById;
  const originalSheetFind = RateKmSheet.find;
  RateKmSheet.find = () => ({ select() { return this; }, lean: async () => [] });
  Trip.find = () => ({ populate() { return this; }, lean: async () => [] });
  Customer.findById = () => ({ lean: async () => ({ companyName: 'Acme Logistics', gstRegistered: false, proprietor: true, partnership: false }) });
  const response = {
    headers: {},
    set(values) { Object.assign(this.headers, values); return this; },
    send(body) { this.body = body; return this; },
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; },
  };

  try {
    await downloadCustomerMonthlyIncomePdf({
      params: { customerId: 'customer-1' },
      query: { month: '2026-12' },
    }, response);
  } finally {
    Trip.find = originalTripFind;
    Customer.findById = originalCustomerFindById;
    RateKmSheet.find = originalSheetFind;
  }

  assert.equal(response.headers['Content-Type'], 'application/pdf');
  assert.equal(response.headers['Content-Disposition'], 'attachment; filename="Monthly-Income_December-2026.pdf"');
  assert.equal(response.body.subarray(0, 4).toString(), '%PDF');
  const mediaBox = response.body.toString('latin1').match(/\/MediaBox\s*\[\s*0 0 ([\d.]+) ([\d.]+)\s*\]/);
  assert.ok(mediaBox, 'page has a MediaBox');
  assert.ok(Math.abs(Number(mediaBox[1]) - 841.89) < 1, 'A4 landscape width');
  assert.ok(Math.abs(Number(mediaBox[2]) - 595.28) < 1, 'A4 landscape height');
});

test('monthly income Excel download is an attachment named for the month', async () => {
  const originalTripFind = Trip.find;
  const originalCustomerFindById = Customer.findById;
  const originalSheetFind = RateKmSheet.find;
  RateKmSheet.find = () => ({ select() { return this; }, lean: async () => [] });
  Trip.find = () => ({ populate() { return this; }, lean: async () => [] });
  Customer.findById = () => ({ lean: async () => ({ companyName: 'Acme Logistics', gstRegistered: false, proprietor: true, partnership: false }) });
  const response = {
    headers: {},
    set(values) { Object.assign(this.headers, values); return this; },
    send(body) { this.body = body; return this; },
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; },
  };

  try {
    await downloadCustomerMonthlyIncomeXlsx({
      params: { customerId: 'customer-1' },
      query: { month: '2026-12' },
    }, response);
  } finally {
    Trip.find = originalTripFind;
    Customer.findById = originalCustomerFindById;
    RateKmSheet.find = originalSheetFind;
  }

  assert.equal(response.headers['Content-Type'], 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  assert.equal(response.headers['Content-Disposition'], 'attachment; filename="Monthly-Income_December-2026.xlsx"');
  assert.equal(response.body.subarray(0, 2).toString(), 'PK', 'xlsx is a zip container');
});

test('monthly income Excel workbook has typed cells for each unloading', async () => {
  const totals = { trips: 1, pricedTrips: 1, tripIncome: 10000, shortage: 0, recoveryExtra: 0, tds: 200, diesel: 3920, amount: 5880, tollFromDocument: null };
  const row = { sNo: 1, vehicleNumber: 'KA01AA0001', status: 'closed', loadingLocation: 'Bengaluru', unloadingLocation: 'Kochi, Kerala', leg: 'main', loadingDate: '2026-09-02T00:00:00Z', loadingWeightTons: 20, unloadingDate: '2026-09-04T00:00:00Z', incomeKm: 400, incomeRate: 25, tripIncome: 10000, shortage: 0, recoveryExtra: 0, tds: 200, diesel: 3920, amount: 5880, tollFromDocument: null };
  const income = {
    month: '2026-09',
    taxLabel: 'TDS',
    taxType: 'tds',
    rates: { tds: 0.02, igst: 0.18, diesel: 0.392, amount: 0.588, shortagePerKg: 0 },
    groups: [{
      vehicleCorporation: 'IOC',
      cutoffDay: 0,
      halfMonth: false,
      periods: [{ key: 'month', label: '1 - 30', states: [{ state: 'KA', corporation: 'IOC-KA', rows: [row], totals }], totals }],
      totals,
    }],
    totals,
  };
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(await buildMonthlyIncomeXlsx(income));
  const sheet = workbook.getWorksheet('Monthly Income');
  const headers = sheet.getRow(1).values.slice(1);

  assert.equal(sheet.rowCount, 2, 'header and one unloading row');
  assert.equal(headers[0], 'Corporation');
  assert.equal(headers[15], 'TDS');
  const data = sheet.getRow(2);
  assert.equal(data.getCell(1).value, 'IOC');
  assert.equal(data.getCell(2).value, '1 - 30 September 2026');
  assert.equal(data.getCell(5).value, 'KA01AA0001');
  assert.equal(data.getCell(8).value.toISOString().slice(0, 10), '2026-09-02');
  assert.equal(data.getCell(9).value, 20, 'weight is a number, not text');
  assert.equal(data.getCell(13).value, 10000, 'trip income is a number, not text');
  assert.equal(data.getCell(13).numFmt, '#,##0.00');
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

test('vehicle income KM returns contiguous months with zero KM when there are no trips', async () => {
  const Vehicle = require('../src/models/Vehicle');
  const { getVehicleMonthlyIncomeKm } = require('../src/controllers/incomeController');
  const originalVehicleFindById = Vehicle.findById;
  const originalTripFind = Trip.find;
  const originalSheetFind = RateKmSheet.find;
  Vehicle.findById = () => ({ select() { return this; }, lean: async () => ({ _id: 'vehicle-1', customer: 'customer-1' }) });
  Trip.find = () => ({ populate() { return this; }, lean: async () => [] });
  RateKmSheet.find = () => ({ select() { return this; }, lean: async () => [] });
  const response = {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; },
  };

  try {
    await getVehicleMonthlyIncomeKm({ params: { vehicleId: 'vehicle-1' } }, response);
  } finally {
    Vehicle.findById = originalVehicleFindById;
    Trip.find = originalTripFind;
    RateKmSheet.find = originalSheetFind;
  }
  const { months } = response.body;
  assert.equal(months.length >= 1, true);
  assert.deepEqual(months[months.length - 1].km, 0);
  assert.equal(months[months.length - 1].tripCount, 0);
  months.forEach((month) => assert.match(month.monthKey, /^\d{4}-\d{2}$/));
});

