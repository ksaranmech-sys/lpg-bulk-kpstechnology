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

test('a customer with an uploaded Rate KM table gets its own KM, other customers keep the global table', () => {
  customerRouteKm.setCustomerRouteKm(customerA, customerTable);
  try {
    assert.equal(getCorporationKmDetails(trip(customerA), globalTable).value, 75);
    assert.equal(getCorporationKmDetails(trip(customerB), globalTable).value, 60);
    assert.equal(getCorporationKmDetails(trip(String(customerA)), globalTable).value, 75);
  } finally {
    customerRouteKm.clearCustomerRouteKm(customerA);
  }
});

test('deleting a customer Rate KM table falls back to the global table', () => {
  customerRouteKm.setCustomerRouteKm(customerA, customerTable);
  customerRouteKm.clearCustomerRouteKm(customerA);
  assert.equal(customerRouteKm.routeKmTableForTrip(trip(customerA), globalTable), globalTable);
  assert.equal(getCorporationKmDetails(trip(customerA), globalTable).value, 60);
});

test('a trip without a customer uses the global table', () => {
  assert.equal(customerRouteKm.routeKmTableForTrip({}, globalTable), globalTable);
});
