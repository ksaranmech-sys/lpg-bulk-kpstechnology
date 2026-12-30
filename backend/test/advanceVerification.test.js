const test = require('node:test');
const assert = require('node:assert/strict');
const ExcelJS = require('exceljs');
const XLSX = require('@e965/xlsx');
const PDFDocument = require('pdfkit');
const AdvanceVerification = require('../src/models/AdvanceVerification');
const Vehicle = require('../src/models/Vehicle');
const { parseAdvanceRecords } = require('../src/utils/advanceVerification');

async function workbookBuffer(rows) {
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet('Advance Statement');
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

test('parses CSV and Excel advance statements with optional vehicle numbers', async () => {
  const expected = [
    { date: new Date('2026-10-10T00:00:00.000Z'), amount: 1250.25, vehicleNumber: 'KA01AH6269' },
    { date: new Date('2026-10-11T00:00:00.000Z'), amount: 500, vehicleNumber: 'KA01AH6269' },
    { date: new Date('2026-10-12T00:00:00.000Z'), amount: 75, vehicleNumber: '1234' },
  ];
  const csv = Buffer.from(
    '\uFEFFDate,Amount,Vehicle Number\n'
    + '10/10/2026,"₹1,250.25",6269\n'
    + '11-Oct-2026,500,\n'
    + '12/10/2026,75,1234\n'
  );
  const workbook = await workbookBuffer([
    ['Txn Date', 'Advance Amount', 'Vehicle No'],
    ['10/10/2026', '1,250.25', 'KA01AH6269'],
    ['11-Oct-2026', 500, ''],
    ['12/10/2026', 75, 'KA02AB1234'],
  ]);

  assert.deepEqual(await parseAdvanceRecords(csv, 'csv', 'KA01AH6269'), expected);
  assert.deepEqual(await parseAdvanceRecords(workbook, 'xlsx', 'KA01AH6269'), [
    { date: new Date('2026-10-10T00:00:00.000Z'), amount: 1250.25, vehicleNumber: 'KA01AH6269' },
    { date: new Date('2026-10-11T00:00:00.000Z'), amount: 500, vehicleNumber: 'KA01AH6269' },
    { date: new Date('2026-10-12T00:00:00.000Z'), amount: 75, vehicleNumber: 'KA02AB1234' },
  ]);
});

test('matches the misspelled vechile no advance workbook column', async () => {
  const workbook = await workbookBuffer([
    ['S.NO', 'Date', 'vechile no', 'Driver Name', 'DISCRIPTION', 'amount'],
    ['1', '04.11.2026', 'KA01AG8995', 'VIJAY', '', 10000],
    ['2', '04.11.2026', 'TN88L9439', 'PERUMAL', '', 10000],
    ['3', '06.11.2026', 'KA01AG8995', 'VIJAY', '', 4000],
  ]);

  assert.deepEqual(await parseAdvanceRecords(workbook, 'xlsx', 'KA01AG8995'), [
    { date: new Date('2026-11-04T00:00:00.000Z'), amount: 10000, vehicleNumber: 'KA01AG8995' },
    { date: new Date('2026-11-04T00:00:00.000Z'), amount: 10000, vehicleNumber: 'TN88L9439' },
    { date: new Date('2026-11-06T00:00:00.000Z'), amount: 4000, vehicleNumber: 'KA01AG8995' },
  ]);
});

test('matches advance narration vehicle suffixes instead of bank reference numbers', async () => {
  const workbook = await workbookBuffer([
    ['Date', 'Narration', 'Withdrawal Amt.', 'Deposit Amt.'],
    ['02/11/2026', 'IMPS-630625499645-NEW-IDIB-XXXXXX7880-ADVANCE FOR 6378', 4000, ''],
    ['04/11/2026', 'ASHOK KUMAR 6269-IDIB-XXXXX7544-ADVANCE FOR 6269', 3000, ''],
    ['10/11/2026', 'MANIKANDAN 6304-SBIN-XXXXXXX8752-6304 ADVANCE', 2000, ''],
    ['26/11/2026', 'IMPS-633062148362-NANDHAGOPAL 6378-IDIB-XXXXXX7880-6378 ADVANCE', 4000, ''],
  ]);

  assert.deepEqual(await parseAdvanceRecords(workbook, 'xlsx', 'TN28BJ6378'), [
    { date: new Date('2026-11-02T00:00:00.000Z'), amount: 4000, vehicleNumber: 'TN28BJ6378' },
    { date: new Date('2026-11-04T00:00:00.000Z'), amount: 3000, vehicleNumber: '6269' },
    { date: new Date('2026-11-10T00:00:00.000Z'), amount: 2000, vehicleNumber: '6304' },
    { date: new Date('2026-11-26T00:00:00.000Z'), amount: 4000, vehicleNumber: 'TN28BJ6378' },
  ]);
  assert.deepEqual(await parseAdvanceRecords(workbook, 'xlsx', 'TN20AA6269'), [
    { date: new Date('2026-11-02T00:00:00.000Z'), amount: 4000, vehicleNumber: '6378' },
    { date: new Date('2026-11-04T00:00:00.000Z'), amount: 3000, vehicleNumber: 'TN20AA6269' },
    { date: new Date('2026-11-10T00:00:00.000Z'), amount: 2000, vehicleNumber: '6304' },
    { date: new Date('2026-11-26T00:00:00.000Z'), amount: 4000, vehicleNumber: '6378' },
  ]);
});

test('parses withdrawal and debit values from statements, preferring them over other amounts', async () => {
  const csv = Buffer.from(
    'Date,Withdrawal,Deposit,Vehicle Number\n'
    + '10/10/2026,"1,250","5,000",6269\n'
    + '11/10/2026,,"2,000",6269\n'
  );
  const workbook = await workbookBuffer([
    ['Date', 'Amount', 'Debit Amount', 'Driver Mobile Number'],
    ['10/10/2026', 5000, 1250, '9876543210'],
  ]);
  const withdrawalWorkbook = await workbookBuffer([
    ['Date', 'Withdrawal Amount', 'Vehicle Number'],
    ['10/10/2026', 1250, 'KA01AH6269'],
  ]);
  const bankStatementRows = Array.from({ length: 20 }, () => []);
  bankStatementRows.push(
    ['Date', 'Narration', 'Chq./Ref.No.', 'Value Dt', 'Withdrawal Amt.', 'Deposit Amt.', 'Closing Balance'],
    ['01/10/2026', 'UPI credit', '00001234', '01/10/2026', '', 4000, 4281.59],
    ['01/10/2026', 'ADVANCE IMPS-6269', '00005678', '01/10/2026', 4000, '', 281.59],
    ['02/10/2026', 'ADVANCE vehicle 1234 Driver 9876543210', '00005679', '02/10/2026', 2000, '', 2281.59],
    ['03/10/2026', 'ADBLUE transfer', '00001234', '03/10/2026', 1500, '', 781.59],
    ['04/10/2026', 'ADVANCE-6269 reference 1234', '00005680', '04/10/2026', 500, '', 281.59],
  );
  const bankStatement = await workbookBuffer(bankStatementRows);

  assert.deepEqual(await parseAdvanceRecords(csv, 'csv', 'KA01AH6269'), [{
    date: new Date('2026-10-10T00:00:00.000Z'),
    amount: 1250,
    vehicleNumber: 'KA01AH6269',
  }]);
  assert.deepEqual(await parseAdvanceRecords(workbook, 'xlsx', 'KA01AH6269'), [{
    date: new Date('2026-10-10T00:00:00.000Z'),
    amount: 1250,
    driverMobileNumber: '9876543210',
  }]);
  assert.deepEqual(await parseAdvanceRecords(withdrawalWorkbook, 'xlsx', 'KA01AH6269'), [{
    date: new Date('2026-10-10T00:00:00.000Z'),
    amount: 1250,
    vehicleNumber: 'KA01AH6269',
  }]);
  assert.deepEqual(await parseAdvanceRecords(bankStatement, 'xlsx', 'KA01AH6269'), [{
    date: new Date('2026-10-01T00:00:00.000Z'),
    amount: 4000,
    vehicleNumber: '6269',
    lastFourOnly: true,
  }, {
    date: new Date('2026-10-02T00:00:00.000Z'),
    amount: 2000,
    vehicleNumber: '1234',
    lastFourOnly: true,
    driverMobileNumber: '9876543210',
  }, {
    date: new Date('2026-10-04T00:00:00.000Z'),
    amount: 500,
    vehicleNumber: '6269',
    lastFourOnly: true,
  }]);
});

test('keeps bank debits without the word advance and leaves unnamed debits unassigned', async () => {
  const bankStatement = await workbookBuffer([
    ['Date', 'Narration', 'Chq./Ref.No.', 'Value Dt', 'Withdrawal Amt.', 'Deposit Amt.', 'Closing Balance'],
    ['14/12/2026', 'UPI-SENTHIL-KPS 6269 VALVE SER', '00001', '14/12/2026', 5000, '', 1000],
    ['15/12/2026', 'UPI-PAYMENT FROM PHONE', '00002', '15/12/2026', 300, '', 700],
    ['16/12/2026', 'IMPS-123-NAME-KA01AH6269', '00003', '16/12/2026', 1000, '', -300],
  ]);

  assert.deepEqual(await parseAdvanceRecords(bankStatement, 'xlsx', 'KA01AH6269'), [{
    date: new Date('2026-12-14T00:00:00.000Z'),
    amount: 5000,
    vehicleNumber: '6269',
    lastFourOnly: true,
  }, {
    date: new Date('2026-12-16T00:00:00.000Z'),
    amount: 1000,
    vehicleNumber: 'KA01AH6269',
  }]);
});

test('parses driver mobile number identifiers from spreadsheet and PDF statements', async () => {
  const csv = Buffer.from(
    'Date,Amount,Driver Mobile Number\n'
    + '10/10/2026,1250,9876543210\n'
  );
  const workbook = await workbookBuffer([
    ['Txn Date', 'Advance Amount', 'Driver Mobile No'],
    ['10/10/2026', 1250, '+91 98765 43210'],
  ]);
  const pdfBeforeAmount = await pdfBuffer([
    'Transaction Date Driver Mobile Number Amount',
    '10-Nov-2026 9876543210 1,250.50',
  ]);
  const pdfAfterAmount = await pdfBuffer([
    'Transaction Date Amount Driver Mobile Number',
    '11-Nov-2026 750.00 919123456789',
    '12-Nov-2026 600.00 98765 43210',
  ]);

  assert.deepEqual(await parseAdvanceRecords(csv, 'csv', 'KA01AH6269'), [{
    date: new Date('2026-10-10T00:00:00.000Z'),
    amount: 1250,
    driverMobileNumber: '9876543210',
  }]);
  assert.deepEqual(await parseAdvanceRecords(workbook, 'xlsx', 'KA01AH6269'), [{
    date: new Date('2026-10-10T00:00:00.000Z'),
    amount: 1250,
    driverMobileNumber: '9876543210',
  }]);
  assert.deepEqual(await parseAdvanceRecords(pdfBeforeAmount, 'pdf', 'KA01AH6269'), [{
    date: new Date('2026-11-10T00:00:00.000Z'),
    amount: 1250.5,
    driverMobileNumber: '9876543210',
  }]);
  assert.deepEqual(await parseAdvanceRecords(pdfAfterAmount, 'pdf', 'KA01AH6269'), [{
    date: new Date('2026-11-11T00:00:00.000Z'),
    amount: 750,
    driverMobileNumber: '9123456789',
  }, {
    date: new Date('2026-11-12T00:00:00.000Z'),
    amount: 600,
    driverMobileNumber: '9876543210',
  }]);
});

test('parses selectable-text PDF full and numeric vehicle suffixes before amounts', async () => {
  const pdf = await pdfBuffer([
    'Transaction Date Vehicle Number Amount',
    '10-Nov-2026 KA01AH6269 1,250.50',
    '11-Nov-2026 6304 750.00',
  ]);
  assert.deepEqual(await parseAdvanceRecords(pdf, 'pdf', 'KA03CD5678'), [
    {
      date: new Date('2026-11-10T00:00:00.000Z'),
      amount: 1250.5,
      vehicleNumber: 'KA01AH6269',
    },
    {
      date: new Date('2026-11-11T00:00:00.000Z'),
      amount: 750,
      vehicleNumber: '6304',
    },
  ]);

  const amountBeforeVehicle = await pdfBuffer([
    'Transaction Date Amount Vehicle Number',
    '12-Nov-2026 4,500.00 6269',
  ]);
  assert.deepEqual(await parseAdvanceRecords(amountBeforeVehicle, 'pdf', 'KA03CD5678'), [{
    date: new Date('2026-11-12T00:00:00.000Z'),
    amount: 4500,
    vehicleNumber: '6269',
  }]);
});

test('keeps narration printed after a bank statement page footer with its withdrawal', async () => {
  const statementLines = [
    'Date Narration Chq./Ref.No. Value Dt Withdrawal Amt. Deposit Amt. Closing Balance',
    '01/12/26 UPI-MAYAKANNAN 0000842682733502 01/12/26 8,000.00 52,000.00',
    'Page No .: 6',
    'MR. K SARAVANAN',
    '-- 6 of 12 --',
    'IB0001715-842682733502-6269 VALVE FIX',
    'STATEMENT SUMMARY :-',
    'Opening Balance Dr Count Cr Count Debits Credits Closing Bal',
    '60,000.00 1 0 8,000.00 0.00 52,000.00',
  ];
  assert.deepEqual(await parseAdvanceRecords(await pdfBuffer(statementLines), 'pdf', 'KA01AH6269'), [
    { date: new Date('2026-12-01T00:00:00.000Z'), amount: 8000, vehicleNumber: '6269', lastFourOnly: true },
  ]);
});

test('parses bank statement PDFs with wrapped narrations, matching full numbers and 4-digit suffixes', async () => {
  const statementLines = [
    'Date Narration Chq./Ref.No. Value Dt Withdrawal Amt. Deposit Amt. Closing Balance',
    '01/12/26 UPI-SARAVANAN 0000113050510449 01/12/26 8,000.00 53,871.60',
    '01/12/26 IMPS-633564486579-VELMURUGAN',
    'P-KVBL-XXXX',
    '0000633564486579 01/12/26 4,000.00 49,871.60',
    'XXXXXXXX3821-TN28BJ6378 ADVANCE',
    'Page No .: 1',
    'Statement of account From : 01/12/2026 To : 28/12/2026',
    '02/12/26 IMPS-633665133637-ASHOK KUMAR 6269-IDIB-',
    'XXXXX7544-KA01AH6269 ADVANCE',
    '0000633665133637 02/12/26 6,000.00 43,871.60',
    '03/12/26 ADVANCE REFUND 0000777777777777 03/12/26 1,000.00 44,871.60',
    '04/12/26 SALARY 6304 0000888888888888 04/12/26 1,000.00 43,871.60',
    '05/12/26 UPI-**0893@AXL 0000999999999999 05/12/26 1,000.00 42,871.60',
    'STATEMENT SUMMARY :-',
    'Opening Balance Dr Count Cr Count Debits Credits Closing Bal',
    '45,871.60 4 1 12,000.00 1,000.00 42,871.60',
  ];
  assert.deepEqual(await parseAdvanceRecords(await pdfBuffer(statementLines), 'pdf', 'KA01AH6269'), [
    { date: new Date('2026-12-01T00:00:00.000Z'), amount: 4000, vehicleNumber: 'TN28BJ6378' },
    { date: new Date('2026-12-02T00:00:00.000Z'), amount: 6000, vehicleNumber: 'KA01AH6269' },
    { date: new Date('2026-12-04T00:00:00.000Z'), amount: 1000, vehicleNumber: '6304', lastFourOnly: true },
    { date: new Date('2026-12-05T00:00:00.000Z'), amount: 1000, vehicleNumber: '0893', lastFourOnly: true },
  ]);

  const unreconciledLines = statementLines.map((line) => line.replace('4,000.00 49,871.60', '4,500.00 49,871.60'));
  await assert.rejects(
    parseAdvanceRecords(await pdfBuffer(unreconciledLines), 'pdf', 'KA01AH6269'),
    /PDF row 3 does not match the statement's running balance/
  );
});

test('keeps bank withdrawals with only a 4-digit vehicle suffix, matched on last four digits', async () => {
  const statementLines = [
    'Date Narration Chq./Ref.No. Value Dt Withdrawal Amt. Deposit Amt. Closing Balance',
    '01/12/26 NEFT-3821-6304 ADVANCE 01/12/26 4,000.00 41,871.60',
    '02/12/26 OIL SERVICE 6304 02/12/26 1,000.00 40,871.60',
    '03/12/26 SALARY 6304 03/12/26 1,000.00 39,871.60',
    'STATEMENT SUMMARY :-',
    'Opening Balance Dr Count Cr Count Debits Credits Closing Bal',
    '45,871.60 3 0 6,000.00 0.00 39,871.60',
  ];
  assert.deepEqual(await parseAdvanceRecords(await pdfBuffer(statementLines), 'pdf', 'TN28BL6304'), [
    { date: new Date('2026-12-01T00:00:00.000Z'), amount: 4000, vehicleNumber: '6304', lastFourOnly: true },
    { date: new Date('2026-12-02T00:00:00.000Z'), amount: 1000, vehicleNumber: '6304', lastFourOnly: true },
    { date: new Date('2026-12-03T00:00:00.000Z'), amount: 1000, vehicleNumber: '6304', lastFourOnly: true },
  ]);
});

test('uses the payee vehicle suffix over a remark on a wrapped bank statement line', async () => {
  const statementLines = [
    'Date Narration Chq./Ref.No. Value Dt Withdrawal Amt. Deposit Amt. Closing Balance',
    '08/12/26 IMPS-634268434298-NANDHAGOPAL 6378-IDIB-',
    'XXXXXX7880-SALARY 6304 0000634268434298 08/12/26 20,000.00 45,323.60',
    '09/12/26 UPI-TVS VEHICLE MOBILITY-***************',
    '**********0586@HDFCBANK-HDFC0MERUPI-0023 OIL SERVICE 6304 0000002319357737 09/12/26 1,000.00 44,323.60',
    'STATEMENT SUMMARY :-',
    'Opening Balance Dr Count Cr Count Debits Credits Closing Bal',
    '65,323.60 2 0 21,000.00 0.00 44,323.60',
  ];
  assert.deepEqual(await parseAdvanceRecords(await pdfBuffer(statementLines), 'pdf', 'TN28BJ6378'), [
    { date: new Date('2026-12-08T00:00:00.000Z'), amount: 20000, vehicleNumber: '6378', lastFourOnly: true },
    { date: new Date('2026-12-09T00:00:00.000Z'), amount: 1000, vehicleNumber: '6304', lastFourOnly: true },
  ]);
});

test('parses legacy .xls advance statements', async () => {
  const workbook = {
    SheetNames: ['Advance Statement'],
    Sheets: {
      'Advance Statement': XLSX.utils.aoa_to_sheet([
        ['Txn Date', 'Advance Amount', 'Vehicle No'],
        ['10/10/2026', '1,250.25', 'KA01AH6269'],
        ['11/10/2026', 500, ''],
      ]),
    },
  };
  const buffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xls' });

  assert.deepEqual(await parseAdvanceRecords(buffer, 'xls', 'KA01AH6269'), [
    { date: new Date('2026-10-10T00:00:00.000Z'), amount: 1250.25, vehicleNumber: 'KA01AH6269' },
    { date: new Date('2026-10-11T00:00:00.000Z'), amount: 500, vehicleNumber: 'KA01AH6269' },
  ]);
});

test('rejects statements without Date and Amount columns and negative advance amounts', async () => {
  await assert.rejects(
    parseAdvanceRecords(Buffer.from('Date,Quantity\n10/10/2026,50\n'), 'csv'),
    /Date column and an Amount, Debit, or Withdrawal column/
  );
  await assert.rejects(
    parseAdvanceRecords(Buffer.from('Date,Amount\n10/10/2026,-50\n'), 'csv'),
    /non-negative Amount/
  );
});

test('lists advance uploads filtered by record date and authorized vehicle', async (t) => {
  const originals = { find: AdvanceVerification.find, findById: Vehicle.findById };
  const vehicleId = '507f1f77bcf86cd799439011';
  let query;
  const upload = {
    _id: 'upload-1',
    toObject() {
      return { _id: this._id, fileHash: 'private-hash', fileData: Buffer.from('private') };
    },
  };
  AdvanceVerification.find = (filter) => {
    query = filter;
    return {
      select() { return this; },
      populate() { return this; },
      sort: async () => [upload],
    };
  };
  Vehicle.findById = () => ({
    select: async () => ({
      _id: vehicleId,
      customer: '507f1f77bcf86cd799439012',
    }),
  });
  t.after(() => {
    AdvanceVerification.find = originals.find;
    Vehicle.findById = originals.findById;
  });

  const result = response();
  const { listAdvanceVerifications } = require('../src/controllers/advanceVerificationController');
  await listAdvanceVerifications({
    query: { vehicleId, fromDate: '2026-10-01', toDate: '2026-10-31' },
    user: { role: 'super_admin' },
  }, result);

  assert.equal(result.statusCode, 200);
  assert.equal(String(query.customer), '507f1f77bcf86cd799439012');
  assert.deepEqual(query.advanceRecords.$elemMatch.date, {
    $gte: new Date('2026-10-01T00:00:00.000Z'),
    $lte: new Date('2026-10-31T00:00:00.000Z'),
  });
  assert.equal(result.body.uploads[0].fileHash, undefined);
  assert.equal(result.body.uploads[0].fileData, undefined);
});

test('creates an advance verification upload and rejects a duplicate file', async (t) => {
  const originals = {
    findOne: AdvanceVerification.findOne,
    create: AdvanceVerification.create,
    findById: Vehicle.findById,
  };
  const vehicleId = '507f1f77bcf86cd799439011';
  const customerId = '507f1f77bcf86cd799439012';
  const legacyWorkbook = {
    SheetNames: ['Advances'],
    Sheets: {
      Advances: XLSX.utils.aoa_to_sheet([['Date', 'Amount'], ['10/10/2026', 500]]),
    },
  };
  const buffer = XLSX.write(legacyWorkbook, { type: 'buffer', bookType: 'xls' });
  let savedUpload;
  AdvanceVerification.findOne = async () => null;
  Vehicle.findById = () => ({
    select: async () => ({
      _id: vehicleId,
      customer: customerId,
      vehicleNumber: 'KA01AH6269',
    }),
  });
  AdvanceVerification.create = async (upload) => {
    savedUpload = upload;
    return { toObject: () => ({ ...upload, _id: 'new-upload' }) };
  };
  t.after(() => {
    AdvanceVerification.findOne = originals.findOne;
    AdvanceVerification.create = originals.create;
    Vehicle.findById = originals.findById;
  });

  const { createAdvanceVerification } = require('../src/controllers/advanceVerificationController');
  const created = response();
  await createAdvanceVerification({
    body: { vehicleId, month: '2026-10' },
    file: { originalname: 'advances.xls', buffer },
    user: { role: 'super_admin', id: 'user-id' },
  }, created);
  assert.equal(created.statusCode, 201);
  assert.deepEqual(savedUpload.advanceRecords, [{
    date: new Date('2026-10-10T00:00:00.000Z'),
    amount: 500,
    vehicleNumber: 'KA01AH6269',
  }]);
  assert.equal(savedUpload.contentType, 'application/vnd.ms-excel');

  AdvanceVerification.findOne = async () => ({ _id: 'existing-upload' });
  const duplicate = response();
  await createAdvanceVerification({
    body: { vehicleId, month: '2026-10' },
    file: { originalname: 'advances.xls', buffer },
    user: { role: 'super_admin', id: 'user-id' },
  }, duplicate);
  assert.equal(duplicate.statusCode, 409);
  assert.match(duplicate.body.error, /exact statement file has already been uploaded/);
});
