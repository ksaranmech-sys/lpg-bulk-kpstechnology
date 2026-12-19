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
const { setCustomerRouteKm, clearCustomerRouteKm } = require('../utils/customerRouteKm');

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

// Rate KM table: one stored Excel file per customer. Upload, then Download or Delete (not parsed).
// These routes sit before the /:id routes so "km-table" is not read as a revision id.
async function kmTableState(customerId) {
  const sheet = await RateKmSheet.findOne({ customer: customerId }).select('fileName createdAt').lean();
  return { sheet: sheet ? { fileName: sheet.fileName, uploadedAt: sheet.createdAt } : null };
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
    if (await RateKmSheet.exists({ customer: customerId })) {
      return res.status(409).json({ error: 'A Rate KM table is already uploaded. Delete it before uploading another.' });
    }
    const workbook = await loadSpreadsheetWorkbook(req.file.buffer, format);
    const { rows, errors } = metaRoutes.parseRouteKmWorkbook(workbook);
    if (errors.length) {
      return res.status(400).json({ error: `${errors.length} invalid row(s) found. Nothing was uploaded.`, errors: errors.slice(0, 20) });
    }
    if (!rows.length) return res.status(400).json({ error: 'No route rows found in the file. Nothing was uploaded.' });

    await RateKmSheet.create({
      customer: customerId,
      fileName: req.file.originalname,
      file: req.file.buffer,
      rows,
      uploadedBy: req.user.id,
    });
    setCustomerRouteKm(customerId, rows);
    res.json(await kmTableState(customerId));
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message || 'Failed to upload the Rate KM table' });
  }
});

router.get('/km-table/download', async (req, res) => {
  try {
    const sheet = await RateKmSheet.findOne({ customer: customerIdFor(req) }).select('+file fileName');
    if (!sheet) return res.status(404).json({ error: 'No Rate KM table has been uploaded' });
    res.setHeader('Content-Disposition', `attachment; filename="${sheet.fileName.replace(/[\\"]/g, '_')}"`);
    res.send(sheet.file);
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message || 'Failed to download the Rate KM table' });
  }
});

router.delete('/km-table', async (req, res) => {
  try {
    const customerId = customerIdFor(req);
    await RateKmSheet.deleteOne({ customer: customerId });
    clearCustomerRouteKm(customerId);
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
