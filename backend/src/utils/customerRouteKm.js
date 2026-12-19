const RateKmSheet = require('../models/RateKmSheet');

// Each customer's uploaded Rate KM table, cached in memory so trip and salary code can read it synchronously.
// Customers without an upload use the global route KM table.
const cache = new Map();

function idOf(value) {
  if (!value) return '';
  return String(value._id || value);
}

// A customer can upload several sheets; their rows are combined into one table.
async function loadCustomerRouteKmCache() {
  cache.clear();
  // Older databases have a unique index on customer, which would block several sheets per customer.
  try {
    await RateKmSheet.syncIndexes();
  } catch (err) {
    console.error('[rate-km] Could not update the RateKmSheet indexes:', err.message);
  }
  const sheets = await RateKmSheet.find({}).select('customer rows').lean();
  sheets.forEach((sheet) => {
    const key = idOf(sheet.customer);
    cache.set(key, [...(cache.get(key) || []), ...(sheet.rows || [])]);
  });
}

async function refreshCustomerRouteKm(customerId) {
  const sheets = await RateKmSheet.find({ customer: customerId }).select('rows').lean();
  const key = idOf(customerId);
  if (sheets.length) cache.set(key, sheets.flatMap((sheet) => sheet.rows || []));
  else cache.delete(key);
}

// Reads the customer's rows straight from the database; null when the customer has no uploaded table.
async function loadCustomerRouteKmRows(customerId) {
  const sheets = await RateKmSheet.find({ customer: customerId }).select('rows').lean();
  return sheets.length ? sheets.flatMap((sheet) => sheet.rows || []) : null;
}

function setCustomerRouteKm(customerId, rows) {
  cache.set(idOf(customerId), rows || []);
}

function clearCustomerRouteKm(customerId) {
  cache.delete(idOf(customerId));
}

// A customer's trips and options use only that customer's uploaded KM table (empty when none is uploaded).
// The fallback is used only where there is no customer (super admin views).
function routeKmTableForCustomer(customerId, fallback) {
  const key = idOf(customerId);
  if (!key) return fallback;
  return cache.get(key) || [];
}

function routeKmTableForTrip(trip, fallback) {
  return routeKmTableForCustomer(trip?.customer, fallback);
}

// Same normalization as the dropdown matching in the client (case, spacing and comma spacing).
function sameLocation(a, b) {
  const normalize = (value) => String(value || '').trim().replace(/\s*,\s*/g, ', ').replace(/\s+/g, ' ').toLocaleLowerCase();
  return normalize(a) === normalize(b);
}

// Strict check for a customer with an uploaded KM table: loading locations must come from the table's
// Loading Location column, unloading locations and corporations from its Unloading Location and Corporation columns.
// Returns an error message, or null when the value is allowed or the customer has no uploaded table.
function kmTableValueError(customerId, { loadingLocation, unloadingLocation, corporation } = {}) {
  const rows = cache.get(idOf(customerId));
  if (!rows) return null;
  if (loadingLocation && !rows.some((row) => sameLocation(row.loadingLocation, loadingLocation))) {
    return `Loading location "${loadingLocation}" is not in the uploaded KM table`;
  }
  if (unloadingLocation && !rows.some((row) => sameLocation(row.unloadingLocation, unloadingLocation))) {
    return `Unloading location "${unloadingLocation}" is not in the uploaded KM table`;
  }
  if (corporation && !rows.some((row) => sameLocation(row.corporation, corporation))) {
    return `Corporation "${corporation}" is not in the uploaded KM table`;
  }
  return null;
}

module.exports = {
  kmTableValueError,
  loadCustomerRouteKmCache,
  refreshCustomerRouteKm,
  loadCustomerRouteKmRows,
  setCustomerRouteKm,
  clearCustomerRouteKm,
  routeKmTableForCustomer,
  routeKmTableForTrip,
};
