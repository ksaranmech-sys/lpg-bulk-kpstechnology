const RateKmSheet = require('../models/RateKmSheet');
const dieselPrices = require('./dieselPrices');

// Each customer's applied KM sheets, cached in memory so trip and salary code can read them synchronously.
// Pending uploads are never used. Customers without an applied sheet get no route KM.
const cache = new Map();

// Applied sheets are read with `status` missing too (sheets saved before the pending flow existed).
const APPLIED_SHEETS = { status: { $ne: 'pending' } };
const SHEET_FIELDS = 'customer rows effectiveMonth appliedAt createdAt';

function idOf(value) {
  if (!value) return '';
  return String(value._id || value);
}

// Oldest effect first; a later sheet for the same month wins.
function sortApplied(sheets) {
  const appliedTime = (sheet) => new Date(sheet.appliedAt || sheet.createdAt || 0).getTime();
  return [...sheets].sort((a, b) => (a.effectiveMonth || '').localeCompare(b.effectiveMonth || '') || appliedTime(a) - appliedTime(b));
}

// YYYY-MM (India time) of a date; the current month when no date is given.
function monthOf(date) {
  return dieselPrices.currentMonthKey(date || undefined);
}

// The sheet in force for a month: the last one effective by then. Months before the first sheet use that first sheet.
// `sheets` must be sorted with sortApplied.
function sheetForMonth(sheets, month) {
  if (!sheets.length) return null;
  const effective = sheets.filter((sheet) => !sheet.effectiveMonth || sheet.effectiveMonth <= month);
  return effective.length ? effective[effective.length - 1] : sheets[0];
}

async function loadCustomerRouteKmCache() {
  cache.clear();
  const sheets = await RateKmSheet.find(APPLIED_SHEETS).select(SHEET_FIELDS).lean();
  const byCustomer = new Map();
  sheets.forEach((sheet) => {
    const key = idOf(sheet.customer);
    byCustomer.set(key, [...(byCustomer.get(key) || []), sheet]);
  });
  byCustomer.forEach((list, key) => cache.set(key, sortApplied(list)));
}

async function refreshCustomerRouteKm(customerId) {
  const sheets = await RateKmSheet.find({ customer: customerId, ...APPLIED_SHEETS }).select(SHEET_FIELDS).lean();
  const key = idOf(customerId);
  if (sheets.length) cache.set(key, sortApplied(sheets));
  else cache.delete(key);
}

// Reads the customer's applied sheets straight from the database and returns the rows for the date's month;
// null when the customer has no applied sheet.
async function loadCustomerRouteKmRows(customerId, date) {
  const sheets = await RateKmSheet.find({ customer: customerId, ...APPLIED_SHEETS }).select(SHEET_FIELDS).lean();
  const sheet = sheetForMonth(sortApplied(sheets), monthOf(date));
  return sheet ? sheet.rows || [] : null;
}

// Test and seed helper: sets the customer's applied sheets; each is { rows, effectiveMonth, appliedAt }.
function setCustomerRouteKmSheets(customerId, sheets) {
  cache.set(idOf(customerId), sortApplied(sheets.map((sheet) => ({ effectiveMonth: null, ...sheet }))));
}

// Test and seed helper: makes the customer's table a single sheet in effect from the start.
function setCustomerRouteKm(customerId, rows) {
  setCustomerRouteKmSheets(customerId, [{ rows: rows || [] }]);
}

function clearCustomerRouteKm(customerId) {
  cache.delete(idOf(customerId));
}

// A customer's trips and options use only that customer's KM rows (empty when none is applied).
// The rows are those of the sheet in force on `date` (today when omitted).
function routeKmTableForCustomer(customerId, date) {
  const sheet = sheetForMonth(cache.get(idOf(customerId)) || [], monthOf(date));
  return sheet ? sheet.rows || [] : [];
}

// The global KM table is used only for a trip with no customer, which never happens for saved trips.
function routeKmTableForTrip(trip, fallback) {
  const key = idOf(trip?.customer);
  return key ? routeKmTableForCustomer(key, trip.date) : fallback;
}

// Same normalization as the dropdown matching in the client (case, spacing and comma spacing).
function sameLocation(a, b) {
  const normalize = (value) => String(value || '').trim().replace(/\s*,\s*/g, ', ').replace(/\s+/g, ' ').toLocaleLowerCase();
  return normalize(a) === normalize(b);
}

// Strict check for a customer with an applied KM table: loading locations must come from the table's
// Loading Location column, unloading locations and corporations from its Unloading Location and Corporation columns.
// The table is the one in force on `date` (today when omitted). Returns an error message, or null when the value
// is allowed or the customer has no applied table.
function kmTableValueError(customerId, { loadingLocation, unloadingLocation, corporation, date } = {}) {
  const sheets = cache.get(idOf(customerId));
  if (!sheets?.length) return null;
  const rows = sheetForMonth(sheets, monthOf(date)).rows || [];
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
  setCustomerRouteKmSheets,
  clearCustomerRouteKm,
  routeKmTableForCustomer,
  routeKmTableForTrip,
  sheetForMonth,
  sortApplied,
};
