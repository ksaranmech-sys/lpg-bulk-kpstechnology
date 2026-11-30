const path = require('path');
const { parseTollChargeRecords } = require('../utils/advanceVerification');
const { getSpreadsheetFormat } = require('../utils/spreadsheet');

function getFileFormat(file) {
  const extension = path.extname(file.originalname).toLowerCase();
  if (extension === '.pdf' && file.buffer.subarray(0, 5).toString('ascii') === '%PDF-') return 'pdf';
  if (['.xls', '.xlsx'].includes(extension) && getSpreadsheetFormat(file.buffer) === extension.slice(1)) {
    return extension.slice(1);
  }
  if (extension === '.csv') return 'csv';
  return null;
}

async function calculateTollCharges(req, res) {
  if (!req.file) return res.status(400).json({ error: 'A PDF, .xls/.xlsx, or .csv toll statement is required' });
  const format = getFileFormat(req.file);
  if (!format) return res.status(400).json({ error: 'Upload a valid PDF, Excel .xls/.xlsx, or CSV file' });

  let records;
  try {
    records = await parseTollChargeRecords(req.file.buffer, format);
  } catch (parseError) {
    return res.status(400).json({ error: parseError.message || 'The toll statement could not be read' });
  }

  return res.json({
    records: records.map((record) => ({
      date: record.date.toISOString().slice(0, 10),
      amount: Number((Math.round(record.amount * 100) / 100).toFixed(2)),
      ...(record.vehicleNumber ? { vehicleNumber: record.vehicleNumber } : {}),
    })),
  });
}

module.exports = { calculateTollCharges };
