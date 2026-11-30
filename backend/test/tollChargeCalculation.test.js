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

test('calculates document-only toll totals grouped by vehicle and date', async () => {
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
    rows: [
      { date: '2026-11-10', vehicleNumber: 'KA01AB1234', transactionCount: 2, amount: 145.75 },
      { date: '2026-11-11', vehicleNumber: 'KA02CD5678', transactionCount: 1, amount: 80 },
      { date: '2026-11-12', vehicleNumber: 'Unknown vehicle', transactionCount: 1, amount: 50 },
    ],
    totals: { transactionCount: 4, amount: 275.75 },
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
  assert.match(res.body.error, /Date column and an Amount, Debit, or Withdrawal column \(or Toll Amount\/Charge\)/);
});

test('parses toll-specific headers from Excel and selectable-text PDF documents', async () => {
  const workbook = await workbookBuffer([
    ['Transaction Date', 'Vehicle Reg No', 'Toll Charge'],
    ['10-Nov-2026', 'KA01AB1234', 125.5],
  ]);
  const pdf = await pdfBuffer([
    'Transaction Date Vehicle Number Toll Amount',
    '11-Nov-2026 KA02CD5678 80.25',
  ]);

  assert.deepEqual(await parseTollChargeRecords(workbook, 'xlsx'), [{
    date: new Date('2026-11-10T00:00:00.000Z'),
    amount: 125.5,
    vehicleNumber: 'KA01AB1234',
  }]);
  assert.deepEqual(await parseTollChargeRecords(pdf, 'pdf'), [{
    date: new Date('2026-11-11T00:00:00.000Z'),
    amount: 80.25,
    vehicleNumber: 'KA02CD5678',
  }]);
});
