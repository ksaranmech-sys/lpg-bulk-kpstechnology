const express = require('express');
const multer = require('multer');
const path = require('path');
const router = express.Router();
const mongoose = require('mongoose');
const { ROLES } = require('../config/constants');
const { requireAuth, requireRole } = require('../middleware/auth');
const rateRevisions = require('../utils/rateRevisions');
const RateKmSheet = require('../models/RateKmSheet');
const metaRoutes = require('./metaRoutes');
const { getSpreadsheetFormat, loadSpreadsheetWorkbook } = require('../utils/spreadsheet');
const { refreshCustomerRouteKm, sheetForDay, sortApplied, effectiveDayOf } = require('../utils/customerRouteKm');
const dieselPrices = require('../utils/dieselPrices');

// Rate files belong to one customer: a customer admin manages their own, a super admin names the
// customer (query or body `customerId`).
function customerIdFor(req) {
  if (req.user.role === ROLES.CUSTOMER_ADMIN) {
    return req.user.customer && typeof req.user.customer === 'object'
      ? (req.user.customer._id || req.user.customer.toString())
      : req.user.customer;
  }
  const customerId = req.query.customerId || req.body?.customerId;
  if (!customerId || !mongoose.isValidObjectId(customerId)) {
    throw Object.assign(new Error('Select a customer to manage its rate file'), { status: 400 });
  }
  return customerId;
}

const rateSheetUpload = multer({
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

// Super admin and customer admin: Rate Management (Excel upload -> Update Rate / Delete).
router.use(requireAuth, requireRole(ROLES.SUPER_ADMIN, ROLES.CUSTOMER_ADMIN));

router.get('/', async (req, res) => {
  try {
    res.json(await rateRevisions.getRateRevisionState(customerIdFor(req)));
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message || 'Failed to load rate management state' });
  }
});

// Stores the sheet as pending. Nothing changes until it is applied.
router.post('/upload', rateSheetUpload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'An Excel .xls or .xlsx file is required' });
  try {
    const customerId = customerIdFor(req);
    await rateRevisions.uploadRateSheet({
      buffer: req.file.buffer,
      fileName: req.file.originalname,
      userId: req.user.id,
      customerId,
    });
    res.json(await rateRevisions.getRateRevisionState(customerId));
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message || 'Failed to upload rate file', ...(err.errors ? { errors: err.errors } : {}) });
  }
});

// Rate KM table: one Excel sheet per customer. An upload is pending until "Update KM Table" applies it from a
// chosen month; the sheet in force for each month is used for trips in that month, and earlier sheets are archived
// (downloadable, and used again only for months before the sheet that replaced them). These routes sit before the
// /:id routes so "km-table" is not read as a revision id.
function summarizeKmSheet(sheet) {
  return {
    id: String(sheet._id),
    fileName: sheet.fileName,
    uploadedAt: sheet.createdAt,
    effectiveDate: effectiveDayOf(sheet),
    appliedAt: sheet.appliedAt || null,
  };
}

async function kmTableState(customerId) {
  const scope = { customer: customerId };
  const select = 'fileName createdAt status effectiveDate effectiveMonth appliedAt';
  const [pending, applied] = await Promise.all([
    RateKmSheet.findOne({ ...scope, status: 'pending' }).select(select).lean(),
    RateKmSheet.find({ ...scope, status: { $ne: 'pending' } }).select(select).lean(),
  ]);
  const inForce = sheetForDay(sortApplied(applied), dieselPrices.istDayKey(new Date()));
  const archive = [...applied].sort((a, b) => new Date(b.appliedAt || b.createdAt || 0) - new Date(a.appliedAt || a.createdAt || 0));
  return {
    pending: pending ? summarizeKmSheet(pending) : null,
    current: inForce ? summarizeKmSheet(inForce) : null,
    archive: archive.map(summarizeKmSheet),
  };
}

router.get('/km-table', async (req, res) => {
  try {
    res.json(await kmTableState(customerIdFor(req)));
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message || 'Failed to load the Rate KM table' });
  }
});

router.post('/km-table/upload', rateSheetUpload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'An Excel .xls or .xlsx file is required' });
  const format = getSpreadsheetFormat(req.file.buffer);
  if (!format) return res.status(400).json({ error: 'Upload a valid Excel .xls or .xlsx file' });
  try {
    const customerId = customerIdFor(req);
    const workbook = await loadSpreadsheetWorkbook(req.file.buffer, format);
    const { rows, errors } = metaRoutes.parseRouteKmWorkbook(workbook);
    if (errors.length) {
      return res.status(400).json({ error: `${errors.length} invalid row(s) found. Nothing was uploaded.`, errors: errors.slice(0, 20) });
    }
    if (!rows.length) return res.status(400).json({ error: 'No route rows found in the file. Nothing was uploaded.' });

    await RateKmSheet.deleteMany({ customer: customerId, status: 'pending' });
    await RateKmSheet.create({
      customer: customerId,
      fileName: req.file.originalname,
      file: req.file.buffer,
      rows,
      status: 'pending',
      uploadedBy: req.user.id,
    });
    res.json(await kmTableState(customerId));
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message || 'Failed to upload the Rate KM table' });
  }
});

// "Update KM Table": applies the pending sheet from the given day (default: today) onwards.
router.post('/km-table/:sheetId/apply', async (req, res) => {
  try {
    const customerId = customerIdFor(req);
    const effectiveDate = req.body?.effectiveDate || dieselPrices.istDayKey(new Date());
    if (!dieselPrices.isDayKey(effectiveDate) || dieselPrices.istDayKey(`${effectiveDate}T00:00:00Z`) !== effectiveDate) {
      return res.status(400).json({ error: 'Apply-from date must be a valid date in YYYY-MM-DD format.' });
    }
    const notFound = { status: 404, error: 'The uploaded KM table was not found. Upload it again.' };
    const sheet = mongoose.isValidObjectId(req.params.sheetId)
      ? await RateKmSheet.findOne({ _id: req.params.sheetId, customer: customerId, status: 'pending' })
      : null;
    if (!sheet) return res.status(notFound.status).json({ error: notFound.error });
    sheet.status = 'applied';
    sheet.effectiveDate = effectiveDate;
    sheet.appliedAt = new Date();
    await sheet.save();
    await refreshCustomerRouteKm(customerId);
    res.json(await kmTableState(customerId));
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message || 'Failed to update the Rate KM table' });
  }
});

router.get('/km-table/:sheetId/download', async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.sheetId)) return res.status(404).json({ error: 'Rate KM table not found' });
    const sheet = await RateKmSheet.findOne({ _id: req.params.sheetId, customer: customerIdFor(req) }).select('+file fileName');
    if (!sheet) return res.status(404).json({ error: 'Rate KM table not found' });
    res.setHeader('Content-Disposition', `attachment; filename="${sheet.fileName.replace(/[\\"]/g, '_')}"`);
    res.send(sheet.file);
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message || 'Failed to download the Rate KM table' });
  }
});

// Deletes a pending sheet, or an archived one (its months then fall back to the sheet before it).
router.delete('/km-table/:sheetId', async (req, res) => {
  try {
    const customerId = customerIdFor(req);
    if (!mongoose.isValidObjectId(req.params.sheetId)) return res.status(404).json({ error: 'Rate KM table not found' });
    const deleted = await RateKmSheet.deleteOne({ _id: req.params.sheetId, customer: customerId });
    if (!deleted.deletedCount) return res.status(404).json({ error: 'Rate KM table not found' });
    await refreshCustomerRouteKm(customerId);
    res.json(await kmTableState(customerId));
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message || 'Failed to delete the Rate KM table' });
  }
});


// Downloads the original Excel file of a pending or archived revision.
router.get('/:id/download', async (req, res) => {
  try {
    const { fileName, buffer } = await rateRevisions.getRateRevisionFile(req.params.id, customerIdFor(req));
    res.setHeader('Content-Disposition', `attachment; filename="${fileName.replace(/[\\"]/g, '_')}"`);
    res.send(buffer);
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message || 'Failed to download the rate file' });
  }
});

// "Update Rate": applies the pending sheet from the given month (default: current month) onwards.
router.post('/:id/apply', async (req, res) => {
  try {
    const customerId = customerIdFor(req);
    await rateRevisions.applyPendingRevision(req.params.id, { customerId, effectiveMonth: req.body?.effectiveMonth || null });
    res.json(await rateRevisions.getRateRevisionState(customerId));
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message || 'Failed to update rate' });
  }
});

// "Delete" before updating: discards the pending file; applied rates are untouched.
router.delete('/:id', async (req, res) => {
  try {
    const customerId = customerIdFor(req);
    await rateRevisions.deletePendingRevision(req.params.id, customerId);
    res.json(await rateRevisions.getRateRevisionState(customerId));
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message || 'Failed to delete uploaded rate file' });
  }
});

// Archived (applied) file: removes it and reverts the rates it had set.
router.delete('/applied/:id', async (req, res) => {
  try {
    const customerId = customerIdFor(req);
    await rateRevisions.deleteAppliedRevision(req.params.id, customerId);
    res.json(await rateRevisions.getRateRevisionState(customerId));
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message || 'Failed to delete archived rate file' });
  }
});


module.exports = router;
