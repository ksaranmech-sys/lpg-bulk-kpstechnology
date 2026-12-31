const crypto = require('crypto');
const mongoose = require('mongoose');
const path = require('path');
const TollChargeCalculation = require('../models/TollChargeCalculation');
const Vehicle = require('../models/Vehicle');
const { ROLES } = require('../config/constants');
const { STATEMENT_EDIT_ERROR, isStatementMonthEditable } = require('../utils/tripEditPolicy');
const { parseTollChargeRecords } = require('../utils/advanceVerification');
const {
  XLSX_CONTENT_TYPE,
  XLS_CONTENT_TYPE,
  getSpreadsheetFormat,
} = require('../utils/spreadsheet');

const CSV_CONTENT_TYPE = 'text/csv';
const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;
const TOLL_RECORDS_PARSER_VERSION = 10;

function getFileFormat(file) {
  const extension = path.extname(file.originalname).toLowerCase();
  if (extension === '.pdf' && file.buffer.subarray(0, 5).toString('ascii') === '%PDF-') {
    return { format: 'pdf', contentType: 'application/pdf' };
  }
  if (['.xls', '.xlsx'].includes(extension) && getSpreadsheetFormat(file.buffer) === extension.slice(1)) {
    return {
      format: extension.slice(1),
      contentType: extension === '.xls' ? XLS_CONTENT_TYPE : XLSX_CONTENT_TYPE,
    };
  }
  if (extension === '.csv') return { format: 'csv', contentType: CSV_CONTENT_TYPE };
  return null;
}

function safeFileName(value) {
  return String(value || 'toll-statement')
    .replace(/[\\/"]/g, '_')
    .split('')
    .map((character) => {
      const code = character.charCodeAt(0);
      return code < 32 || code === 127 ? '_' : character;
    })
    .join('')
    .slice(0, 180) || 'toll-statement';
}

function publicUpload(upload, defaultVehicleNumber = '') {
  const result = upload.toObject();
  delete result.fileData;
  delete result.fileHash;
  delete result.tollRecordsParserVersion;
  result.defaultVehicleNumber = (
    result.vehicle && typeof result.vehicle === 'object' && result.vehicle.vehicleNumber
  ) || defaultVehicleNumber;
  return result;
}

function storedTollRecords(records) {
  return records.map((record) => ({
    date: record.date,
    amount: Number((Math.round(record.amount * 100) / 100).toFixed(2)),
    ...(record.vehicleNumber ? { vehicleNumber: record.vehicleNumber } : {}),
    ...(record.tollRouteName ? { tollRouteName: record.tollRouteName } : {}),
    ...(record.tollPlazaName ? { tollPlazaName: record.tollPlazaName } : {}),
  }));
}

async function reparseLegacyTollUploads({ customer, month }) {
  const legacyUploads = await TollChargeCalculation.find({
    customer,
    month,
    $or: [
      { tollRecordsParserVersion: { $lt: TOLL_RECORDS_PARSER_VERSION } },
      { tollRecordsParserVersion: { $exists: false } },
    ],
  }).select('+fileData');

  for (const upload of legacyUploads) {
    // A stale statement the current parser rejects keeps its stored records and stays on its
    // old version, so one bad file cannot fail the listing (and the calculation that loads it).
    try {
      const fileFormat = getFileFormat({
        originalname: upload.originalName,
        buffer: upload.fileData,
      });
      if (!fileFormat) {
        throw new Error(`Saved toll statement "${upload.originalName}" cannot be reparsed.`);
      }

      const unparsedRows = [];
      const records = await parseTollChargeRecords(upload.fileData, fileFormat.format, unparsedRows);
      upload.tollRecords = storedTollRecords(records);
      upload.unparsedRows = unparsedRows;
      upload.tollRecordsParserVersion = TOLL_RECORDS_PARSER_VERSION;
      await upload.save();
    } catch (reparseError) {
      console.warn('[toll-charges] Could not reparse saved toll statement:', {
        uploadId: String(upload._id),
        originalName: upload.originalName,
        message: reparseError.message,
      });
    }
  }
}

function contentDispositionFileName(value) {
  const fileName = safeFileName(value);
  const fallback = Array.from(fileName)
    .map((character) => {
      const code = character.charCodeAt(0);
      return code < 32 || code > 126 || character === '"' || character === '\\' ? '_' : character;
    })
    .join('');
  const encoded = encodeURIComponent(fileName).replace(/[!'()*]/g, (character) => (
    `%${character.charCodeAt(0).toString(16).toUpperCase()}`
  ));
  return `attachment; filename="${fallback}"; filename*=UTF-8''${encoded}`;
}

async function getAuthorizedVehicle(user, vehicleId) {
  if (!mongoose.Types.ObjectId.isValid(vehicleId)) {
    return { error: { status: 400, message: 'A valid vehicleId is required' } };
  }
  const vehicle = await Vehicle.findById(vehicleId).select('_id customer vehicleNumber');
  if (!vehicle) return { error: { status: 404, message: 'Vehicle not found' } };
  if (user.role === ROLES.CUSTOMER_ADMIN && String(vehicle.customer) !== String(user.customer)) {
    return { error: { status: 403, message: 'Vehicle does not belong to your account' } };
  }
  return { vehicle };
}

async function listTollChargeUploads(req, res) {
  const { vehicleId, month } = req.query;
  if (!vehicleId || !MONTH_PATTERN.test(String(month || ''))) {
    return res.status(400).json({ error: 'vehicleId and a valid month (YYYY-MM) are required' });
  }
  const { vehicle, error } = await getAuthorizedVehicle(req.user, vehicleId);
  if (error) return res.status(error.status).json({ error: error.message });

  const uploadFilter = {
    customer: vehicle.customer,
    month,
  };
  await reparseLegacyTollUploads(uploadFilter);

  const uploads = await TollChargeCalculation.find(uploadFilter)
    .populate('vehicle', 'vehicleNumber')
    .sort({ createdAt: -1, _id: -1 });
  return res.json({ uploads: uploads.map(publicUpload) });
}

async function loadTollChargeUploadsForCustomerMonths(customer, months) {
  for (const month of months) {
    await reparseLegacyTollUploads({ customer, month });
  }
  return TollChargeCalculation.find({ customer, month: { $in: months } })
    .populate('vehicle', 'vehicleNumber')
    .lean();
}

async function createTollChargeUpload(req, res) {
  if (!req.file) return res.status(400).json({ error: 'A PDF, .xls/.xlsx, or .csv toll statement is required' });
  const { vehicleId, month } = req.body;
  if (!MONTH_PATTERN.test(String(month || ''))) {
    return res.status(400).json({ error: 'A valid month (YYYY-MM) is required' });
  }
  if (!isStatementMonthEditable(month)) return res.status(403).json({ error: STATEMENT_EDIT_ERROR });
  const { vehicle, error } = await getAuthorizedVehicle(req.user, vehicleId);
  if (error) return res.status(error.status).json({ error: error.message });

  const fileFormat = getFileFormat(req.file);
  if (!fileFormat) return res.status(400).json({ error: 'Upload a valid PDF, Excel .xls/.xlsx, or CSV file' });

  const fileHash = crypto.createHash('sha256').update(req.file.buffer).digest('hex');
  const existingUpload = await TollChargeCalculation.findOne({ customer: vehicle.customer, fileHash });
  if (existingUpload) {
    return res.status(409).json({ error: 'This exact toll statement file has already been uploaded for this customer.' });
  }

  const unparsedRows = [];
  let records;
  try {
    records = await parseTollChargeRecords(req.file.buffer, fileFormat.format, unparsedRows);
  } catch (parseError) {
    return res.status(400).json({ error: parseError.message || 'The toll statement could not be read' });
  }

  const upload = await TollChargeCalculation.create({
    customer: vehicle.customer,
    vehicle: vehicle._id,
    month,
    originalName: safeFileName(req.file.originalname),
    contentType: fileFormat.contentType,
    fileData: req.file.buffer,
    tollRecords: storedTollRecords(records),
    unparsedRows,
    tollRecordsParserVersion: TOLL_RECORDS_PARSER_VERSION,
    fileHash,
    uploadedBy: req.user.id,
  });
  return res.status(201).json({ upload: publicUpload(upload, vehicle.vehicleNumber) });
}

async function downloadTollChargeUpload(req, res) {
  if (!mongoose.Types.ObjectId.isValid(req.params.verificationId)) {
    return res.status(400).json({ error: 'Invalid toll statement ID' });
  }
  const upload = await TollChargeCalculation.findById(req.params.verificationId).select('+fileData');
  if (!upload) return res.status(404).json({ error: 'Toll statement file not found' });
  if (
    req.user.role === ROLES.CUSTOMER_ADMIN
    && String(upload.customer) !== String(req.user.customer)
  ) {
    return res.status(403).json({ error: 'You do not have permission to access this file' });
  }

  res.setHeader('Content-Type', upload.contentType);
  res.setHeader('Content-Length', upload.fileData.length);
  res.setHeader('Content-Disposition', contentDispositionFileName(upload.originalName));
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.send(upload.fileData);
}

async function deleteTollChargeUpload(req, res) {
  if (!mongoose.Types.ObjectId.isValid(req.params.verificationId)) {
    return res.status(400).json({ error: 'Invalid toll statement ID' });
  }
  const upload = await TollChargeCalculation.findById(req.params.verificationId);
  if (!upload) return res.status(404).json({ error: 'Toll statement file not found' });
  if (
    req.user.role === ROLES.CUSTOMER_ADMIN
    && String(upload.customer) !== String(req.user.customer)
  ) {
    return res.status(403).json({ error: 'You do not have permission to delete this file' });
  }
  if (!isStatementMonthEditable(upload.month)) return res.status(403).json({ error: STATEMENT_EDIT_ERROR });
  await upload.deleteOne();
  return res.json({ message: 'Toll statement file deleted' });
}

module.exports = {
  listTollChargeUploads,
  loadTollChargeUploadsForCustomerMonths,
  createTollChargeUpload,
  downloadTollChargeUpload,
  deleteTollChargeUpload,
};
