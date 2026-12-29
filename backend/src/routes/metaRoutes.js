const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const ExcelJS = require('exceljs');
const { PDFParse } = require('pdf-parse');
const crypto = require('crypto');
const mongoose = require('mongoose');
const { Readable } = require('stream');
const { LOADING_LOCATIONS, UNLOADING_LOCATIONS, ROLES, TRIP_STATUS } = require('../config/constants');
const { requireRole } = require('../middleware/auth');
const settings = require('../utils/settings');
const { routeKmTableForCustomer, setCustomerRouteKm, clearCustomerRouteKm } = require('../utils/customerRouteKm');
const { rules } = require('../middleware/validate');
const { getSpreadsheetFormat, XLSX_CONTENT_TYPE, XLS_CONTENT_TYPE } = require('../utils/spreadsheet');
const { loadSpreadsheetWorkbook } = require('../utils/spreadsheet');
const DieselVerification = require('../models/DieselVerification');
const AdvanceVerification = require('../models/AdvanceVerification');
const TollChargeCalculation = require('../models/TollChargeCalculation');
const TripStatement = require('../models/TripStatement');
const Trip = require('../models/Trip');
const Vehicle = require('../models/Vehicle');
const Customer = require('../models/Customer');
const { findCurrentDriverForVehicle } = require('../utils/driverAssignment');
const { parseFuelRecords } = require('../utils/dieselVerification');
const { parseAdvanceRecords, parseTollChargeRecords } = require('../utils/advanceVerification');
const { STATEMENT_EDIT_ERROR, isStatementMonthEditable } = require('../utils/tripEditPolicy');

const sampleUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter(req, file, callback) {
    const extension = path.extname(file.originalname).toLowerCase();
    if (!['.xls', '.xlsx'].includes(extension)) {
      return callback(Object.assign(new Error('Only Excel .xls or .xlsx files are allowed'), { status: 400 }));
    }
    callback(null, true);
  },
});

const tripStatementUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter(req, file, callback) {
    const extension = path.extname(file.originalname).toLowerCase();
    if (!['.pdf', '.xls', '.xlsx', '.csv'].includes(extension)) {
      return callback(Object.assign(new Error('Only PDF, Excel (.xls/.xlsx), and CSV files are allowed'), { status: 400 }));
    }
    callback(null, true);
  },
});

async function buildDefaultVerificationSample() {
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet('Verification Statement');
  worksheet.columns = [
    { header: 'Date', key: 'date', width: 14 },
    { header: 'Vehicle Number', key: 'vehicleNumber', width: 18 },
    { header: 'Product', key: 'product', width: 16 },
    { header: 'Quantity', key: 'quantity', width: 12 },
    { header: 'Amount', key: 'amount', width: 12 },
  ];
  worksheet.getRow(1).font = { bold: true };
  return workbook.xlsx.writeBuffer();
}

async function extractStatementText(file) {
  const extension = path.extname(file.originalname).toLowerCase();
  if (extension === '.pdf') {
    const parser = new PDFParse({ data: file.buffer });
    try {
      const result = await parser.getText();
      return result?.text || '';
    } finally {
      await parser.destroy?.();
    }
  }
  if (extension === '.csv') return file.buffer.toString('utf8');
  const format = getSpreadsheetFormat(file.buffer);
  if (!format) return '';
  const workbook = await loadSpreadsheetWorkbook(file.buffer, format);
  return workbook.worksheets.map((sheet) => {
    const rows = [];
    sheet.eachRow((row) => rows.push(row.values.filter((value) => value !== null && value !== undefined).join(' ')));
    return `${sheet.name} ${rows.join(' ')}`;
  }).join('\n');
}

function detectTripStatementType(fileName, text) {
  const haystack = `${fileName} ${text}`.toLowerCase();
  const scores = { diesel: 0, advance: 0, toll: 0 };
  [
    ['diesel', ['diesel', 'def', 'fuel', 'product', 'quantity']],
    ['advance', ['advance', 'withdrawal', 'driver mobile', 'debit']],
    ['toll', ['toll', 'fastag', 'tag balance', 'reader time', 'txn time', 'hpcl']],
  ].forEach(([type, keywords]) => {
    keywords.forEach((keyword) => {
      if (haystack.includes(keyword)) scores[type] += 1;
    });
  });
  const ranked = Object.entries(scores).sort((left, right) => right[1] - left[1]);
  if (ranked[0][1] === 0) throw Object.assign(new Error('Unable to detect the trip statement type. Use a supported diesel, advance, or toll statement.'), { status: 400 });
  return ranked[0][0];
}

function normalizeTripHeader(value) {
  return String(value == null ? '' : value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
    .trim();
}

function getTripCellValue(row, columnIndex) {
  if (!columnIndex) return null;
  const cell = row.getCell(columnIndex);
  if (typeof cell.value === 'object' && cell.value?.text) return cell.value.text;
  return cell.value;
}

function parseTripNumber(value) {
  if (value == null || value === '') return null;
  const number = Number(String(value).replace(/[^0-9.-]/g, '').replace(/,/g, ''));
  return Number.isFinite(number) ? number : null;
}

function parseTripDate(value) {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value === 'number') {
    const parsed = new Date((value - 25569) * 86400 * 1000);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  if (typeof value === 'string') {
    const text = value.trim();
    if (!text) return null;
    const dottedOrSlashed = text.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})(?:\s+.*)?$/);
    if (dottedOrSlashed) {
      const day = Number(dottedOrSlashed[1]);
      const month = Number(dottedOrSlashed[2]) - 1;
      const year = Number(dottedOrSlashed[3]);
      const parsed = new Date(year, month, day);
      if (
        parsed.getFullYear() === year
        && parsed.getMonth() === month
        && parsed.getDate() === day
      ) return parsed;
      return null;
    }
    const parsed = new Date(text);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  return null;
}

const TRIP_IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

function parseTripDateTime(dateValue, timeValue) {
  const date = parseTripDate(dateValue);
  if (!date) return null;
  let hours = 0;
  let minutes = 0;
  let seconds = 0;
  if (timeValue instanceof Date) {
    // Excel time-only cells are read as UTC times, so their UTC fields are the wall-clock time.
    hours = timeValue.getUTCHours();
    minutes = timeValue.getUTCMinutes();
    seconds = timeValue.getUTCSeconds();
  } else {
    const time = String(timeValue == null ? '' : timeValue).trim();
    const match = time.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?$/i);
    if (match) {
      hours = Number(match[1]);
      minutes = Number(match[2]);
      seconds = Number(match[3] || 0);
      const meridiem = match[4]?.toUpperCase();
      if (meridiem === 'PM' && hours < 12) hours += 12;
      if (meridiem === 'AM' && hours === 12) hours = 0;
    }
  }
  // The sheet's wall-clock time is IST, so store it as an IST instant regardless of the server timezone.
  return new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate(), hours, minutes, seconds) - TRIP_IST_OFFSET_MS);
}

function findTripHeaderRow(worksheet) {
  for (let rowNumber = 1; rowNumber <= Math.min(worksheet.rowCount, 20); rowNumber += 1) {
    const row = worksheet.getRow(rowNumber);
    const headers = {};
    row.eachCell({ includeEmpty: false }, (cell, columnNumber) => {
      const normalized = normalizeTripHeader(cell.value);
      if (normalized) (headers[normalized] ||= []).push(columnNumber);
    });
    if (headers.vehicleno?.length || headers.vehiclenumber?.length || headers.registrationno?.length) {
      return { rowNumber, headers };
    }
  }
  return null;
}

function getTripHeaderColumn(headers, names, occurrence = 0) {
  for (const name of names) {
    const columns = headers[normalizeTripHeader(name)];
    if (columns?.[occurrence]) return columns[occurrence];
  }
  return null;
}

// Column numbers of a group label (e.g. "Unload Turn") written in the rows above the header row.
function findTripGroupColumns(worksheet, headerRowNumber, label) {
  const target = normalizeTripHeader(label);
  const columns = [];
  for (let rowNumber = 1; rowNumber < headerRowNumber; rowNumber += 1) {
    worksheet.getRow(rowNumber).eachCell({ includeEmpty: false }, (cell, columnNumber) => {
      if (normalizeTripHeader(cell.value) === target) columns.push(columnNumber);
    });
  }
  return columns;
}

function parseTripWorkbookRows(workbook) {
  const rows = [];
  workbook.worksheets.forEach((worksheet) => {
    const header = findTripHeaderRow(worksheet);
    if (!header) return;
    const vehicleColumn = getTripHeaderColumn(header.headers, ['Vehicle No.', 'Vehicle Number', 'Vehicle', 'Vehicle No'], 0);
    const advanceAmountColumn = getTripHeaderColumn(header.headers, ['Amount'], 0);
    const advanceDateColumn = getTripHeaderColumn(header.headers, ['Advance Date'], 0) || getTripHeaderColumn(header.headers, ['Date'], 0);
    const loadingLocationColumn = getTripHeaderColumn(header.headers, ['Loading Location'], 0);
    const loadingDateColumn = getTripHeaderColumn(header.headers, ['Date of loading', 'Loading Date'], 0);
    const loadingWeightColumn = getTripHeaderColumn(header.headers, ['Loading Weight(ton)', 'Loading Weight'], 0);
    const loadingExpenseColumn = getTripHeaderColumn(header.headers, ['Loading Cleaner Expense', 'Cleaner Expense'], 0);
    const parkingColumn = getTripHeaderColumn(header.headers, ['Parking'], 0);
    const dieselVolumeColumn = getTripHeaderColumn(header.headers, ['Volume', 'Quantity', 'Litres'], 0);
    const dieselAmountColumn = getTripHeaderColumn(header.headers, ['Total Value'], 0);
    const paymentMethodColumn = getTripHeaderColumn(header.headers, ['Payment Method'], 0);
    const tankFillColumn = getTripHeaderColumn(header.headers, ['Tank Fill'], 0);
    const odometerColumn = getTripHeaderColumn(header.headers, ['Odometer reading', 'Odometer'], 0);
    const dieselDateColumn = getTripHeaderColumn(header.headers, ['Diesel Date'], 0) || getTripHeaderColumn(header.headers, ['Date'], 1);
    const rtoAmountColumn = getTripHeaderColumn(header.headers, ['Amount'], 1);
    // The RTO date sits in the column right after the RTO Amount (its header is a plain "Date").
    const rtoDateColumn = getTripHeaderColumn(header.headers, ['RTO Date'], 0) || (rtoAmountColumn ? rtoAmountColumn + 1 : null);
    // Three Category / Amount(Rs) / Expenses Date groups; an unlabeled date falls back to the column right after its Amount.
    const otherExpenseColumns = [0, 1, 2].map((occurrence) => {
      const amountColumn = getTripHeaderColumn(header.headers, ['Amount(Rs)'], occurrence);
      return {
        categoryColumn: getTripHeaderColumn(header.headers, ['Category'], occurrence),
        amountColumn,
        dateColumn: getTripHeaderColumn(header.headers, ['Expenses Date'], occurrence) || (amountColumn ? amountColumn + 1 : null),
      };
    });
    // The "Unload Turn" group label (above the header row) covers the Unload Turn number ("Turn") and date ("Date").
    const unTurnGroupColumns = findTripGroupColumns(worksheet, header.rowNumber, 'Unload Turn');
    const unTurnStartColumn = unTurnGroupColumns.length ? Math.min(...unTurnGroupColumns) : null;
    const turnColumns = header.headers[normalizeTripHeader('Turn')] || [];
    const unTurnDateColumns = header.headers[normalizeTripHeader('Date')] || [];
    // Without the group label, the sheet's first "Turn" column is the Unload Turn number when there are two.
    const unTurnNumberColumn = unTurnStartColumn
      ? turnColumns.find((column) => column >= unTurnStartColumn) || null
      : (turnColumns.length > 1 ? turnColumns[0] : null);
    // The other "Turn" column is the Load Turn number.
    const turnNumberColumn = turnColumns.find((column) => column !== unTurnNumberColumn) || null;
    const namedUnloadTurnDateColumn = getTripHeaderColumn(header.headers, ['Unload Turn Date'], 0);
    const unloadTurnDateColumn = namedUnloadTurnDateColumn || (unTurnStartColumn
      ? unTurnDateColumns.find((column) => column >= unTurnStartColumn) || null
      : getTripHeaderColumn(header.headers, ['Date'], 3));
    const corporationColumn = getTripHeaderColumn(header.headers, ['Corporation'], 0);
    const stateColumn = getTripHeaderColumn(header.headers, ['State'], 0);
    const unloadingLocationColumn = getTripHeaderColumn(header.headers, ['Unloading Location'], 0);
    const unloadingWeightColumn = getTripHeaderColumn(header.headers, ['Unloading Weight'], 0);
    const unloadingDateColumn = getTripHeaderColumn(header.headers, ['Unloading Date'], 0);
    const fillingOrderColumn = getTripHeaderColumn(header.headers, ['Fillion Oder Loaction', 'Filling Oder Location', 'Filling Order Location'], 0);
    const unTurnDateColumn = getTripHeaderColumn(header.headers, ['Turn Date'], 0);
    const unTurnTimeColumn = getTripHeaderColumn(header.headers, ['Turn Time'], 0);
    const tripKmColumn = getTripHeaderColumn(header.headers, ['Trip KM (Two Way)', 'Trip KM'], 0);
    const returnKmColumn = getTripHeaderColumn(header.headers, ['KM Return (Two Way)', 'KM Return'], 0);

    for (let rowNumber = header.rowNumber + 1; rowNumber <= worksheet.rowCount; rowNumber += 1) {
      const row = worksheet.getRow(rowNumber);
      const vehicleNumber = String(getTripCellValue(row, vehicleColumn) || '').trim().toUpperCase();
      if (!vehicleNumber) continue;
      const corporation = String(getTripCellValue(row, corporationColumn) || '').trim();
      const state = String(getTripCellValue(row, stateColumn) || '').trim();
      const unloadingCorporation = state && corporation ? `${corporation}-${state}` : corporation;
      rows.push({
        vehicleNumber,
        advanceAmount: parseTripNumber(getTripCellValue(row, advanceAmountColumn)),
        advanceDate: parseTripDate(getTripCellValue(row, advanceDateColumn)),
        loadingLocation: String(getTripCellValue(row, loadingLocationColumn) || '').trim(),
        loadingDate: parseTripDate(getTripCellValue(row, loadingDateColumn)),
        loadingWeightTons: parseTripNumber(getTripCellValue(row, loadingWeightColumn)),
        loadingExpense: parseTripNumber(getTripCellValue(row, loadingExpenseColumn)),
        parkingExpense: parseTripNumber(getTripCellValue(row, parkingColumn)),
        dieselVolume: parseTripNumber(getTripCellValue(row, dieselVolumeColumn)),
        dieselAmount: parseTripNumber(getTripCellValue(row, dieselAmountColumn)),
        paymentMethod: String(getTripCellValue(row, paymentMethodColumn) || '').trim(),
        tankFill: String(getTripCellValue(row, tankFillColumn) || '').trim(),
        odometerKm: parseTripNumber(getTripCellValue(row, odometerColumn)),
        dieselDate: parseTripDate(getTripCellValue(row, dieselDateColumn)),
        rtoAmount: parseTripNumber(getTripCellValue(row, rtoAmountColumn)),
        rtoDate: parseTripDate(getTripCellValue(row, rtoDateColumn)),
        otherExpenses: otherExpenseColumns.map(({ categoryColumn, amountColumn, dateColumn }) => ({
          description: String(getTripCellValue(row, categoryColumn) || '').trim(),
          amount: parseTripNumber(getTripCellValue(row, amountColumn)),
          date: parseTripDate(getTripCellValue(row, dateColumn)),
        })),
        turnNumber: parseTripNumber(getTripCellValue(row, turnNumberColumn)),
        unTurnNumber: parseTripNumber(getTripCellValue(row, unTurnNumberColumn)),
        // "Load Turn" group (Turn Date + Turn Time) is the load turn; the "Unload Turn" Date is the unload turn.
        turnDate: parseTripDateTime(getTripCellValue(row, unTurnDateColumn), getTripCellValue(row, unTurnTimeColumn)),
        corporation: unloadingCorporation,
        unloadingLocation: String(getTripCellValue(row, unloadingLocationColumn) || '').trim(),
        unloadingWeightTons: parseTripNumber(getTripCellValue(row, unloadingWeightColumn)),
        // Unloading date comes from the "Unloading Date" column, falling back to the Unload Turn date.
        unloadingDate: parseTripDate(getTripCellValue(row, unloadingDateColumn || unloadTurnDateColumn)),
        fillingOrderLocation: String(getTripCellValue(row, fillingOrderColumn) || '').trim(),
        unTurnDate: parseTripDate(getTripCellValue(row, unloadTurnDateColumn)),
        tripKm: parseTripNumber(getTripCellValue(row, tripKmColumn)),
        returnKm: parseTripNumber(getTripCellValue(row, returnKmColumn)),
      });
    }
  });
  return rows;
}

function normalizeRouteKmTable(rows) {
  if (!Array.isArray(rows)) throw new Error('routeKmTable must be an array');
  return rows.map((row, index) => ({
    loadingLocation: String(row?.loadingLocation || '').trim(),
    corporation: String(row?.corporation || '').trim(),
    unloadingLocation: String(row?.unloadingLocation || '').trim(),
    km: Number(row?.km),
    id: row?.id || `row-${index}`,
  })).filter((row) => {
    const hasRequiredFields = row.loadingLocation && row.unloadingLocation && row.corporation && Number.isFinite(row.km) && row.km >= 0;
    return hasRequiredFields;
  }).sort((left, right) => (
    left.corporation.localeCompare(right.corporation, undefined, { sensitivity: 'base' }) ||
    left.unloadingLocation.localeCompare(right.unloadingLocation, undefined, { sensitivity: 'base' })
  ));
}

// Synchronous read of the cached table (loaded from Mongo at startup) - used by trip and salary code.
function loadRouteKmTable() {
  return normalizeRouteKmTable(settings.getRouteKmTable());
}

async function persistRouteKmTable(rows) {
  return settings.saveRouteKmTable(normalizeRouteKmTable(rows || []));
}

// State is optional on upload: files from before the split have only a combined Corporation column (IOC-KA).
const ROUTE_KM_COLUMNS = [
  { key: 'loadingLocation', header: 'Loading Location', width: 28 },
  { key: 'unloadingLocation', header: 'Unloading Location', width: 28 },
  { key: 'corporation', header: 'Corporation', width: 16 },
  { key: 'state', header: 'State', width: 10, optional: true },
  { key: 'km', header: 'KM', width: 10 },
];

// Unlike parseTripNumber, this rejects text such as "abc" (returns NaN) instead of turning it into 0.
function parseRouteKmNumber(value) {
  if (value == null || value === '') return null;
  const raw = typeof value === 'object' && value.result != null ? value.result : value;
  const text = String(raw).replace(/,/g, '').trim();
  if (!text) return null;
  const number = Number(text);
  return Number.isFinite(number) ? number : NaN;
}

// Reads the first sheet. The header row is searched in the first 10 rows; every non-blank row after it
// must have all four values, otherwise it is reported so the upload can be rejected as a whole.
function parseRouteKmWorkbook(workbook) {
  const worksheet = workbook.worksheets[0];
  if (!worksheet) return { rows: [], errors: [{ row: 1, message: 'The workbook has no sheets' }] };

  let columns = null;
  let headerRowNumber = 0;
  for (let rowNumber = 1; rowNumber <= Math.min(worksheet.rowCount, 10) && !columns; rowNumber += 1) {
    const row = worksheet.getRow(rowNumber);
    const found = {};
    for (let col = 1; col <= row.cellCount; col += 1) {
      const headerKey = normalizeTripHeader(getTripCellValue(row, col));
      const column = ROUTE_KM_COLUMNS.find((entry) => normalizeTripHeader(entry.header) === headerKey);
      if (column) found[column.key] = col;
    }
    if (ROUTE_KM_COLUMNS.every((column) => column.optional || found[column.key])) {
      columns = found;
      headerRowNumber = rowNumber;
    }
  }
  if (!columns) {
    return { rows: [], errors: [{ row: 1, message: 'Header row must contain Loading Location, Unloading Location, Corporation and KM' }] };
  }

  const rows = [];
  const errors = [];
  for (let rowNumber = headerRowNumber + 1; rowNumber <= worksheet.rowCount; rowNumber += 1) {
    const row = worksheet.getRow(rowNumber);
    const text = (key) => (columns[key] ? String(getTripCellValue(row, columns[key]) ?? '').trim() : '');
    const state = text('state');
    const corporation = text('corporation');
    const values = {
      loadingLocation: text('loadingLocation'),
      unloadingLocation: text('unloadingLocation'),
      corporation: state && corporation ? `${corporation}-${state}` : corporation,
      km: parseRouteKmNumber(getTripCellValue(row, columns.km)),
    };
    if (!values.loadingLocation && !values.unloadingLocation && !values.corporation && values.km == null) continue;

    if (!values.loadingLocation || !values.unloadingLocation || !values.corporation || !Number.isFinite(values.km) || values.km < 0) {
      errors.push({ row: rowNumber, message: 'Loading Location, Unloading Location, Corporation and a KM of 0 or more are required' });
    } else {
      rows.push(values);
    }
  }
  return { rows: normalizeRouteKmTable(rows), errors };
}

function buildLocationOptions(rows = loadRouteKmTable()) {
  const tableRows = Array.isArray(rows) ? rows : [];
  const sortLocations = (locations) => Array.from(new Set(locations.filter(Boolean)))
    .sort((left, right) => left.localeCompare(right, undefined, { sensitivity: 'base' }));
  const loadingFromTable = tableRows.map((row) => String(row?.loadingLocation || '').trim());
  const unloadingFromTable = tableRows.map((row) => String(row?.unloadingLocation || '').trim());

  if (tableRows.length > 0) {
    return {
      loadingLocations: sortLocations([...loadingFromTable, ...unloadingFromTable]),
      unloadingLocations: sortLocations([...loadingFromTable, ...unloadingFromTable]),
    };
  }

  return {
    loadingLocations: Array.from(new Set(Array.isArray(LOADING_LOCATIONS) ? LOADING_LOCATIONS : [])),
    unloadingLocations: Array.from(new Set(Array.isArray(UNLOADING_LOCATIONS) ? UNLOADING_LOCATIONS : [])),
  };
}

function normalizeShortageRates(rows) {
  if (!Array.isArray(rows)) throw new Error('shortageRates must be an array');
  return rows.map((row, index) => {
    const source = (row && typeof row === 'object') ? row : { amountPerKg: row };
    const name = String(source?.name || 'Shortage').trim() || 'Shortage';
    const amountPerKg = Number(source?.amountPerKg);
    if (!Number.isFinite(amountPerKg) || amountPerKg < 0) return null;
    return {
      id: source?.id || `shortage-${index}`,
      name,
      amountPerKg,
    };
  }).filter(Boolean);
}

router.normalizeRouteKmTable = normalizeRouteKmTable;
router.loadRouteKmTable = loadRouteKmTable;
router.persistRouteKmTable = persistRouteKmTable;
router.buildLocationOptions = buildLocationOptions;

router.post('/detect-trip-statement', requireRole(ROLES.SUPER_ADMIN, ROLES.CUSTOMER_ADMIN), tripStatementUpload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'A trip statement file is required' });
  const text = await extractStatementText(req.file);
  const type = detectTripStatementType(req.file.originalname, text);
  res.json({ type, originalName: req.file.originalname });
});

// A statement can cover several vehicles, so it is scoped by customer and month.
// Customer admins always use their own customer; super admins must pick one.
async function resolveTripStatementCustomer(req, requestedCustomerId) {
  if (req.user.role === ROLES.CUSTOMER_ADMIN) {
    if (!req.user.customer) return { error: { status: 403, message: 'Your account has no customer assigned' } };
    if (requestedCustomerId && String(requestedCustomerId) !== String(req.user.customer)) {
      return { error: { status: 403, message: 'The customer does not belong to your account' } };
    }
    return { customerId: String(req.user.customer) };
  }
  if (!mongoose.Types.ObjectId.isValid(requestedCustomerId)) {
    return { error: { status: 400, message: 'A valid customer is required' } };
  }
  const customer = await Customer.findById(requestedCustomerId).select('_id');
  if (!customer) return { error: { status: 404, message: 'Customer not found' } };
  return { customerId: String(customer._id) };
}

router.post('/trip-statement', requireRole(ROLES.SUPER_ADMIN, ROLES.CUSTOMER_ADMIN), tripStatementUpload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'A trip statement file is required' });
  const { customerId: requestedCustomerId, month } = req.body;
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(month || ''))) {
    return res.status(400).json({ error: 'A valid month (YYYY-MM) is required' });
  }
  if (!isStatementMonthEditable(month)) {
    return res.status(403).json({ error: STATEMENT_EDIT_ERROR });
  }
  const scope = await resolveTripStatementCustomer(req, requestedCustomerId);
  if (scope.error) return res.status(scope.error.status).json({ error: scope.error.message });
  const customerId = scope.customerId;

  const extension = path.extname(req.file.originalname).toLowerCase();
  let format;
  let contentType;
  if (extension === '.pdf' && req.file.buffer.subarray(0, 5).toString('ascii') === '%PDF-') {
    format = 'pdf';
    contentType = 'application/pdf';
  } else if (['.xls', '.xlsx'].includes(extension) && getSpreadsheetFormat(req.file.buffer) === extension.slice(1)) {
    format = extension.slice(1);
    contentType = format === 'xls' ? XLS_CONTENT_TYPE : XLSX_CONTENT_TYPE;
  } else if (extension === '.csv') {
    format = 'csv';
    contentType = 'text/csv';
  } else {
    return res.status(400).json({ error: 'Upload a valid PDF, Excel .xls/.xlsx, or CSV statement' });
  }

  const fileHash = crypto.createHash('sha256').update(req.file.buffer).digest('hex');
  const safeName = path.basename(req.file.originalname).replace(/[\\/"]/g, '_');
  // A file with the same name for this customer and month replaces the earlier upload: the old statements and their trips are removed.
  const sameNameStatements = await TripStatement.find({
    customer: customerId,
    month,
    originalName: safeName,
  }).select('_id');
  const replaced = sameNameStatements.length > 0;
  if (replaced) {
    const oldIds = sameNameStatements.map((statement) => statement._id);
    await Trip.deleteMany({ tripStatement: { $in: oldIds } });
    await TripStatement.deleteMany({ _id: { $in: oldIds } });
  }
  const existingTripStatement = await TripStatement.findOne({
    customer: customerId,
    month,
    fileHash,
  }).select('_id');
  if (existingTripStatement) {
    return res.status(409).json({ error: 'This exact statement file has already been uploaded for this customer.' });
  }
  const upload = await TripStatement.create({
    customer: customerId,
    month,
    originalName: safeName,
    contentType,
    fileData: req.file.buffer,
    fileHash,
    uploadedBy: req.user.id,
  });
  return res.status(201).json({
    type: 'trip',
    replaced,
    upload: { _id: upload._id, originalName: upload.originalName },
  });
});

router.get('/trip-statements', requireRole(ROLES.SUPER_ADMIN, ROLES.CUSTOMER_ADMIN), async (req, res) => {
  const { customerId: requestedCustomerId, month } = req.query;
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(month || ''))) {
    return res.status(400).json({ error: 'A valid customer and month are required' });
  }
  const scope = await resolveTripStatementCustomer(req, requestedCustomerId);
  if (scope.error) return res.status(scope.error.status).json({ error: scope.error.message });
  const uploads = await TripStatement.find({
    customer: scope.customerId,
    month,
  }).sort({ createdAt: -1, _id: -1 }).select('_id originalName contentType createdAt');
  res.json({ uploads });
});

router.post('/trip-statements/:statementId/create-trips', requireRole(ROLES.SUPER_ADMIN, ROLES.CUSTOMER_ADMIN), async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.statementId)) {
    return res.status(400).json({ error: 'Invalid trip statement' });
  }
  const statement = await TripStatement.findById(req.params.statementId).select('+fileData');
  if (!statement) return res.status(404).json({ error: 'Trip statement not found' });
  if (req.user.role === ROLES.CUSTOMER_ADMIN && String(statement.customer) !== String(req.user.customer)) {
    return res.status(403).json({ error: 'You do not have permission to use this file' });
  }

  const result = await createTripsFromStatement(statement, req.user);
  if (result.error) return res.status(result.error.status).json({ error: result.error.message });
  res.status(result.created.length ? 201 : 200).json({
    created: result.created,
    skipped: result.skipped,
    createdCount: result.created.length,
  });
});

function buildImportedOtherExpenses(row) {
  return row.otherExpenses
    .filter((entry) => entry.amount != null && entry.amount >= 0)
    .map((entry) => ({
      description: entry.description,
      amount: entry.amount,
      date: entry.date || row.loadingDate || new Date(),
    }));
}

function isCompleteImportedTrip(row) {
  return Boolean(
    row.loadingLocation
    && row.loadingDate
    && row.unloadingLocation
    && row.unloadingDate
    && row.turnNumber != null
    && row.turnDate
  );
}

// Entry identity for re-imports: the same amount/volume on the same day is the same entry.
function dayKey(value) {
  return value ? new Date(value).toISOString().slice(0, 10) : '';
}

function sameMoneyEntry(saved, entry) {
  return Number(saved.amount) === Number(entry.amount) && dayKey(saved.date) === dayKey(entry.date);
}

function sameDieselEntry(saved, entry) {
  return Number(saved.volumeLitres) === Number(entry.volumeLitres)
    && Number(saved.amount) === Number(entry.amount)
    && dayKey(saved.filledAt) === dayKey(entry.filledAt);
}

function sameOtherExpense(saved, entry) {
  return saved.description === entry.description
    && Number(saved.amount) === Number(entry.amount)
    && dayKey(saved.date) === dayKey(entry.date);
}

function addMissingEntries(target, entries, same) {
  for (const entry of entries) {
    if (!target.some((saved) => same(saved, entry))) target.push(entry);
  }
}

function allEntriesSaved(entries, savedEntries, same) {
  return entries.every((entry) => savedEntries.some((saved) => same(saved, entry)));
}

// Day-level check: the row's date (loading, diesel, advance or RTO) must fall between the trip's loading date
// and its turn/unloading date. A trip without a loading date, or a row without any date, can't be ruled out.
function isRowDateInsideTrip(row, trip) {
  const rowDate = row.loadingDate || row.dieselDate || row.advanceDate || row.rtoDate;
  if (!rowDate || !trip.loadingDate) return true;
  return isEntryDateInsideTrip(rowDate, trip);
}

// A trip covers the dates from its loading date to its turn/unloading date (open-ended while no end date is set).
function isEntryDateInsideTrip(value, trip) {
  if (!trip.loadingDate) return false;
  const day = (date) => new Date(date).toISOString().slice(0, 10);
  const date = day(value);
  if (date < day(trip.loadingDate)) return false;
  const endDate = trip.turnDate || trip.unloadingDate || trip.unTurnDate;
  return !endDate || date <= day(endDate);
}

// An advance, diesel or RTO entry belongs to the trip from its loading date up to the day before the vehicle's next loading date.
function tripForEntryDate(value, trips) {
  const day = (date) => new Date(date).toISOString().slice(0, 10);
  const date = day(value);
  const byLoading = trips
    .filter((trip) => trip.loadingDate)
    .sort((left, right) => new Date(left.loadingDate) - new Date(right.loadingDate));
  return byLoading.find((trip, index) => {
    if (date < day(trip.loadingDate)) return false;
    const next = byLoading[index + 1];
    return !next || date < day(next.loadingDate);
  }) || null;
}

async function createTripsFromStatement(statement, user) {
  let workbook;
  const extension = path.extname(statement.originalName).toLowerCase();
  try {
    if (extension === '.csv') {
      workbook = new ExcelJS.Workbook();
      await workbook.csv.read(Readable.from([statement.fileData]), {
        dateFormats: [],
        parserOptions: { delimiter: ',', ignoreEmpty: true, trim: true },
      });
    } else {
      const format = getSpreadsheetFormat(statement.fileData);
      if (!format) return { error: { status: 400, message: 'The uploaded trip statement is not a valid Excel file' } };
      workbook = await loadSpreadsheetWorkbook(statement.fileData, format);
    }
  } catch (error) {
    return { error: { status: 400, message: 'The uploaded trip statement workbook could not be read' } };
  }

  // One trip per statement row, so a vehicle with several loadings gets several trips.
  const parsedRows = parseTripWorkbookRows(workbook).filter((row) => row.vehicleNumber);
  if (parsedRows.length === 0) {
    return { error: { status: 400, message: 'No vehicle numbers were found in the uploaded trip statement' } };
  }

  const created = [];
  const skipped = [];
  // Trips this run already wrote. A later row of the same statement must not merge into them, or its dates overwrite them.
  const touchedTripIds = new Set();
  for (const row of parsedRows) {
    const vehicleQuery = { vehicleNumber: row.vehicleNumber, customer: statement.customer };
    const vehicle = await Vehicle.findOne(vehicleQuery);
    if (!vehicle) {
      skipped.push({ vehicleNumber: row.vehicleNumber, reason: 'Vehicle not found' });
      continue;
    }

    // A row keeps its own trip: matched by turn number plus loading date (turn numbers repeat within a statement),
    // or by loading date for trips saved before turn numbers were set.
    // Rows with neither a turn number nor a loading date can't identify one trip, so they skip this lookup.
    const existingTrip = (row.turnNumber != null || row.loadingDate) ? await Trip.findOne({
      vehicle: vehicle._id,
      $and: [
        { $or: [{ tripStatement: statement._id }, { importedTripStatements: statement._id }] },
        row.turnNumber != null
          ? { $or: [
            { turnNumber: row.turnNumber, ...(row.loadingDate ? { loadingDate: row.loadingDate } : {}) },
            { turnNumber: null, ...(row.loadingDate ? { loadingDate: row.loadingDate } : {}) },
          ] }
          : { loadingDate: row.loadingDate },
      ],
    }) : null;
    if (existingTrip) {
      // Re-importing a statement refreshes turn fields and adds Other Expenses the trip doesn't have yet (no duplicates).
      existingTrip.set({
        ...(row.turnNumber != null ? { turnNumber: row.turnNumber } : {}),
        ...(row.turnDate ? { turnDate: row.turnDate } : {}),
        ...(row.unTurnNumber != null ? { unTurnNumber: row.unTurnNumber } : {}),
        ...(row.unTurnDate ? { unTurnDate: row.unTurnDate } : {}),
      });
      const missingExpenses = buildImportedOtherExpenses(row).filter((entry) => !existingTrip.otherExpenses.some((saved) => (
        saved.description === entry.description
        && saved.amount === entry.amount
        && new Date(saved.date).getTime() === entry.date.getTime()
      )));
      if (missingExpenses.length) existingTrip.otherExpenses.push(...missingExpenses);
      if (existingTrip.isModified()) {
        await existingTrip.save();
        created.push({ vehicleNumber: row.vehicleNumber, tripId: String(existingTrip._id), action: 'updated' });
        continue;
      }
      skipped.push({ vehicleNumber: row.vehicleNumber, reason: 'Trip already created for this statement' });
      continue;
    }

    // Entry-only rows (advance, diesel, RTO) have no loading date. They join the vehicle's trip whose dates cover
    // the entry date (open or closed), and never create a trip.
    const isEntryRow = !row.loadingDate;
    const completeImportedTrip = isCompleteImportedTrip(row);
    let unfinishedTrip;
    if (isEntryRow) {
      const entryDate = row.dieselDate || row.advanceDate || row.rtoDate
        || row.otherExpenses.find((entry) => entry.amount != null && entry.amount >= 0 && entry.date)?.date;
      const datedTrips = entryDate ? await Trip.find({
        vehicle: vehicle._id,
        loadingDate: { $ne: null },
        status: { $in: [TRIP_STATUS.OPEN, TRIP_STATUS.PENDING_CLOSE, TRIP_STATUS.CLOSED] },
      }) : [];
      unfinishedTrip = tripForEntryDate(entryDate, datedTrips);
      if (!unfinishedTrip) {
        skipped.push({
          vehicleNumber: row.vehicleNumber,
          reason: entryDate ? 'No trip of this vehicle covers the entry date' : 'Entry has no date',
        });
        continue;
      }
    } else {
      const openTrips = await Trip.find({
        vehicle: vehicle._id,
        status: { $in: [TRIP_STATUS.OPEN, TRIP_STATUS.PENDING_CLOSE] },
      });

      if (!completeImportedTrip && openTrips.some((trip) => trip.status === TRIP_STATUS.PENDING_CLOSE)) {
        skipped.push({ vehicleNumber: row.vehicleNumber, reason: 'Vehicle has a trip awaiting close' });
        continue;
      }

      // An open trip absorbs this row when the row's date falls inside the trip's dates (loading date up to turn/unloading date).
      // Complete rows also merge, so one trip can be filled from several statement files (Advance, Diesel, Loading...).
      unfinishedTrip = openTrips.find((trip) => trip.status === TRIP_STATUS.OPEN
        && !touchedTripIds.has(String(trip._id))
        && isRowDateInsideTrip(row, trip));
    }

    const driver = await findCurrentDriverForVehicle(vehicle._id);
    if (!isEntryRow && !driver) {
      skipped.push({ vehicleNumber: row.vehicleNumber, reason: 'Driver not assigned' });
      continue;
    }

    const dieselEntries = [];
    if (row.dieselVolume != null && row.dieselVolume > 0) {
      const amount = row.dieselAmount != null && row.dieselAmount >= 0
        ? row.dieselAmount
        : 0;
      const paymentText = row.paymentMethod.toLowerCase();
      const paymentMethod = paymentText.includes('cash') ? 'cash' : 'diesel_card';
      dieselEntries.push({
        volumeLitres: row.dieselVolume,
        ratePerLitre: row.dieselVolume > 0 ? amount / row.dieselVolume : 0,
        amount,
        paymentMethod,
        loadingPointTankFill: /yes|y|true|✔|check/.test(row.tankFill.toLowerCase()),
        ...(row.odometerKm != null ? { odometerKm: row.odometerKm } : {}),
        filledAt: row.dieselDate || row.loadingDate || new Date(),
      });
    }

    const driverAdvances = [];
    if (row.advanceAmount != null && row.advanceAmount >= 0) {
      driverAdvances.push({
        amount: row.advanceAmount,
        date: row.advanceDate || row.loadingDate || new Date(),
      });
    }

    const rtoEntries = [];
    if (row.rtoAmount != null && row.rtoAmount >= 0) {
      rtoEntries.push({
        amount: row.rtoAmount,
        date: row.rtoDate || row.loadingDate || new Date(),
      });
    }

    const otherExpenses = buildImportedOtherExpenses(row);

    // A row whose entries are already saved on a trip from this statement is not added again (e.g. Create trip clicked twice).
    const ownEntryCount = driverAdvances.length + dieselEntries.length + rtoEntries.length + otherExpenses.length;
    if (ownEntryCount > 0) {
      const linkedTrips = await Trip.find({
        vehicle: vehicle._id,
        $or: [{ tripStatement: statement._id }, { importedTripStatements: statement._id }],
      }).select('driverAdvances dieselEntries rtoEntries otherExpenses').lean();
      const savedEntries = (field) => linkedTrips.flatMap((trip) => trip[field] || []);
      const alreadyImported = allEntriesSaved(driverAdvances, savedEntries('driverAdvances'), sameMoneyEntry)
        && allEntriesSaved(dieselEntries, savedEntries('dieselEntries'), sameDieselEntry)
        && allEntriesSaved(rtoEntries, savedEntries('rtoEntries'), sameMoneyEntry)
        && allEntriesSaved(otherExpenses, savedEntries('otherExpenses'), sameOtherExpense);
      if (alreadyImported) {
        skipped.push({ vehicleNumber: row.vehicleNumber, reason: 'Entries already added from this statement' });
        continue;
      }
    }

    const tripData = {
      customer: vehicle.customer,
      vehicle: vehicle._id,
      tripStatement: statement._id,
      tripStatementName: statement.originalName,
      createdBy: user.id,
      status: completeImportedTrip ? TRIP_STATUS.CLOSED : TRIP_STATUS.OPEN,
      ...(completeImportedTrip ? { closedAt: row.turnDate } : {}),
      ...(row.loadingLocation ? { loadingLocation: row.loadingLocation } : {}),
      ...(row.loadingDate ? { loadingDate: row.loadingDate } : {}),
      ...(row.loadingWeightTons != null ? { loadingWeightTons: row.loadingWeightTons } : {}),
      ...(row.loadingExpense != null ? { loadingExpense: row.loadingExpense } : {}),
      ...(row.parkingExpense != null ? { parkingExpense: row.parkingExpense } : {}),
      ...(row.corporation ? { unloadingCorporation: row.corporation } : {}),
      ...(row.unloadingLocation ? { unloadingLocation: row.unloadingLocation } : {}),
      ...(row.unloadingWeightTons != null ? { unloadingWeightTons: row.unloadingWeightTons } : {}),
      ...(row.unloadingDate ? { unloadingDate: row.unloadingDate } : {}),
      // A blank or 0 statement value is not an override, so the KM table route distance applies.
      ...(row.tripKm > 0 ? { tripKmOverride: row.tripKm } : {}),
      ...(row.returnKm != null ? { manualKmReturn: row.returnKm / 2 } : {}),
      ...(row.turnNumber != null ? { turnNumber: row.turnNumber } : {}),
      ...(row.turnDate ? { turnDate: row.turnDate } : {}),
      ...(row.fillingOrderLocation ? { fillingOrderLocation: row.fillingOrderLocation } : {}),
      ...(row.unTurnNumber != null ? { unTurnNumber: row.unTurnNumber } : {}),
      ...(row.unTurnDate ? { unTurnDate: row.unTurnDate } : {}),
      ...(driverAdvances.length ? { driverAdvances } : {}),
      ...(dieselEntries.length ? { dieselEntries } : {}),
      ...(rtoEntries.length ? { rtoEntries } : {}),
      ...(otherExpenses.length ? { otherExpenses } : {}),
    };

    if (unfinishedTrip) {
      if (row.loadingLocation) unfinishedTrip.loadingLocation = row.loadingLocation;
      if (row.loadingDate) unfinishedTrip.loadingDate = row.loadingDate;
      if (row.loadingWeightTons != null) unfinishedTrip.loadingWeightTons = row.loadingWeightTons;
      if (row.loadingExpense != null) unfinishedTrip.loadingExpense = row.loadingExpense;
      if (row.parkingExpense != null) unfinishedTrip.parkingExpense = row.parkingExpense;
      if (row.corporation) unfinishedTrip.unloadingCorporation = row.corporation;
      if (row.unloadingLocation) unfinishedTrip.unloadingLocation = row.unloadingLocation;
      if (row.unloadingWeightTons != null) unfinishedTrip.unloadingWeightTons = row.unloadingWeightTons;
      if (row.unloadingDate) unfinishedTrip.unloadingDate = row.unloadingDate;
      if (row.tripKm > 0) unfinishedTrip.tripKmOverride = row.tripKm;
      if (row.returnKm != null) unfinishedTrip.manualKmReturn = row.returnKm / 2;
      if (row.turnNumber != null) unfinishedTrip.turnNumber = row.turnNumber;
      if (row.unTurnNumber != null) unfinishedTrip.unTurnNumber = row.unTurnNumber;
      if (row.turnDate) unfinishedTrip.turnDate = row.turnDate;
      if (row.fillingOrderLocation) unfinishedTrip.fillingOrderLocation = row.fillingOrderLocation;
      if (row.unTurnDate) unfinishedTrip.unTurnDate = row.unTurnDate;
      if (completeImportedTrip) {
        unfinishedTrip.status = TRIP_STATUS.CLOSED;
        unfinishedTrip.closedAt = row.turnDate;
      }
      if (!unfinishedTrip.tripStatement) unfinishedTrip.tripStatement = statement._id;
      if (!unfinishedTrip.tripStatementName) unfinishedTrip.tripStatementName = statement.originalName;
      unfinishedTrip.importedTripStatements.addToSet(statement._id);
      addMissingEntries(unfinishedTrip.driverAdvances, driverAdvances, sameMoneyEntry);
      addMissingEntries(unfinishedTrip.dieselEntries, dieselEntries, sameDieselEntry);
      addMissingEntries(unfinishedTrip.rtoEntries, rtoEntries, sameMoneyEntry);
      addMissingEntries(unfinishedTrip.otherExpenses, otherExpenses, sameOtherExpense);
      await unfinishedTrip.save();
      touchedTripIds.add(String(unfinishedTrip._id));
      created.push({ vehicleNumber: row.vehicleNumber, tripId: String(unfinishedTrip._id), action: 'updated' });
      continue;
    }

    const trip = await Trip.create(tripData);
    touchedTripIds.add(String(trip._id));
    created.push({ vehicleNumber: row.vehicleNumber, tripId: String(trip._id), action: 'created' });
  }
  return { created, skipped };
}

router.get('/trip-statements/:statementId/file', async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.statementId)) {
    return res.status(400).json({ error: 'Invalid trip statement' });
  }
  const upload = await TripStatement.findById(req.params.statementId).select('+fileData');
  if (!upload) return res.status(404).json({ error: 'Trip statement not found' });
  if (req.user.role === ROLES.CUSTOMER_ADMIN && String(upload.customer) !== String(req.user.customer)) {
    return res.status(403).json({ error: 'You do not have permission to access this file' });
  }
  res.setHeader('Content-Type', upload.contentType);
  res.setHeader('Content-Disposition', `attachment; filename="${upload.originalName.replace(/[\\"]/g, '_')}"`);
  res.send(upload.fileData);
});

router.delete('/trip-statements/:statementId', requireRole(ROLES.SUPER_ADMIN, ROLES.CUSTOMER_ADMIN), async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.statementId)) {
    return res.status(400).json({ error: 'Invalid trip statement' });
  }
  const upload = await TripStatement.findById(req.params.statementId).select('_id customer month');
  if (!upload) return res.status(404).json({ error: 'Trip statement not found' });
  if (req.user.role === ROLES.CUSTOMER_ADMIN && String(upload.customer) !== String(req.user.customer)) {
    return res.status(403).json({ error: 'You do not have permission to delete this file' });
  }
  if (!isStatementMonthEditable(upload.month)) {
    return res.status(403).json({ error: STATEMENT_EDIT_ERROR });
  }
  const deletedTrips = await Trip.deleteMany({ tripStatement: upload._id });
  await TripStatement.deleteOne({ _id: upload._id });
  res.json({
    message: 'Trip statement deleted successfully.',
    deletedId: String(upload._id),
    deletedTripCount: deletedTrips.deletedCount || 0,
  });
});

// Public-ish (still requires login) so both the website and mobile app pull
// dropdown options from one place instead of hardcoding them per-client.
router.get('/', (req, res) => {
  // Only the customer's uploaded KM table is used; a super admin without a customer gets none unless customerId is passed.
  const routeKmTable = routeKmTableForCustomer(req.user?.customer || req.query.customerId);
  const { loadingLocations, unloadingLocations } = buildLocationOptions(routeKmTable);
  const verificationSamples = settings.getVerificationSampleExcel();
  res.json({
    loadingLocations,
    unloadingLocations,
    routeKmTable,
    mobileAppUrl: settings.getMobileAppUrl(),
    shortageRates: settings.getShortageRates(),
    verificationSamples: verificationSamples.map((sample) => ({
      id: sample.id,
      originalName: sample.originalName,
      sampleType: sample.sampleType || '',
    })),
  });
});

router.get('/verification-sample', async (req, res) => {
  const uploaded = settings.getVerificationSampleExcel();
  if (uploaded.length > 0) {
    const sample = uploaded[uploaded.length - 1];
    res.setHeader('Content-Disposition', `attachment; filename="${sample.originalName || 'verification-sample.xlsx'}"`);
    res.setHeader('Content-Type', sample.contentType || XLSX_CONTENT_TYPE);
    return res.send(Buffer.from(sample.data, 'base64'));
  }

  const buffer = await buildDefaultVerificationSample();
  res.setHeader('Content-Disposition', 'attachment; filename="verification-sample.xlsx"');
  res.setHeader('Content-Type', XLSX_CONTENT_TYPE);
  res.send(buffer);
});

router.get('/verification-sample/:sampleId', (req, res) => {
  const sample = settings.getVerificationSampleExcel().find((entry) => entry.id === req.params.sampleId);
  if (!sample?.data) return res.status(404).json({ error: 'Sample Excel file not found' });
  res.setHeader('Content-Disposition', `attachment; filename="${sample.originalName || 'verification-sample.xlsx'}"`);
  res.setHeader('Content-Type', sample.contentType || XLSX_CONTENT_TYPE);
  res.send(Buffer.from(sample.data, 'base64'));
});

router.post('/verification-sample', requireRole(ROLES.SUPER_ADMIN), sampleUpload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'An Excel .xls or .xlsx sample file is required' });
  const extension = path.extname(req.file.originalname).toLowerCase();
  const format = getSpreadsheetFormat(req.file.buffer);
  if (!format || format !== extension.slice(1)) {
    return res.status(400).json({ error: 'Upload a valid Excel .xls or .xlsx file' });
  }

  const originalName = path.basename(req.file.originalname).replace(/[^\w.\- ()]/g, '_');
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  const sample = {
    id,
    originalName,
    sampleType: String(req.body?.sampleType || '').trim().slice(0, 100),
    contentType: format === 'xls' ? XLS_CONTENT_TYPE : XLSX_CONTENT_TYPE,
    data: req.file.buffer.toString('base64'),
  };
  await settings.saveVerificationSampleExcel(sample);
  res.json({ message: 'Sample Excel uploaded successfully.', id, originalName });
});

router.delete('/verification-sample/:sampleId', requireRole(ROLES.SUPER_ADMIN), async (req, res) => {
  const existing = settings.getVerificationSampleExcel().find((sample) => sample.id === req.params.sampleId);
  if (!existing) return res.status(404).json({ error: 'Sample Excel file not found' });
  await settings.deleteVerificationSampleExcel(req.params.sampleId);
  res.json({ message: 'Sample Excel deleted successfully.', deletedId: req.params.sampleId });
});

router.put('/mobile-app-url', requireRole(ROLES.SUPER_ADMIN), rules.mobileAppUrl, async (req, res) => {
  const mobileAppUrl = await settings.saveMobileAppUrl(req.body.mobileAppUrl || '');
  res.json({ mobileAppUrl });
});

router.put('/shortage-rates', requireRole(ROLES.SUPER_ADMIN), async (req, res) => {
  try {
    const shortageRates = await settings.saveShortageRates(normalizeShortageRates(req.body?.shortageRates || []));
    res.json({ shortageRates });
  } catch (err) {
    res.status(400).json({ error: err.message || 'Failed to update shortage rates' });
  }
});

router.parseTripWorkbookRows = parseTripWorkbookRows;
router.isCompleteImportedTrip = isCompleteImportedTrip;
router.isRowDateInsideTrip = isRowDateInsideTrip;
router.isEntryDateInsideTrip = isEntryDateInsideTrip;
router.tripForEntryDate = tripForEntryDate;
router.addMissingEntries = addMissingEntries;
router.sameMoneyEntry = sameMoneyEntry;
router.parseRouteKmWorkbook = parseRouteKmWorkbook;

module.exports = router;
