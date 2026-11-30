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

function calculateTotals(records) {
  const groups = new Map();
  let totalCents = 0;

  records.forEach((record) => {
    const date = record.date.toISOString().slice(0, 10);
    const vehicleNumber = record.vehicleNumber || 'Unknown vehicle';
    const key = `${date}\0${vehicleNumber}`;
    const amountCents = Math.round(record.amount * 100);
    const group = groups.get(key) || { date, vehicleNumber, transactionCount: 0, amountCents: 0 };
    group.transactionCount += 1;
    group.amountCents += amountCents;
    totalCents += amountCents;
    groups.set(key, group);
  });

  const rows = [...groups.values()]
    .sort((left, right) => left.date.localeCompare(right.date)
      || left.vehicleNumber.localeCompare(right.vehicleNumber))
    .map(({ amountCents, ...group }) => ({ ...group, amount: Number((amountCents / 100).toFixed(2)) }));

  return {
    rows,
    totals: {
      transactionCount: records.length,
      amount: Number((totalCents / 100).toFixed(2)),
    },
  };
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

  return res.json(calculateTotals(records));
}

module.exports = { calculateTollCharges };
