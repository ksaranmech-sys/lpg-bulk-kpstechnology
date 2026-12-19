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
