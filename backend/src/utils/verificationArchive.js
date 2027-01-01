const PDFDocument = require('pdfkit');
const Customer = require('../models/Customer');
const Vehicle = require('../models/Vehicle');
const User = require('../models/User');
const Trip = require('../models/Trip');
const DieselVerification = require('../models/DieselVerification');
const AdvanceVerification = require('../models/AdvanceVerification');
const TollChargeCalculation = require('../models/TollChargeCalculation');
const MonthlyVerificationArchive = require('../models/MonthlyVerificationArchive');
const { ROLES } = require('../config/constants');
const { pickCurrentDriver } = require('./driverAssignment');
const { reprocessLegacyUploads } = require('../controllers/dieselVerificationController');
const { loadTollChargeUploadsForCustomerMonths } = require('../controllers/tollChargeCalculationController');

const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;
const MONTHLY_TOLL_OFFSET = 5.5 * 60 * 60 * 1000;
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DEFAULT_PAGE_MARGIN = { top: 32, bottom: 42, left: 36, right: 36 };
const COLORS = {
  navy: '#17365D',
  teal: '#168A8A',
  paleBlue: '#EAF2F7',
  lightBlue: '#F5F9FC',
  border: '#C7D4DE',
  text: '#23384D',
  muted: '#5D6D7E',
  white: '#FFFFFF',
};
const TABLE_FONT_SIZE = 10.5;
const PDF_LAYOUT_VERSION = 3;

let rowBuildersPromise;

function getRowBuilders() {
  if (!rowBuildersPromise) {
    rowBuildersPromise = Promise.all([
      import('../../../shared/dieselVerificationData.js'),
      import('../../../shared/advanceVerificationData.js'),
      import('../../../shared/tollChargeData.js'),
    ]).then(([dieselData, advanceData, tollData]) => ({
      buildDieselVerificationRows: dieselData.buildDieselVerificationRows,
      buildAdvanceVerificationRows: advanceData.buildAdvanceVerificationRows,
      buildTollVerificationRows: tollData.buildTollVerificationRows,
    }));
  }
  return rowBuildersPromise;
}

function monthLabel(month) {
  const [year, monthNumber] = month.split('-').map(Number);
  return new Date(Date.UTC(year, monthNumber - 1, 1)).toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function shiftMonth(month, offset) {
  const [year, monthNumber] = month.split('-').map(Number);
  const date = new Date(Date.UTC(year, monthNumber - 1 + offset, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

function previousMonth(month) {
  return shiftMonth(month, -1);
}

function getScheduledArchiveAt(month) {
  const [year, monthNumber] = month.split('-').map(Number);
  return new Date(Date.UTC(year, monthNumber, 10) - IST_OFFSET_MS);
}

function formatNumber(value) {
  return value == null || !Number.isFinite(Number(value))
    ? '—'
    : Number(value).toLocaleString('en-IN', { maximumFractionDigits: 2 });
}

function formatAmount(value) {
  return value == null || !Number.isFinite(Number(value))
    ? '—'
    : `Rs ${Number(value).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? '—'
    : date.toLocaleDateString('en-IN', { timeZone: 'UTC' });
}

function formatTollDateTime(value) {
  if (!value) return '—';
  const timestamp = new Date(value).getTime();
  return Number.isNaN(timestamp)
    ? '—'
    : new Date(timestamp + MONTHLY_TOLL_OFFSET).toLocaleString('en-IN', { timeZone: 'UTC' });
}

function formatLength(value, unit) {
  return value == null ? '—' : `${formatNumber(value)} ${unit}`;
}

function reportRows(vehicleReport, month) {
  const route = (row) => [row.loading, row.unloading].filter(Boolean).join(' -> ') || '—';
  return [
    {
      title: 'Diesel Verification & DEF',
      headers: ['No.', 'Load Turn', 'Route', 'Unloading Date', 'Odometer KM', 'Mileage', 'Diesel (Trip)', 'Diesel (Filled)', 'Diesel (Document)', 'DEF (Document)'],
      widths: [0.035, 0.095, 0.21, 0.09, 0.09, 0.075, 0.095, 0.095, 0.105, 0.11],
      rows: vehicleReport.dieselRows.map((row, index) => [
        index + 1,
        formatDate(row.previousLoadTurnDate),
        route(row),
        formatDate(row.unloadingDate),
        formatLength(row.tripKm, 'km'),
        formatLength(row.mileageKmPerLitre, 'km/L'),
        formatLength(row.dieselForTrip, 'L'),
        formatLength(row.tripDiesel, 'L'),
        formatLength(row.dieselFromDocument, 'L'),
        formatAmount(row.defAmountFromDocument),
      ]),
      emptyText: `No trips found for ${month}.`,
      totalText: `Diesel (Trip): ${formatLength(sum(vehicleReport.dieselRows, 'dieselForTrip'), 'L')} | Filled: ${formatLength(sum(vehicleReport.dieselRows, 'tripDiesel'), 'L')} | Document: ${formatLength(sum(vehicleReport.dieselRows, 'dieselFromDocument'), 'L')} | DEF: ${formatAmount(sum(vehicleReport.dieselRows, 'defAmountFromDocument'))}`,
    },
    {
      title: 'Advance Verification',
      headers: ['No.', 'Load Turn', 'Route', 'Unloading Date', 'Advance (Trip)', 'Advance (Document)'],
      widths: [0.05, 0.13, 0.32, 0.15, 0.17, 0.18],
      rows: vehicleReport.advanceRows.map((row, index) => [
        index + 1,
        formatDate(row.previousLoadTurnDate),
        route(row),
        formatDate(row.unloadingDate),
        formatAmount(row.advancesAdded),
        formatAmount(row.advanceFromDocument),
      ]),
      emptyText: `No trips found for ${month}.`,
      totalText: `Advance (Trip): ${formatAmount(sum(vehicleReport.advanceRows, 'advancesAdded'))} | Document: ${formatAmount(sum(vehicleReport.advanceRows, 'advanceFromDocument'))}`,
    },
    {
      title: 'Toll Charge Calculation',
      headers: ['No.', 'Route', 'Unloading Date', 'Load Turn Date & Time', 'Toll (Document)'],
      widths: [0.06, 0.32, 0.18, 0.24, 0.2],
      rows: vehicleReport.tollRows.map((row, index) => [
        index + 1,
        route(row),
        formatDate(row.unloadingDate),
        formatTollDateTime(row.loadTurnDate),
        formatAmount(row.tollFromDocument),
      ]),
      emptyText: `No load turns found for ${month}.`,
      totalText: `Toll total: ${formatAmount(sum(vehicleReport.tollRows, 'tollFromDocument'))}`,
    },
  ];
}

function sum(rows, field) {
  return rows.reduce((total, row) => {
    const value = Number(row[field]);
    return Number.isFinite(value) ? total + value : total;
  }, 0);
}

function addReportHeader(doc, report, vehicle, repeated = false) {
  const left = doc.page.margins.left;
  const width = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  doc.x = left;
  doc.font('Helvetica-Bold').fillColor(COLORS.navy).fontSize(repeated ? 12 : 20)
    .text('Monthly Verification Report', {
      width,
      align: 'center',
    });
  doc.font('Helvetica').fillColor(COLORS.muted).fontSize(repeated ? 9 : 10.5)
    .text(`Customer: ${report.customerName}  |  Month: ${monthLabel(report.month)}${repeated ? '' : `  |  Generated: ${report.generatedAt.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}`}`, {
      width,
      align: 'center',
    });
  doc.moveDown(repeated ? 0.45 : 0.8);

  const y = doc.y;
  doc.roundedRect(left, y, width, 30, 4).fill(COLORS.paleBlue);
  doc.rect(left, y, 4, 30).fill(COLORS.teal);
  doc.font('Helvetica-Bold').fillColor(COLORS.navy).fontSize(repeated ? 10.5 : 12.5)
    .text(`Vehicle: ${vehicle.vehicleNumber}`, left + 12, y + 9, {
      width: width * 0.48,
      lineBreak: false,
    });
  if (vehicle.driverName) {
    doc.font('Helvetica').fillColor(COLORS.text).fontSize(repeated ? 10 : 11)
      .text(`Driver: ${vehicle.driverName}`, left + width * 0.5, y + 9, {
        width: width * 0.48 - 12,
        align: 'right',
        lineBreak: false,
      });
  }
  doc.y = y + 38;
}

function addSectionTitle(doc, title, report, vehicle) {
  const bottom = doc.page.height - doc.page.margins.bottom;
  if (doc.y + 62 > bottom) {
    doc.addPage();
    addReportHeader(doc, report, vehicle, true);
  }
  const x = doc.page.margins.left;
  const width = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const y = doc.y;
  doc.roundedRect(x, y, width, 25, 4).fillAndStroke(COLORS.paleBlue, COLORS.border);
  doc.roundedRect(x, y, 4, 25, 2).fill(COLORS.teal);
  doc.font('Helvetica-Bold').fillColor(COLORS.navy).fontSize(12)
    .text(title, x + 11, y + 7, { width: width - 20, lineBreak: false });
  doc.y = y + 31;
}

function addTableHeader(doc, headers, widths, x, y, tableWidth) {
  const headerHeight = 32;
  doc.rect(x, y, tableWidth, headerHeight).fillAndStroke(COLORS.navy, COLORS.navy);
  let cellX = x;
  headers.forEach((header, index) => {
    const columnWidth = tableWidth * widths[index];
    doc.font('Helvetica-Bold').fillColor(COLORS.white).fontSize(9.5)
      .text(header, cellX + 4, y + 10, { width: columnWidth - 8, lineBreak: false, ellipsis: true });
    cellX += columnWidth;
  });
  return headerHeight;
}

function addTableContinuation(doc, report, vehicle, section, x, width) {
  doc.addPage();
  addReportHeader(doc, report, vehicle, true);
  addSectionTitle(doc, section.title, report, vehicle);
  const headerHeight = addTableHeader(doc, section.headers, section.widths, x, doc.y, width);
  doc.y += headerHeight;
}

function drawReportTable(doc, report, vehicle, section) {
  const x = doc.page.margins.left;
  const width = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  addSectionTitle(doc, section.title, report, vehicle);

  if (!section.rows.length) {
    doc.font('Helvetica').fillColor(COLORS.muted).fontSize(10)
      .text(section.emptyText, x + 2, doc.y + 3, { width: width - 4 });
    doc.y += 22;
    return;
  }

  const headerHeight = addTableHeader(doc, section.headers, section.widths, x, doc.y, width);
  doc.y += headerHeight;
  section.rows.forEach((row, rowIndex) => {
    const bottom = doc.page.height - doc.page.margins.bottom;
    doc.font('Helvetica').fontSize(TABLE_FONT_SIZE);
    const cellHeights = row.map((value, index) => doc.heightOfString(String(value), {
      width: width * section.widths[index] - 10,
      lineGap: 1,
    }));
    const rowHeight = Math.max(34, Math.max(...cellHeights) + 14);
    if (doc.y + rowHeight > bottom) {
      addTableContinuation(doc, report, vehicle, section, x, width);
    }

    const y = doc.y;
    doc.rect(x, y, width, rowHeight).fill(rowIndex % 2 === 0 ? COLORS.white : COLORS.lightBlue);
    doc.rect(x, y, width, rowHeight).lineWidth(0.5).strokeColor(COLORS.border).stroke();
    let cellX = x;
    row.forEach((value, index) => {
      const columnWidth = width * section.widths[index];
      const textHeight = cellHeights[index];
      doc.save();
      doc.rect(cellX + 2, y + 1, columnWidth - 4, rowHeight - 2).clip();
      doc.font('Helvetica').fillColor(COLORS.text).fontSize(TABLE_FONT_SIZE)
        .text(String(value), cellX + 5, y + Math.max(6, (rowHeight - textHeight) / 2), {
          width: columnWidth - 10,
          lineGap: 1,
        });
      doc.restore();
      cellX += columnWidth;
    });
    doc.save();
    doc.strokeColor(COLORS.border).lineWidth(0.35);
    let dividerX = x;
    section.widths.slice(0, -1).forEach((columnRatio) => {
      dividerX += width * columnRatio;
      doc.moveTo(dividerX, y).lineTo(dividerX, y + rowHeight).stroke();
    });
    doc.restore();
    doc.y = y + rowHeight;
  });

  doc.y += 5;
  doc.font('Helvetica-Bold').fillColor(COLORS.navy).fontSize(10.5);
  const totalHeight = Math.max(30, doc.heightOfString(section.totalText, {
    width: width - 20,
    lineGap: 2,
  }) + 14);
  const bottom = doc.page.height - doc.page.margins.bottom;
  if (doc.y + totalHeight > bottom) {
    addTableContinuation(doc, report, vehicle, section, x, width);
  }
  const totalY = doc.y;
  doc.roundedRect(x, totalY, width, totalHeight, 4).fill(COLORS.lightBlue);
  doc.font('Helvetica-Bold').fillColor(COLORS.navy).fontSize(10.5)
    .text(section.totalText, x + 10, totalY + 9, { width: width - 20, lineGap: 2 });
  doc.y = totalY + totalHeight + 9;
}

function createVerificationArchivePdf(report) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      layout: 'landscape',
      margin: DEFAULT_PAGE_MARGIN,
      bufferPages: false,
    });
    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    if (!report.vehicles.length) {
      addReportHeader(doc, report, { vehicleNumber: 'No vehicles found' });
      doc.font('Helvetica').fillColor('#555').fontSize(9).text('No vehicles are registered for this customer.');
    } else {
      report.vehicles.forEach((vehicle, index) => {
        if (index > 0) doc.addPage();
        addReportHeader(doc, report, vehicle);
        reportRows(vehicle, report.month).forEach((section) => (
          drawReportTable(doc, report, vehicle, section)
        ));
      });
    }

    doc.end();
  });
}

async function buildMonthlyVerificationArchiveReport(customerId, month, generatedAt = new Date()) {
  if (!MONTH_PATTERN.test(String(month || ''))) {
    throw new Error('A valid month (YYYY-MM) is required');
  }
  const [builders, customer, vehicles] = await Promise.all([
    getRowBuilders(),
    Customer.findById(customerId).select('companyName').lean(),
    Vehicle.find({ customer: customerId }).select('_id vehicleNumber customer').sort('vehicleNumber').lean(),
  ]);
  if (!customer) return { hasData: false, vehicleCount: 0 };

  const vehicleIds = vehicles.map((vehicle) => vehicle._id);
  const [trips, drivers] = vehicleIds.length
    ? await Promise.all([
      Trip.find({ vehicle: { $in: vehicleIds } }).sort({ loadingDate: 1, createdAt: 1, _id: 1 }).lean(),
      User.find({
        role: ROLES.VEHICLE_USER,
        isActive: true,
        vehicle: { $in: vehicleIds },
      }).select('name mobileNumber vehicle joiningDate resigningDate isActive').lean(),
    ])
    : [[], []];

  await reprocessLegacyUploads(customerId, month);
  const tollMonths = [...new Set([previousMonth(month), month])];
  // Advance statements may sit in the neighbouring months; trip matching is date-based.
  const advanceMonths = [previousMonth(month), month, shiftMonth(month, 1)];
  const [dieselUploads, advanceUploads, tollUploads] = await Promise.all([
    DieselVerification.find({ customer: customerId, month })
      .populate('vehicle', 'vehicleNumber')
      .sort({ createdAt: 1, _id: 1 })
      .lean(),
    AdvanceVerification.find({ customer: customerId, month: { $in: advanceMonths } })
      .populate('vehicle', 'vehicleNumber')
      .sort({ createdAt: 1, _id: 1 })
      .lean(),
    loadTollChargeUploadsForCustomerMonths(customerId, tollMonths),
  ]);

  const normalizedDieselUploads = dieselUploads.map((upload) => ({
    ...upload,
    defaultVehicleNumber: upload.vehicle?.vehicleNumber || '',
  }));
  const normalizedAdvanceUploads = advanceUploads.map((upload) => ({
    ...upload,
    defaultVehicleNumber: upload.vehicle?.vehicleNumber || '',
  }));
  const tollRecords = tollUploads.flatMap((upload) => (upload.tollRecords || []).map((record) => ({
    ...record,
    vehicleNumber: record.vehicleNumber || upload.vehicle?.vehicleNumber || '',
  })));
  const tripsByVehicle = new Map();
  trips.forEach((trip) => {
    const key = String(trip.vehicle);
    tripsByVehicle.set(key, [...(tripsByVehicle.get(key) || []), trip]);
  });
  const driversByVehicle = new Map();
  drivers.forEach((driver) => {
    const key = String(driver.vehicle);
    driversByVehicle.set(key, [...(driversByVehicle.get(key) || []), driver]);
  });

  const vehicleReports = vehicles.map((vehicle) => {
    const id = String(vehicle._id);
    const vehicleTrips = tripsByVehicle.get(id) || [];
    const driver = pickCurrentDriver(driversByVehicle.get(id) || []);
    return {
      vehicleNumber: vehicle.vehicleNumber,
      driverName: driver?.name || '',
      dieselRows: builders.buildDieselVerificationRows(
        vehicleTrips,
        month,
        normalizedDieselUploads,
        vehicle.vehicleNumber
      ),
      advanceRows: builders.buildAdvanceVerificationRows(
        vehicleTrips,
        month,
        normalizedAdvanceUploads,
        vehicle.vehicleNumber,
        driver?.mobileNumber || ''
      ),
      tollRows: builders.buildTollVerificationRows(
        vehicleTrips,
        month,
        tollRecords,
        vehicle.vehicleNumber
      ),
    };
  });
  const hasData = dieselUploads.length > 0
    || advanceUploads.some((upload) => upload.month === month)
    || tollUploads.some((upload) => upload.month === month)
    || vehicleReports.some((vehicle) => (
      vehicle.dieselRows.length > 0
      || vehicle.advanceRows.length > 0
      || vehicle.tollRows.length > 0
    ));
  const report = {
    customerName: customer.companyName || 'Customer',
    month,
    generatedAt,
    vehicles: vehicleReports,
  };
  const fileData = await createVerificationArchivePdf(report);
  return {
    fileData,
    fileName: `verification-${month}-${String(customerId)}.pdf`,
    vehicleCount: vehicles.length,
    hasData,
  };
}

async function saveMonthlyVerificationArchive(customerId, month, generatedBy = null, generatedAt = new Date()) {
  const report = await buildMonthlyVerificationArchiveReport(customerId, month, generatedAt);
  if (!report.hasData) return report;
  return storeMonthlyVerificationArchive(customerId, month, report, generatedBy, generatedAt);
}

async function storeMonthlyVerificationArchive(customerId, month, report, generatedBy = null, generatedAt = new Date()) {
  const archive = await MonthlyVerificationArchive.findOneAndUpdate(
    { customer: customerId, month },
    {
      $set: {
        fileName: report.fileName,
        fileData: report.fileData,
        vehicleCount: report.vehicleCount,
        generatedBy,
        generatedAt,
        pdfLayoutVersion: PDF_LAYOUT_VERSION,
      },
    },
    { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
  ).select('+fileData');
  return { ...report, archive };
}

async function archiveCompletedVerificationMonths(now = new Date()) {
  const istNow = new Date(now.getTime() + IST_OFFSET_MS);
  const currentMonth = `${istNow.getUTCFullYear()}-${String(istNow.getUTCMonth() + 1).padStart(2, '0')}`;
  const [dieselMonths, advanceMonths, tollMonths] = await Promise.all([
    DieselVerification.aggregate([
      { $match: { month: { $lt: currentMonth } } },
      { $group: { _id: { customer: '$customer', month: '$month' } } },
    ]),
    AdvanceVerification.aggregate([
      { $match: { month: { $lt: currentMonth } } },
      { $group: { _id: { customer: '$customer', month: '$month' } } },
    ]),
    TollChargeCalculation.aggregate([
      { $match: { month: { $lt: currentMonth } } },
      { $group: { _id: { customer: '$customer', month: '$month' } } },
    ]),
  ]);
  const candidates = new Map();
  [...dieselMonths, ...advanceMonths, ...tollMonths].forEach(({ _id }) => {
    if (!_id?.customer || !_id.month) return;
    candidates.set(`${_id.customer}:${_id.month}`, {
      customer: _id.customer,
      month: _id.month,
    });
  });

  let archivedCount = 0;
  for (const candidate of candidates.values()) {
    const generatedAt = getScheduledArchiveAt(candidate.month);
    if (generatedAt > now) continue;

    const existingArchive = await MonthlyVerificationArchive.findOne(candidate)
      .select('generatedAt')
      .lean();
    if (existingArchive && new Date(existingArchive.generatedAt).getTime() === generatedAt.getTime()) {
      continue;
    }

    const result = await saveMonthlyVerificationArchive(
      candidate.customer,
      candidate.month,
      null,
      generatedAt
    );
    if (result.archive) archivedCount += 1;
  }
  return archivedCount;
}

module.exports = {
  PDF_LAYOUT_VERSION,
  archiveCompletedVerificationMonths,
  buildMonthlyVerificationArchiveReport,
  createVerificationArchivePdf,
  getScheduledArchiveAt,
  saveMonthlyVerificationArchive,
  storeMonthlyVerificationArchive,
};
