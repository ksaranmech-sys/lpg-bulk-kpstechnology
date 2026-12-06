const mongoose = require('mongoose');
const MonthlyVerificationArchive = require('../models/MonthlyVerificationArchive');
const Customer = require('../models/Customer');
const { ROLES } = require('../config/constants');
const verificationArchive = require('../utils/verificationArchive');

const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

function resolveCustomerId(user, requestedCustomerId) {
  const customerId = requestedCustomerId || (
    user.role === ROLES.CUSTOMER_ADMIN ? user.customer : ''
  );
  if (!mongoose.Types.ObjectId.isValid(customerId)) {
    return { error: { status: 400, message: 'A valid customerId is required' } };
  }
  if (
    user.role === ROLES.CUSTOMER_ADMIN
    && String(customerId) !== String(user.customer)
  ) {
    return { error: { status: 403, message: 'Customer does not belong to your account' } };
  }
  return { customerId };
}

function setPdfHeaders(res, archive) {
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Length', archive.fileData.length);
  res.setHeader('Content-Disposition', `attachment; filename="${archive.fileName}"`);
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
}

async function listVerificationArchives(req, res) {
  const { customerId, error } = resolveCustomerId(req.user, req.query.customerId);
  if (error) return res.status(error.status).json({ error: error.message });
  const customerExists = await Customer.exists({ _id: customerId });
  if (!customerExists) return res.status(404).json({ error: 'Customer not found' });

  const archives = await MonthlyVerificationArchive.find({ customer: customerId })
    .select('month fileName vehicleCount generatedAt updatedAt')
    .sort({ month: -1 })
    .lean();
  return res.json({ archives });
}

async function createVerificationArchive(req, res) {
  const { customerId, error } = resolveCustomerId(req.user, req.body?.customerId);
  if (error) return res.status(error.status).json({ error: error.message });
  const { month } = req.body || {};
  if (!MONTH_PATTERN.test(String(month || ''))) {
    return res.status(400).json({ error: 'A valid month (YYYY-MM) is required' });
  }
  const customer = await Customer.findById(customerId).select('_id');
  if (!customer) return res.status(404).json({ error: 'Customer not found' });

  const generatedAt = new Date();
  const report = await verificationArchive.buildMonthlyVerificationArchiveReport(customerId, month, generatedAt);
  let archive;
  if (!report.hasData) {
    archive = await MonthlyVerificationArchive.findOne({ customer: customerId, month })
      .select('+fileData');
    if (!archive) return res.status(404).json({ error: 'No verification data or saved archive exists for this month' });
  } else {
    const saved = await verificationArchive.storeMonthlyVerificationArchive(
      customerId,
      month,
      report,
      req.user.id,
      generatedAt
    );
    archive = saved.archive;
  }
  setPdfHeaders(res, archive);
  return res.send(archive.fileData);
}

async function downloadVerificationArchive(req, res) {
  if (!mongoose.Types.ObjectId.isValid(req.params.archiveId)) {
    return res.status(400).json({ error: 'Invalid verification archive ID' });
  }
  let archive = await MonthlyVerificationArchive.findById(req.params.archiveId).select('+fileData');
  if (!archive) return res.status(404).json({ error: 'Verification archive not found' });
  if (
    req.user.role === ROLES.CUSTOMER_ADMIN
    && String(archive.customer) !== String(req.user.customer)
  ) {
    return res.status(403).json({ error: 'You do not have permission to access this archive' });
  }
  if ((archive.pdfLayoutVersion || 1) < verificationArchive.PDF_LAYOUT_VERSION) {
    const generatedAt = archive.generatedAt || new Date();
    const report = await verificationArchive.buildMonthlyVerificationArchiveReport(
      archive.customer,
      archive.month,
      generatedAt
    );
    if (report.hasData) {
      const refreshed = await verificationArchive.storeMonthlyVerificationArchive(
        archive.customer,
        archive.month,
        report,
        archive.generatedBy,
        generatedAt
      );
      archive = refreshed.archive;
    }
  }
  setPdfHeaders(res, archive);
  return res.send(archive.fileData);
}

module.exports = {
  createVerificationArchive,
  downloadVerificationArchive,
  listVerificationArchives,
  resolveCustomerId,
};
