// Rate Management: each customer uploads an Excel sheet with the rates per state/tonnage table
// (columns) and KM band / 451 row (rows). Nothing changes on upload. "Update Rate" applies the pending
// sheet from the current month onwards: each value replaces that row's rate for every table month
// from the effective month onwards, so earlier months and their monthly income are never touched.
// Applied revisions are stored (RateRevision) per customer and cached in memory like utils/settings.js,
// so getCustomerRateTable (sync, used by trip income) can apply them.
const mongoose = require('mongoose');
const RateRevision = require('../models/RateRevision');
const dieselPrices = require('./dieselPrices');
const { getSpreadsheetFormat, loadSpreadsheetWorkbook } = require('./spreadsheet');
const { RATE_TABLES, RATE_TABLE_STATES } = require('../config/constants');

const MAX_REPORTED_ERRORS = 20;
const HEADER_SEARCH_ROWS = 10;
// Columns for states without an active rate table (e.g. "AP 18MT") are skipped, not rejected.
const INACTIVE_STATE_HEADER = /^([a-z]{2})[\s-]*(18|21)\s*mt$/i;
const knownStateCodes = new Set(RATE_TABLE_STATES.map((state) => state.stateCode));

// customerId (string) -> applied revisions in the order they take effect.
let appliedRevisionsByCustomer = new Map();

function httpError(message, status, extra = {}) {
  return Object.assign(new Error(message), { status, ...extra });
}

function customerKey(customerId) {
  return customerId && mongoose.isValidObjectId(customerId) ? String(customerId) : null;
}

function customerQuery(customerId) {
  const key = customerKey(customerId);
  if (!key) throw httpError('A valid customer is required for rate management.', 400);
  return { customer: key };
}

function normalizeKey(value) {
  return String(value ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '');
}

function cellText(cell) {
  const value = cell?.value;
  if (value && typeof value === 'object') {
    if (Array.isArray(value.richText)) return value.richText.map((part) => part.text).join('');
    if (value.result !== undefined) return value.result;
    if (value.text !== undefined) return value.text;
  }
  return value;
}

// Column headers accepted for a table: "tn-18mt", "TN 18MT" or the full table title.
const tableByHeader = new Map();
RATE_TABLES.forEach((config) => {
  [config.id, `${config.stateCode} ${config.tonnage}MT`, config.title]
    .forEach((alias) => tableByHeader.set(normalizeKey(alias), config));
});

// Row labels accepted for a KM band / 451 row: "0~50", "451 Normal base" or the row key.
const rowByLabel = new Map();
RATE_TABLES[0].rows.forEach((row) => {
  rowByLabel.set(normalizeKey(row.label), row.key);
  rowByLabel.set(normalizeKey(row.key), row.key);
});

// Reads the first sheet: the header row names the tables (one column each), the first column holds
// the row labels. Blank cells are skipped; any unknown header or label, or a value that is not a
// non-negative number, rejects the whole file so nothing partial is applied.
function parseRateSheet(workbook) {
  const sheet = workbook.worksheets[0];
  if (!sheet) throw httpError('The Excel file has no sheets', 400);

  const errors = [];
  const columns = [];
  let headerRow = null;
  for (let rowNumber = 1; rowNumber <= Math.min(sheet.rowCount, HEADER_SEARCH_ROWS) && !headerRow; rowNumber += 1) {
    const row = sheet.getRow(rowNumber);
    row.eachCell({ includeEmpty: false }, (cell, column) => {
      if (column === 1) return;
      const config = tableByHeader.get(normalizeKey(cellText(cell)));
      if (config) columns.push({ column, config });
    });
    if (columns.length) headerRow = rowNumber;
  }
  if (!headerRow) throw httpError('No rate table columns found. Use headers such as "TN 18MT" or "tn-18mt".', 400);

  const sheetRow = sheet.getRow(headerRow);
  sheetRow.eachCell({ includeEmpty: false }, (cell, column) => {
    const text = String(cellText(cell) ?? '').trim();
    if (column === 1 || !text || columns.some((entry) => entry.column === column)) return;
    const inactiveState = text.match(INACTIVE_STATE_HEADER);
    if (inactiveState && knownStateCodes.has(inactiveState[1].toUpperCase())) return;
    errors.push(`Column ${column}: unknown rate table "${text}"`);
  });
  const seenTables = new Set();
  columns.forEach(({ config }) => {
    if (seenTables.has(config.id)) errors.push(`Duplicate column for ${config.title}`);
    seenTables.add(config.id);
  });

  const entries = [];
  const seenRows = new Set();
  for (let rowNumber = headerRow + 1; rowNumber <= sheet.rowCount; rowNumber += 1) {
    const row = sheet.getRow(rowNumber);
    const values = columns
      .map(({ column, config }) => ({ config, text: String(cellText(row.getCell(column)) ?? '').trim() }))
      .filter((entry) => entry.text !== '');
    const label = String(cellText(row.getCell(1)) ?? '').trim();
    if (!values.length && !label) continue;

    const rowKey = rowByLabel.get(normalizeKey(label));
    if (!rowKey) {
      errors.push(label ? `Row ${rowNumber}: unknown rate row "${label}"` : `Row ${rowNumber}: rate row label is missing`);
      continue;
    }
    if (seenRows.has(rowKey)) errors.push(`Row ${rowNumber}: duplicate rate row "${label}"`);
    seenRows.add(rowKey);

    values.forEach(({ config, text }) => {
      const value = Number(text.replace(/,/g, ''));
      if (!Number.isFinite(value) || value < 0) {
        errors.push(`Row ${rowNumber}, ${config.title}: invalid rate "${text}"`);
        return;
      }
      entries.push({ tableId: config.id, rowKey, value: Math.round(value * 10000) / 10000 });
    });
  }

  if (errors.length) {
    throw httpError(`${errors.length} invalid value(s) found. Nothing was uploaded.`, 400, {
      errors: errors.slice(0, MAX_REPORTED_ERRORS),
    });
  }
  if (!entries.length) throw httpError('No rate values found in the file. Nothing was uploaded.', 400);
  return { entries };
}

function summarize(revision) {
  if (!revision) return null;
  const tableIds = new Set((revision.entries || []).map((entry) => entry.tableId));
  return {
    id: String(revision._id),
    fileName: revision.fileName,
    hasFile: Boolean(revision.hasFile),
    effectiveMonth: revision.effectiveMonth || null,
    appliedAt: revision.appliedAt || null,
    rateCount: (revision.entries || []).length,
    tableCount: tableIds.size,
  };
}

// Pending upload replaces any earlier pending upload; nothing is applied yet.
async function uploadRateSheet({ buffer, fileName, userId, customerId }) {
  const scope = customerQuery(customerId);
  const format = getSpreadsheetFormat(buffer);
  if (!format) throw httpError('Upload a valid Excel .xls or .xlsx file', 400);
  const workbook = await loadSpreadsheetWorkbook(buffer, format);
  const { entries } = parseRateSheet(workbook);
  await RateRevision.deleteMany({ ...scope, status: 'pending' });
  return RateRevision.create({ ...scope, status: 'pending', fileName, file: buffer, hasFile: true, entries, uploadedBy: userId });
}

async function getRateRevisionFile(id, customerId) {
  const revision = await RateRevision.findOne({ _id: id, ...customerQuery(customerId) }).select('+file fileName hasFile').lean();
  if (!revision) throw httpError('The rate file was not found.', 404);
  if (!revision.hasFile || !revision.file) {
    throw httpError('This rate file was uploaded before downloads were stored. Upload it again to download it.', 404);
  }
  return { fileName: revision.fileName, buffer: revision.file };
}

// `effectiveMonth` (YYYY-MM) lets the user apply the sheet from an earlier month, e.g. the month of
// trips that still have no rate; it defaults to the current month.
async function applyPendingRevision(id, { customerId, now = new Date(), effectiveMonth = null } = {}) {
  const revision = await RateRevision.findOne({ _id: id, status: 'pending', ...customerQuery(customerId) });
  if (!revision) throw httpError('The uploaded rate file was not found. Upload it again.', 404);
  if (effectiveMonth != null && !/^\d{4}-(0[1-9]|1[0-2])$/.test(effectiveMonth)) {
    throw httpError('Apply-from month must be in YYYY-MM format.', 400);
  }
  revision.status = 'applied';
  revision.effectiveMonth = effectiveMonth || dieselPrices.currentMonthKey(now);
  revision.appliedAt = now;
  await revision.save();
  await loadAppliedRevisions();
  return revision;
}

async function deletePendingRevision(id, customerId) {
  const removed = await RateRevision.findOneAndDelete({ _id: id, status: 'pending', ...customerQuery(customerId) });
  if (!removed) throw httpError('The uploaded rate file was not found.', 404);
  return removed;
}

async function getRateRevisionState(customerId) {
  const scope = customerQuery(customerId);
  const [pending, applied] = await Promise.all([
    RateRevision.findOne({ ...scope, status: 'pending' }).select('fileName hasFile entries createdAt').lean(),
    RateRevision.find({ ...scope, status: 'applied' }).sort({ appliedAt: -1 }).select('fileName hasFile entries effectiveMonth appliedAt').lean(),
  ]);
  return {
    pending: summarize(pending),
    current: summarize(applied[0]),
    archive: applied.map(summarize),
  };
}

// Removes an applied file from the archive. Its rates stop applying, so for each month from its
// effective month onward the previous archived file (or the calculated rate) takes over again.
async function deleteAppliedRevision(id, customerId) {
  const removed = await RateRevision.findOneAndDelete({ _id: id, status: 'applied', ...customerQuery(customerId) });
  if (!removed) throw httpError('The archived rate file was not found.', 404);
  await loadAppliedRevisions();
  return removed;
}

// Applied revisions per customer, each list in the order they take effect (month, then apply time),
// so a later revision for the same row and month wins. Legacy revisions without a customer are skipped.
async function loadAppliedRevisions() {
  const revisions = await RateRevision.find({ status: 'applied', customer: { $ne: null } })
    .select('customer effectiveMonth appliedAt entries')
    .sort({ effectiveMonth: 1, appliedAt: 1 })
    .lean();
  const byCustomer = new Map();
  revisions.forEach((revision) => {
    const key = String(revision.customer);
    if (!byCustomer.has(key)) byCustomer.set(key, []);
    byCustomer.get(key).push(revision);
  });
  appliedRevisionsByCustomer = byCustomer;
}

function appliedRevisionsFor(customerId) {
  return appliedRevisionsByCustomer.get(customerKey(customerId) || '') || [];
}

// Mutates a rate table (utils/rateTables.js builds it) with the given revisions. Cells for months
// before a revision's effective month are left as they were.
function applyRevisionsToTable(rateTable, revisions = []) {
  if (!rateTable || !revisions.length) return rateTable;
  revisions.forEach((revision) => {
    (revision.entries || []).forEach(({ tableId, rowKey, value }) => {
      if (tableId !== rateTable.id) return;
      const row = rateTable.rows.find((entry) => entry.key === rowKey);
      if (!row) return;
      rateTable.months.forEach((month) => {
        if (month < revision.effectiveMonth) return;
        const calculated = row.values[month]?.calculated ?? row.values[month]?.value ?? null;
        row.values[month] = { value, carried: false, overridden: false, calculated, uploaded: true };
      });
    });
  });
  return rateTable;
}

module.exports = {
  parseRateSheet,
  uploadRateSheet,
  applyPendingRevision,
  deletePendingRevision,
  deleteAppliedRevision,
  getRateRevisionState,
  getRateRevisionFile,
  loadAppliedRevisions,
  appliedRevisionsFor,
  applyRevisionsToTable,
};
