const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

const customerRouteKm = require('../src/utils/customerRouteKm');
const { getCorporationKmDetails } = require('../src/utils/corporationKm');

const globalTable = [
  { loadingLocation: 'Mysore, TOP', corporation: 'IOC-KA', unloadingLocation: 'Mysore', km: 60 },
];
const customerA = new mongoose.Types.ObjectId();
const customerB = new mongoose.Types.ObjectId();
const customerTable = [
  { loadingLocation: 'Mysore, TOP', corporation: 'IOC-KA', unloadingLocation: 'Mysore', km: 75 },
];

function trip(customer) {
  return { customer, loadingLocation: 'Mysore, TOP', unloadingLocation: 'Mysore', corporation: 'IOC-KA' };
}

test('a customer with an uploaded Rate KM table gets its own KM; other customers never use the global table', () => {
  customerRouteKm.setCustomerRouteKm(customerA, customerTable);
  try {
    assert.equal(getCorporationKmDetails(trip(customerA), globalTable).value, 75);
    assert.equal(getCorporationKmDetails(trip(String(customerA)), globalTable).value, 75);
    assert.deepEqual(customerRouteKm.routeKmTableForTrip(trip(customerB), globalTable), []);
  } finally {
    customerRouteKm.clearCustomerRouteKm(customerA);
  }
});

test('deleting a customer Rate KM table leaves the customer with no route KM', () => {
  customerRouteKm.setCustomerRouteKm(customerA, customerTable);
  customerRouteKm.clearCustomerRouteKm(customerA);
  assert.deepEqual(customerRouteKm.routeKmTableForTrip(trip(customerA), globalTable), []);
  assert.notEqual(getCorporationKmDetails(trip(customerA), globalTable).value, 60);
});

test('a trip without a customer uses the global table', () => {
  assert.equal(customerRouteKm.routeKmTableForTrip({}, globalTable), globalTable);
});

test('each trip uses the KM sheet in force for its month; a sheet applied later does not change earlier months', () => {
  const oldSheet = { rows: [{ ...customerTable[0], km: 70 }], effectiveMonth: '2024-01', appliedAt: new Date('2023-12-20') };
  const newSheet = { rows: [{ ...customerTable[0], km: 80 }], effectiveMonth: '2024-06', appliedAt: new Date('2024-05-20') };
  customerRouteKm.setCustomerRouteKmSheets(customerA, [newSheet, oldSheet]);
  try {
    const kmIn = (date) => customerRouteKm.routeKmTableForTrip({ ...trip(customerA), date: new Date(date) }, globalTable)[0].km;
    assert.equal(kmIn('2024-03-10'), 70);
    assert.equal(kmIn('2024-06-10'), 80);
    assert.equal(kmIn('2024-08-10'), 80);
    assert.equal(customerRouteKm.kmTableValueError(customerA, { loadingLocation: 'Mysore, TOP', date: '2024-03-10' }), null);
    assert.match(customerRouteKm.kmTableValueError(customerA, { corporation: 'BPC-KA', date: '2024-03-10' }), /not in the uploaded KM table/);
  } finally {
    customerRouteKm.clearCustomerRouteKm(customerA);
  }
});

test('a sheet applied from a day takes effect on that day, not the start of the month', () => {
  const before = { rows: [{ ...customerTable[0], km: 70 }], effectiveDate: '2024-06-01', appliedAt: new Date('2024-05-20') };
  const onDay = { rows: [{ ...customerTable[0], km: 80 }], effectiveDate: '2024-06-15', appliedAt: new Date('2024-06-01') };
  customerRouteKm.setCustomerRouteKmSheets(customerA, [onDay, before]);
  try {
    const kmOn = (date) => customerRouteKm.routeKmTableForCustomer(customerA, date)[0].km;
    assert.equal(kmOn('2024-06-14'), 70);
    assert.equal(kmOn('2024-06-15'), 80);
  } finally {
    customerRouteKm.clearCustomerRouteKm(customerA);
  }
});

test('a month before the first applied sheet uses that sheet', () => {
  customerRouteKm.setCustomerRouteKmSheets(customerA, [{ rows: customerTable, effectiveMonth: '2024-06' }]);
  try {
    assert.equal(customerRouteKm.routeKmTableForCustomer(customerA, '2024-01-15')[0].km, 75);
  } finally {
    customerRouteKm.clearCustomerRouteKm(customerA);
  }
});

test('values outside an uploaded KM table are rejected, and customers without a table are not restricted', () => {
  customerRouteKm.setCustomerRouteKm(customerA, customerTable);
  try {
    assert.equal(customerRouteKm.kmTableValueError(customerA, { loadingLocation: ' mysore,  top ' }), null);
    assert.match(customerRouteKm.kmTableValueError(customerA, { loadingLocation: 'Chennai' }), /not in the uploaded KM table/);
    assert.match(customerRouteKm.kmTableValueError(customerA, { corporation: 'BPC-KA' }), /not in the uploaded KM table/);
    assert.equal(customerRouteKm.kmTableValueError(customerB, { loadingLocation: 'Chennai' }), null);
  } finally {
    customerRouteKm.clearCustomerRouteKm(customerA);
  }
});
