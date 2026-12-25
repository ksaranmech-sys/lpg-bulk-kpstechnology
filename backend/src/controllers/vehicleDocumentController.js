const mongoose = require('mongoose');
const VehicleDocument = require('../models/VehicleDocument');
const Vehicle = require('../models/Vehicle');
const { ROLES, VEHICLE_DOCUMENT_TYPES } = require('../config/constants');
const { captureVehicleSnapshot, saveVehicleWithHistory } = require('../utils/vehicleHistory');

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const MANUAL_TYPE = 'manual';

function safeFileName(value) {
  return String(value || 'vehicle-document')
    .replace(/[\\/"]/g, '_')
    .split('')
    .map((character) => {
      const code = character.charCodeAt(0);
      return code < 32 || code === 127 ? '_' : character;
    })
    .join('')
    .slice(0, 180) || 'vehicle-document';
}

function detectContentType(buffer) {
  if (buffer.subarray(0, 5).toString('ascii') === '%PDF-') return 'application/pdf';
  if (buffer.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'image/jpeg';
  if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  return null;
}

function parseExpiryDate(value) {
  if (!DATE_PATTERN.test(String(value || ''))) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) return null;
  return date;
}

function publicDocument(document) {
  const result = document.toObject ? document.toObject() : { ...document };
  delete result.fileData;
  return result;
}

async function getAuthorizedVehicle(user, vehicleId, { full = false } = {}) {
  if (!mongoose.Types.ObjectId.isValid(vehicleId)) {
    return { error: { status: 400, message: 'A valid vehicleId is required' } };
  }
  const query = Vehicle.findById(vehicleId);
  const vehicle = await (full ? query : query.select('_id customer vehicleNumber'));
  if (!vehicle) return { error: { status: 404, message: 'Vehicle not found' } };
  if (user.role === ROLES.CUSTOMER_ADMIN && String(vehicle.customer) !== String(user.customer)) {
    return { error: { status: 403, message: 'Vehicle does not belong to your account' } };
  }
  return { vehicle };
}

async function listVehicleDocuments(req, res) {
  const filter = {};
  if (req.user.role === ROLES.CUSTOMER_ADMIN) {
    filter.customer = req.user.customer;
  }
  if (req.query.scope === 'company') {
    filter.isCompanyDocument = true;
  } else if (req.query.vehicleId) {
    const { vehicle, error } = await getAuthorizedVehicle(req.user, req.query.vehicleId);
    if (error) return res.status(error.status).json({ error: error.message });
    filter.vehicle = vehicle._id;
  }
  const documents = await VehicleDocument.find(filter)
    .populate('vehicle', 'vehicleNumber')
    .sort({ expiryDate: 1, _id: 1 });
  res.json({
    documents: documents.map(publicDocument),
    documentTypes: VEHICLE_DOCUMENT_TYPES.map(({ key, label }) => ({ key, label })),
  });
}

async function createVehicleDocument(req, res) {
  const { vehicleId, documentType, manualLabel, expiryDate } = req.body;
  if (!req.file) return res.status(400).json({ error: 'A PDF, JPG, or PNG file is required' });

  const hasExpiry = Boolean(String(expiryDate || '').trim());
  const expiry = hasExpiry ? parseExpiryDate(expiryDate) : null;
  if (hasExpiry && !expiry) return res.status(400).json({ error: 'A valid expiry date (YYYY-MM-DD) is required' });

  let documentLabel;
  let reminderKey = null;
  if (documentType === MANUAL_TYPE) {
    documentLabel = String(manualLabel || '').trim();
    if (!documentLabel) return res.status(400).json({ error: 'A document name is required for manual entry' });
  } else {
    const typeConfig = VEHICLE_DOCUMENT_TYPES.find((type) => type.key === documentType);
    if (!typeConfig) return res.status(400).json({ error: 'Select a valid document type' });
    documentLabel = typeConfig.label;
    reminderKey = typeConfig.reminderKey;
  }

  const contentType = detectContentType(req.file.buffer);
  if (!contentType) return res.status(400).json({ error: 'Upload a valid PDF, JPG, or PNG file' });

  const isCompanyDocument = req.body.scope === 'company';
  let customerId;
  let vehicle = null;
  if (isCompanyDocument) {
    if (!req.user.customer) return res.status(400).json({ error: 'Company documents need a customer account' });
    customerId = req.user.customer;
  } else {
    const result = await getAuthorizedVehicle(req.user, vehicleId, { full: true });
    if (result.error) return res.status(result.error.status).json({ error: result.error.message });
    vehicle = result.vehicle;
    customerId = vehicle.customer;
  }

  const document = await VehicleDocument.create({
    customer: customerId,
    isCompanyDocument,
    vehicle: vehicle?._id || null,
    documentType,
    documentLabel,
    expiryDate: expiry,
    originalName: safeFileName(req.file.originalname),
    contentType,
    fileData: req.file.buffer,
    uploadedBy: req.user.id,
  });

  let documentReminders = null;
  if (vehicle && reminderKey && expiry) {
    const before = captureVehicleSnapshot(vehicle, ['documentReminders']);
    vehicle.set(`documentReminders.${reminderKey}.expiryDate`, expiry);
    await saveVehicleWithHistory(vehicle, before, req.user.id, 'document_reminders');
    documentReminders = vehicle.documentReminders?.toObject ? vehicle.documentReminders.toObject() : vehicle.documentReminders;
  }

  res.status(201).json({ document: publicDocument(document), vehicleId: vehicle ? String(vehicle._id) : null, documentReminders });
}

async function downloadVehicleDocument(req, res) {
  if (!mongoose.Types.ObjectId.isValid(req.params.documentId)) {
    return res.status(400).json({ error: 'Invalid vehicle document ID' });
  }
  const document = await VehicleDocument.findById(req.params.documentId).select('+fileData');
  if (!document) return res.status(404).json({ error: 'Vehicle document not found' });
  if (req.user.role === ROLES.CUSTOMER_ADMIN && String(document.customer) !== String(req.user.customer)) {
    return res.status(403).json({ error: 'You do not have permission to access this file' });
  }
  res.setHeader('Content-Type', document.contentType);
  res.setHeader(
    'Content-Disposition',
    `attachment; filename*=UTF-8''${encodeURIComponent(safeFileName(document.originalName))}`
  );
  res.send(document.fileData);
}

async function deleteVehicleDocument(req, res) {
  if (!mongoose.Types.ObjectId.isValid(req.params.documentId)) {
    return res.status(400).json({ error: 'Invalid vehicle document ID' });
  }
  const document = await VehicleDocument.findById(req.params.documentId);
  if (!document) return res.status(404).json({ error: 'Vehicle document not found' });
  if (req.user.role === ROLES.CUSTOMER_ADMIN && String(document.customer) !== String(req.user.customer)) {
    return res.status(403).json({ error: 'You do not have permission to delete this file' });
  }
  await document.deleteOne();
  res.json({ message: 'Vehicle document deleted' });
}

module.exports = {
  listVehicleDocuments,
  createVehicleDocument,
  downloadVehicleDocument,
  deleteVehicleDocument,
};
