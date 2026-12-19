const RateKmSheet = require('../models/RateKmSheet');

// Each customer's uploaded Rate KM table, cached in memory so trip and salary code can read it synchronously.
// Customers without an upload use the global route KM table.
const cache = new Map();

function idOf(value) {
  if (!value) return '';
  return String(value._id || value);
}

async function loadCustomerRouteKmCache() {
  cache.clear();
  const sheets = await RateKmSheet.find({}).select('customer rows').lean();
  sheets.forEach((sheet) => cache.set(idOf(sheet.customer), sheet.rows || []));
}

function setCustomerRouteKm(customerId, rows) {
  cache.set(idOf(customerId), rows || []);
}

function clearCustomerRouteKm(customerId) {
  cache.delete(idOf(customerId));
}

function routeKmTableForCustomer(customerId, fallback) {
  const key = idOf(customerId);
  return key && cache.has(key) ? cache.get(key) : fallback;
}

function routeKmTableForTrip(trip, fallback) {
  return routeKmTableForCustomer(trip?.customer, fallback);
}

module.exports = {
  loadCustomerRouteKmCache,
  setCustomerRouteKm,
  clearCustomerRouteKm,
  routeKmTableForCustomer,
  routeKmTableForTrip,
};
