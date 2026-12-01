const test = require('node:test');
const assert = require('node:assert/strict');
const ExcelJS = require('exceljs');
const PDFDocument = require('pdfkit');
const { calculateTollCharges } = require('../src/controllers/tollChargeCalculationController');
const { parseTollChargeRecords } = require('../src/utils/advanceVerification');

async function workbookBuffer(rows) {
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet('Toll Statement');
  rows.forEach((row) => worksheet.addRow(row));
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

function pdfBuffer(lines) {
  return new Promise((resolve, reject) => {
    const document = new PDFDocument();
    const chunks = [];
    document.on('data', (chunk) => chunks.push(chunk));
    document.on('end', () => resolve(Buffer.concat(chunks)));
    document.on('error', reject);
    lines.forEach((line) => document.text(line));
    document.end();
  });
}

function response() {
  return {
    statusCode: 200,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

test('returns toll transactions with dates and vehicle identifiers for trip matching', async () => {
  const req = {
    file: {
      originalname: 'toll-statement.csv',
      buffer: Buffer.from(
        'Transaction Date,Toll Amount,Vehicle Number\n'
        + '10/11/2026,"₹120.50",KA01AB1234\n'
        + '10/11/2026,25.25,KA01AB1234\n'
        + '11/11/2026,80.00,KA02CD5678\n'
        + '12/11/2026,50.00,\n'
      ),
    },
  };
  const res = response();

  await calculateTollCharges(req, res);

  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body, {
    records: [
      { date: '2026-11-10', amount: 120.5, vehicleNumber: 'KA01AB1234' },
      { date: '2026-11-10', amount: 25.25, vehicleNumber: 'KA01AB1234' },
      { date: '2026-11-11', amount: 80, vehicleNumber: 'KA02CD5678' },
      { date: '2026-11-12', amount: 50 },
    ],
  });
});

test('parses Toll Reader Txn time values and vehicle numbers', async () => {
  const req = {
    file: {
      originalname: 'toll-reader.csv',
      buffer: Buffer.from(
        'Txn time,Vehicle Number,Amount\n'
        + '10/11/2026 14:30:45,KA01AB1234,120.50\n'
        + '11/11/2026 08:15:00,KA02CD5678,80.00\n'
      ),
    },
  };
  const res = response();

  await calculateTollCharges(req, res);

  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body, {
    records: [
      { date: '2026-11-10', amount: 120.5, vehicleNumber: 'KA01AB1234' },
      { date: '2026-11-11', amount: 80, vehicleNumber: 'KA02CD5678' },
    ],
  });
});

test('rejects toll documents without dated amount columns', async () => {
  const req = {
    file: {
      originalname: 'invalid.csv',
      buffer: Buffer.from('Date,Plaza\n10/11/2026,Some Plaza\n'),
    },
  };
  const res = response();

  await calculateTollCharges(req, res);

  assert.equal(res.statusCode, 400);
  assert.match(res.body.error, /Date or Txn Time column and an Amount, Debit, or Withdrawal column \(or Toll Amount\/Charge\)/);
});

test('parses toll-specific headers from Excel and selectable-text PDF documents', async () => {
  const excelTxnTime = (Date.UTC(2026, 10, 10) - Date.UTC(1899, 11, 30)) / 86400000 + 0.75;
  const workbook = await workbookBuffer([
    ['Txn time', 'Vehicle Reg No', 'Toll Charge'],
    [new Date('2026-11-10T18:45:00.000Z'), 'KA01AB1234', 125.5],
    [excelTxnTime, 'KA01AB1234', 30.75],
  ]);
  const pdf = await pdfBuffer([
    'Txn Time Vehicle Number Toll Amount',
    '11-Nov-2026 KA02CD5678 80.25',
  ]);

  assert.deepEqual(await parseTollChargeRecords(workbook, 'xlsx'), [{
    date: new Date('2026-11-10T00:00:00.000Z'),
    amount: 125.5,
    vehicleNumber: 'KA01AB1234',
  }, {
    date: new Date('2026-11-10T00:00:00.000Z'),
    amount: 30.75,
    vehicleNumber: 'KA01AB1234',
  }]);
  assert.deepEqual(await parseTollChargeRecords(pdf, 'pdf'), [{
    date: new Date('2026-11-11T00:00:00.000Z'),
    amount: 80.25,
    vehicleNumber: 'KA02CD5678',
  }]);
});

test('parses multi-line Toll Reader PDF rows using Txn Time and Amount before balances', async () => {
  const pdf = await pdfBuffer([
    'Wallet Account Statement',
    'Toll Reader Time TXN Time Vehicle No Type Amount Opening Balance Closing Balance',
    '01-11-2026 01-11-2026',
    '00:37:58 00:38:23',
    'KA01AH6269 DEBIT BRAHAMARAKOTLU TOLL',
    'PLAZA 356023 LN002 90 18082 17992',
    '06-11-2026',
    '11037644 CREDIT 10000 2422 12422',
    '15:46:09',
    '07-11-2026 07-11-2026',
    '00:43:04 00:45:32',
    'KA01AH6269 DEBIT 257003 L06 270 10857 10587',
    'Toll Reader Time TXN Time Vehicle No Type Amount Opening Balance Closing Balance',
    '08-11-2026 08-11-2026',
    '01:00:00 01:01:00',
    'KA01AH6269 DEBIT 356383 LN005 275 5000 4725',
  ]);

  assert.deepEqual(await parseTollChargeRecords(pdf, 'pdf'), [
    {
      date: new Date('2026-11-01T00:00:00.000Z'),
      amount: 90,
      vehicleNumber: 'KA01AH6269',
    },
    {
      date: new Date('2026-11-07T00:00:00.000Z'),
      amount: 270,
      vehicleNumber: 'KA01AH6269',
    },
    {
      date: new Date('2026-11-08T00:00:00.000Z'),
      amount: 275,
      vehicleNumber: 'KA01AH6269',
    },
  ]);
});
