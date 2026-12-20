const crypto = require('crypto');
const mongoose = require('mongoose');
const path = require('path');
const TollRouteFile = require('../models/TollRouteFile');
const Customer = require('../models/Customer');
const { ROLES } = require('../config/constants');
const { parseTollRouteWorkbook } = require('../utils/tollRouteWorkbook');
const {
  XLSX_CONTENT_TYPE,
  XLS_CONTENT_TYPE,
  getSpreadsheetFormat,
} = require('../utils/spreadsheet');

const CSV_CONTENT_TYPE = 'text/csv';

function getContentType(file) {
  const extension = path.extname(file.originalname).toLowerCase();
  if (extension === '.pdf' && file.buffer.subarray(0, 5).toString('ascii') === '%PDF-') {
    return 'application/pdf';
  }
  if (['.xls', '.xlsx'].includes(extension) && getSpreadsheetFormat(file.buffer) === extension.slice(1)) {
    return extension === '.xls' ? XLS_CONTENT_TYPE : XLSX_CONTENT_TYPE;
  }
  if (extension === '.csv') return CSV_CONTENT_TYPE;
  return null;
}

function safeFileName(value) {
  return String(value || 'toll-route')
    .replace(/[\\/"]/g, '_')
    .split('')
    .map((character) => {
      const code = character.charCodeAt(0);
      return code < 32 || code === 127 ? '_' : character;
    })
    .join('')
    .slice(0, 180) || 'toll-route';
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

function publicFile(file) {
  return {
    _id: file._id,
    customer: file.customer,
    originalName: file.originalName,
    contentType: file.contentType,
    uploadedBy: file.uploadedBy,
    createdAt: file.createdAt,
    updatedAt: file.updatedAt,
  };
}

// Customer admins are limited to their own customer; super admins must name the customer.
async function resolveCustomer(user, requestedCustomerId) {
  const customerId = requestedCustomerId || (user.role === ROLES.CUSTOMER_ADMIN ? user.customer : null);
  if (!customerId || !mongoose.Types.ObjectId.isValid(customerId)) {
    return { error: { status: 400, message: 'A valid customerId is required' } };
  }
  if (user.role === ROLES.CUSTOMER_ADMIN && String(customerId) !== String(user.customer)) {
    return { error: { status: 403, message: 'Customer does not belong to your account' } };
  }
  const customer = await Customer.exists({ _id: customerId });
  if (!customer) return { error: { status: 404, message: 'Customer not found' } };
  return { customerId };
}

async function listTollRouteFiles(req, res) {
  const { customerId, error } = await resolveCustomer(req.user, req.query.customerId);
  if (error) return res.status(error.status).json({ error: error.message });

  const files = await TollRouteFile.find({ customer: customerId }).sort({ createdAt: -1, _id: -1 });
  return res.json({ files: files.map(publicFile) });
}

async function createTollRouteFile(req, res) {
  if (!req.file) return res.status(400).json({ error: 'A PDF, .xls/.xlsx, or .csv toll route file is required' });
  const { customerId, error } = await resolveCustomer(req.user, req.body?.customerId);
  if (error) return res.status(error.status).json({ error: error.message });

  const contentType = getContentType(req.file);
  if (!contentType) return res.status(400).json({ error: 'Upload a valid PDF, Excel .xls/.xlsx, or CSV file' });

  const fileHash = crypto.createHash('sha256').update(req.file.buffer).digest('hex');
  const existingFile = await TollRouteFile.exists({ customer: customerId, fileHash });
  if (existingFile) {
    return res.status(409).json({ error: 'This exact toll route file has already been uploaded for this customer.' });
  }

  const file = await TollRouteFile.create({
    customer: customerId,
    originalName: safeFileName(req.file.originalname),
    contentType,
    fileData: req.file.buffer,
    fileHash,
    uploadedBy: req.user.id,
  });
  return res.status(201).json({ file: publicFile(file) });
}

async function findAuthorizedTollRouteFile(req, fileId, select = '') {
  const file = await TollRouteFile.findById(fileId).select(select);
  if (!file) return { error: { status: 404, message: 'Toll route file not found' } };
  if (req.user.role === ROLES.CUSTOMER_ADMIN && String(file.customer) !== String(req.user.customer)) {
    return { error: { status: 403, message: 'You do not have permission to access this file' } };
  }
  return { file };
}

async function downloadTollRouteFile(req, res) {
  if (!mongoose.Types.ObjectId.isValid(req.params.fileId)) {
    return res.status(400).json({ error: 'Invalid toll route file ID' });
  }
  const { file, error } = await findAuthorizedTollRouteFile(req, req.params.fileId, '+fileData');
  if (error) return res.status(error.status).json({ error: error.message });

  res.setHeader('Content-Type', file.contentType);
  res.setHeader('Content-Length', file.fileData.length);
  res.setHeader('Content-Disposition', contentDispositionFileName(file.originalName));
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.send(file.fileData);
}

async function deleteTollRouteFile(req, res) {
  if (!mongoose.Types.ObjectId.isValid(req.params.fileId)) {
    return res.status(400).json({ error: 'Invalid toll route file ID' });
  }
  const { file, error } = await findAuthorizedTollRouteFile(req, req.params.fileId);
  if (error) return res.status(error.status).json({ error: error.message });

  await file.deleteOne();
  return res.json({ message: 'Toll route file deleted' });
}

async function listParsedTollRoutes(req, res) {
  const { customerId, error } = await resolveCustomer(req.user, req.query.customerId);
  if (error) return res.status(error.status).json({ error: error.message });

  // Only Excel route files can be read into route columns; PDF and CSV files stay stored only.
  const files = await TollRouteFile.find({
    customer: customerId,
    contentType: { $in: [XLS_CONTENT_TYPE, XLSX_CONTENT_TYPE] },
  }).select('+fileData').sort({ createdAt: 1, _id: 1 });
  const routes = [];
  for (const file of files) {
    try {
      const format = getSpreadsheetFormat(file.fileData);
      routes.push(...await parseTollRouteWorkbook(file.fileData, format));
    } catch (parseError) {
      return res.status(400).json({
        error: `Toll route file "${file.originalName}" could not be read: ${parseError.message}`,
      });
    }
  }
  return res.json({ routes });
}

module.exports = {
  listTollRouteFiles,
  listParsedTollRoutes,
  createTollRouteFile,
  downloadTollRouteFile,
  deleteTollRouteFile,
};
