const test = require('node:test');
const assert = require('node:assert/strict');
const ExcelJS = require('exceljs');
const PDFDocument = require('pdfkit');
const TollChargeCalculation = require('../src/models/TollChargeCalculation');
const Vehicle = require('../src/models/Vehicle');
const {
  listTollChargeUploads,
  createTollChargeUpload,
  downloadTollChargeUpload,
  deleteTollChargeUpload,
} = require('../src/controllers/tollChargeCalculationController');
const { parseTollChargeRecords } = require('../src/utils/advanceVerification');
const { parseTollRouteWorkbook } = require('../src/utils/tollRouteWorkbook');

async function workbookBuffer(rows, dateNumberFormat = '') {
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet('Toll Statement');
  if (dateNumberFormat) worksheet.getColumn(1).numFmt = dateNumberFormat;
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
    setHeader(name, value) {
      this.headers = { ...this.headers, [name]: value };
      return this;
    },
    send(body) {
      this.body = body;
      return this;
    },
  };
}

test('saves uploaded toll statements and parsed records for later calculation', async (t) => {
  const originals = {
    findOne: TollChargeCalculation.findOne,
    create: TollChargeCalculation.create,
    findById: Vehicle.findById,
  };
  const vehicleId = '507f1f77bcf86cd799439011';
  const customerId = '507f1f77bcf86cd799439012';
  const buffer = Buffer.from(
    'Transaction Date,Toll Amount,Vehicle Number\n'
    + '10/11/2026,"₹120.50",KA01AB1234\n'
    + '10/11/2026,25.25,KA01AB1234\n'
    + '11/11/2026,80.00,KA02CD5678\n'
    + '12/11/2026,50.00,\n'
  );
  let savedUpload;
  TollChargeCalculation.findOne = async () => null;
  TollChargeCalculation.create = async (data) => {
    savedUpload = data;
    return { toObject: () => ({ ...data, _id: 'upload-1' }) };
  };
  Vehicle.findById = () => ({
    select: async () => ({ _id: vehicleId, customer: customerId, vehicleNumber: 'KA01AB1234' }),
  });
  t.after(() => {
    TollChargeCalculation.findOne = originals.findOne;
    TollChargeCalculation.create = originals.create;
    Vehicle.findById = originals.findById;
  });

  const res = response();
  await createTollChargeUpload({
    body: { vehicleId, month: '2026-11' },
    file: { originalname: 'toll-statement.csv', buffer },
    user: { role: 'super_admin', id: 'user-id' },
  }, res);

  assert.equal(res.statusCode, 201);
  assert.equal(savedUpload.customer, customerId);
  assert.equal(savedUpload.vehicle, vehicleId);
  assert.equal(savedUpload.month, '2026-11');
  assert.deepEqual(savedUpload.fileData, buffer);
  assert.equal(savedUpload.tollRecordsParserVersion, 10);
  assert.deepEqual(savedUpload.tollRecords, [
    { date: new Date('2026-11-10T00:00:00.000Z'), amount: 120.5, vehicleNumber: 'KA01AB1234' },
    { date: new Date('2026-11-10T00:00:00.000Z'), amount: 25.25, vehicleNumber: 'KA01AB1234' },
    { date: new Date('2026-11-11T00:00:00.000Z'), amount: 80, vehicleNumber: 'KA02CD5678' },
    { date: new Date('2026-11-12T00:00:00.000Z'), amount: 50 },
  ]);
  assert.equal(res.body.upload.fileData, undefined);
  assert.equal(res.body.upload.fileHash, undefined);
  assert.equal(res.body.upload.defaultVehicleNumber, 'KA01AB1234');
  assert.equal(res.body.upload.tollRecords.length, 4);

  TollChargeCalculation.findOne = async () => ({ _id: 'existing-upload' });
  const duplicate = response();
  await createTollChargeUpload({
    body: { vehicleId, month: '2026-11' },
    file: { originalname: 'toll-statement.csv', buffer },
    user: { role: 'super_admin', id: 'user-id' },
  }, duplicate);
  assert.equal(duplicate.statusCode, 409);
  assert.match(duplicate.body.error, /exact toll statement file has already been uploaded/);
});

test('rejects unreadable toll statements without saving them', async (t) => {
  const originals = {
    findOne: TollChargeCalculation.findOne,
    create: TollChargeCalculation.create,
    findById: Vehicle.findById,
  };
  const vehicleId = '507f1f77bcf86cd799439011';
  TollChargeCalculation.findOne = async () => null;
  TollChargeCalculation.create = async () => {
    throw new Error('Invalid toll statement must not be persisted');
  };
  Vehicle.findById = () => ({
    select: async () => ({
      _id: vehicleId,
      customer: '507f1f77bcf86cd799439012',
      vehicleNumber: 'KA01AB1234',
    }),
  });
  t.after(() => {
    TollChargeCalculation.findOne = originals.findOne;
    TollChargeCalculation.create = originals.create;
    Vehicle.findById = originals.findById;
  });

  const res = response();
  await createTollChargeUpload({
    body: { vehicleId, month: '2026-11' },
    file: { originalname: 'invalid.csv', buffer: Buffer.from('Date,Plaza\n10/11/2026,Some Plaza\n') },
    user: { role: 'super_admin', id: 'user-id' },
  }, res);

  assert.equal(res.statusCode, 400);
  assert.match(res.body.error, /Date, Toll Reader Time, or Txn Time column and an Amount/);
});

test('prefers Toll Reader Time over Txn Time and parses every statement row', async () => {
  const csv = Buffer.from(
    'Toll Reader Time,Txn Time,Vehicle Number,Amount\n'
    + '2026-11-08T01:00:00,2026-11-08T01:01:00,KA01AB1234,275.00\n'
    + '2026-11-01T00:37:58,2026-11-01T00:38:23,KA01AB1234,90.00\n'
  );
  assert.deepEqual(await parseTollChargeRecords(csv, 'csv'), [
    { date: new Date('2026-11-07T19:30:00.000Z'), amount: 275, vehicleNumber: 'KA01AB1234' },
    { date: new Date('2026-10-31T19:07:58.000Z'), amount: 90, vehicleNumber: 'KA01AB1234' },
  ]);

  const tollReaderOnly = Buffer.from(
    'Toll Reader Time,Vehicle Number,Amount\n'
    + '2026-11-08T01:00:00,KA01AB1234,275.00\n'
  );
  assert.deepEqual(await parseTollChargeRecords(tollReaderOnly, 'csv'), [
    { date: new Date('2026-11-07T19:30:00.000Z'), amount: 275, vehicleNumber: 'KA01AB1234' },
  ]);
});

test('parses toll transaction times and vehicle numbers', async () => {
  const csv = Buffer.from(
    'Txn time,Vehicle Number,Amount\n'
    + '10/11/2026 14:30:45,KA01AB1234,120.50\n'
    + '11/11/2026 08:15:00,KA02CD5678,80.00\n'
    + '2026-11-12T00:00:00,KA03EF7890,25.00\n'
    + '2026-11-13T00:00:00+05:30,KA04GH1234,30.00\n'
  );
  assert.deepEqual(await parseTollChargeRecords(csv, 'csv'), [
    { date: new Date('2026-11-10T09:00:45.000Z'), amount: 120.5, vehicleNumber: 'KA01AB1234' },
    { date: new Date('2026-11-11T02:45:00.000Z'), amount: 80, vehicleNumber: 'KA02CD5678' },
    { date: new Date('2026-11-11T18:30:00.000Z'), amount: 25, vehicleNumber: 'KA03EF7890' },
    { date: new Date('2026-11-12T18:30:00.000Z'), amount: 30, vehicleNumber: 'KA04GH1234' },
  ]);
});

test('parses Licence Plate No, Transaction Date Time and Amount(DR) headers', async () => {
  const csv = Buffer.from(
    'Licence Plate No,Transaction Date Time,Amount(DR)\n'
    + 'KA01AB1234,2026-11-08T01:00:00,275.00\n'
  );
  assert.deepEqual(await parseTollChargeRecords(csv, 'csv'), [
    { date: new Date('2026-11-07T19:30:00.000Z'), amount: 275, vehicleNumber: 'KA01AB1234' },
  ]);
});

test('parses tollReaderDate workbook headers', async () => {
  const csv = Buffer.from(
    'tollReaderDate,truckNo,amount\n'
    + '2026-11-26 12:30:00,TN28BL6304,2610\n'
    + '2026-11-27 00:02:29,TN28BL6304,295\n'
  );
  assert.deepEqual(await parseTollChargeRecords(csv, 'csv'), [
    { date: new Date('2026-11-26T07:00:00.000Z'), amount: 2610, vehicleNumber: 'TN28BL6304' },
    { date: new Date('2026-11-26T18:32:29.000Z'), amount: 295, vehicleNumber: 'TN28BL6304' },
  ]);
});

test('captures the Toll Route name for rows that have one', async () => {
  const csv = Buffer.from(
    'Txn time,Vehicle Number,Amount,Toll Route\n'
    + '10/11/2026 14:30:45,KA01AB1234,120.50,Hosur Toll Plaza\n'
    + '11/11/2026 08:15:00,KA02CD5678,80.00,\n'
  );
  assert.deepEqual(await parseTollChargeRecords(csv, 'csv'), [
    {
      date: new Date('2026-11-10T09:00:45.000Z'),
      amount: 120.5,
      vehicleNumber: 'KA01AB1234',
      tollRouteName: 'Hosur Toll Plaza',
    },
    { date: new Date('2026-11-11T02:45:00.000Z'), amount: 80, vehicleNumber: 'KA02CD5678' },
  ]);
});

test('lists saved toll statements scoped to the authorized vehicle and month', async (t) => {
  const originals = { find: TollChargeCalculation.find, findById: Vehicle.findById };
  const vehicleId = '507f1f77bcf86cd799439011';
  const customerId = '507f1f77bcf86cd799439012';
  let query;
  const upload = {
    toObject() {
      return {
        _id: 'upload-1',
        customer: customerId,
        vehicle: { vehicleNumber: 'KA01AB1234' },
        month: '2026-11',
        fileData: Buffer.from('private'),
        fileHash: 'private-hash',
        tollRecordsParserVersion: 3,
        tollRecords: [],
      };
    },
  };
  const otherVehicleUpload = {
    toObject() {
      return {
        _id: 'upload-2',
        customer: customerId,
        vehicle: { vehicleNumber: 'KA02CD5678' },
        month: '2026-11',
        tollRecords: [],
      };
    },
  };
  TollChargeCalculation.find = (filter) => {
    if (filter.$or) return { select: async () => [] };
    query = filter;
    return {
      populate() { return this; },
      sort: async () => [upload, otherVehicleUpload],
    };
  };
  Vehicle.findById = () => ({
    select: async () => ({ _id: vehicleId, customer: customerId, vehicleNumber: 'KA01AB1234' }),
  });
  t.after(() => {
    TollChargeCalculation.find = originals.find;
    Vehicle.findById = originals.findById;
  });

  const res = response();
  await listTollChargeUploads({
    query: { vehicleId, month: '2026-11' },
    user: { role: 'super_admin' },
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(String(query.customer), customerId);
  assert.equal(query.vehicle, undefined);
  assert.equal(query.month, '2026-11');
  assert.equal(res.body.uploads.length, 2);
  assert.equal(res.body.uploads[0].fileData, undefined);
  assert.equal(res.body.uploads[0].fileHash, undefined);
  assert.equal(res.body.uploads[0].tollRecordsParserVersion, undefined);
  assert.equal(res.body.uploads[0].defaultVehicleNumber, 'KA01AB1234');
  assert.equal(res.body.uploads[1].defaultVehicleNumber, 'KA02CD5678');
});

test('reparses saved Toll Reader statements after the parser version changes', async (t) => {
  const originals = { find: TollChargeCalculation.find, findById: Vehicle.findById };
  const vehicleId = '507f1f77bcf86cd799439011';
  const customerId = '507f1f77bcf86cd799439012';
  const fileData = await pdfBuffer([
    'Wallet Account Statement',
    'Toll Reader Time TXN Time Vehicle No Type Amount Opening Balance Closing Balance',
    '13-11-2026 13-11-2026',
    'TN88L9439 DEBIT NATHAKKARAI PLAZA 058002 Lane5 179453162216648 375 6783 6408',
    '01:00:07 01:10:09',
  ]);
  const legacyUpload = {
    _id: 'legacy-upload',
    customer: customerId,
    vehicle: { vehicleNumber: 'TN88L9439' },
    month: '2026-11',
    originalName: 'legacy-tolls.pdf',
    fileData,
    tollRecords: [{ date: new Date('2026-11-13T00:00:00.000Z'), amount: 375 }],
    tollRecordsParserVersion: 3,
    async save() {},
    toObject() {
      return {
        _id: this._id,
        customer: this.customer,
        vehicle: this.vehicle,
        month: this.month,
        originalName: this.originalName,
        fileData: this.fileData,
        tollRecords: this.tollRecords,
        tollRecordsParserVersion: this.tollRecordsParserVersion,
      };
    },
  };
  TollChargeCalculation.find = (filter) => {
    if (filter.$or) return { select: async () => [legacyUpload] };
    return {
      populate() { return this; },
      sort: async () => [legacyUpload],
    };
  };
  Vehicle.findById = () => ({
    select: async () => ({ _id: vehicleId, customer: customerId, vehicleNumber: 'TN88L9439' }),
  });
  t.after(() => {
    TollChargeCalculation.find = originals.find;
    Vehicle.findById = originals.findById;
  });

  const res = response();
  await listTollChargeUploads({
    query: { vehicleId, month: '2026-11' },
    user: { role: 'super_admin' },
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(legacyUpload.tollRecordsParserVersion, 10);
  assert.equal(legacyUpload.tollRecords[0].date.toISOString(), '2026-11-12T19:30:07.000Z');
  assert.equal(legacyUpload.tollRecords[0].amount, 375);
  assert.equal(res.body.uploads[0].tollRecords[0].date.toISOString(), '2026-11-12T19:30:07.000Z');
});

test('keeps stored records when a legacy toll statement cannot be reparsed', async (t) => {
  const originals = { find: TollChargeCalculation.find, findById: Vehicle.findById };
  const vehicleId = '507f1f77bcf86cd799439011';
  const customerId = '507f1f77bcf86cd799439012';
  const fileData = await pdfBuffer(['Unrelated statement with no toll rows']);
  const legacyUpload = {
    _id: 'unparseable-upload',
    customer: customerId,
    vehicle: { vehicleNumber: 'TN88L9439' },
    month: '2026-11',
    originalName: 'old-tolls.pdf',
    fileData,
    tollRecords: [{ date: new Date('2026-11-13T00:00:00.000Z'), amount: 375 }],
    tollRecordsParserVersion: 3,
    async save() {},
    toObject() {
      return {
        _id: this._id,
        customer: this.customer,
        vehicle: this.vehicle,
        month: this.month,
        originalName: this.originalName,
        fileData: this.fileData,
        tollRecords: this.tollRecords,
        tollRecordsParserVersion: this.tollRecordsParserVersion,
      };
    },
  };
  TollChargeCalculation.find = (filter) => {
    if (filter.$or) return { select: async () => [legacyUpload] };
    return {
      populate() { return this; },
      sort: async () => [legacyUpload],
    };
  };
  Vehicle.findById = () => ({
    select: async () => ({ _id: vehicleId, customer: customerId, vehicleNumber: 'TN88L9439' }),
  });
  t.after(() => {
    TollChargeCalculation.find = originals.find;
    Vehicle.findById = originals.findById;
  });

  const res = response();
  await listTollChargeUploads({
    query: { vehicleId, month: '2026-11' },
    user: { role: 'super_admin' },
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(legacyUpload.tollRecordsParserVersion, 3);
  assert.equal(res.body.uploads[0].tollRecords[0].amount, 375);
});

test('skips Toll Reader PDF rows without a time and reports them', async () => {
  const fileData = await pdfBuffer([
    'Wallet Account Statement',
    'Toll Reader Time TXN Time Vehicle No Type Amount Opening Balance Closing Balance',
    '13-11-2026 13-11-2026',
    'TN88L9439 DEBIT NATHAKKARAI PLAZA 058002 Lane5 179453162216648 375 6783 6408',
    '01:00:07 01:10:09',
    'TN88L9439 DEBIT NATHAKKARAI PLAZA 058002 Lane5 179453162216649 375 6408 6033',
  ]);
  const unparsedRows = [];
  const records = await parseTollChargeRecords(fileData, 'pdf', unparsedRows);

  assert.equal(records.length, 1);
  assert.equal(records[0].amount, 375);
  assert.equal(unparsedRows.length, 1);
  assert.equal(unparsedRows[0].reason, 'Missing Toll Reader Time');
  assert.match(unparsedRows[0].text, /179453162216649/);
});

test('downloads a saved toll statement with safe attachment headers', async (t) => {
  const originalFindById = TollChargeCalculation.findById;
  const fileData = Buffer.from('saved toll statement');
  TollChargeCalculation.findById = () => ({
    select: async () => ({
      contentType: 'text/csv',
      fileData,
      originalName: 'Toll "statement".csv',
    }),
  });
  t.after(() => {
    TollChargeCalculation.findById = originalFindById;
  });

  const res = response();
  await downloadTollChargeUpload({
    params: { verificationId: '507f1f77bcf86cd799439011' },
    user: { role: 'super_admin' },
  }, res);

  assert.equal(res.headers['Content-Type'], 'text/csv');
  assert.equal(res.headers['Content-Length'], fileData.length);
  assert.match(res.headers['Content-Disposition'], /^attachment; filename="Toll _statement_.csv"/);
  assert.deepEqual(res.body, fileData);
});

test('rejects deleting a saved statement owned by another customer', async (t) => {
  const originalFindById = TollChargeCalculation.findById;
  const statementId = '507f1f77bcf86cd799439011';
  let deleted = false;
  TollChargeCalculation.findById = async () => ({
    customer: '507f1f77bcf86cd799439013',
    deleteOne: async () => { deleted = true; },
  });
  t.after(() => {
    TollChargeCalculation.findById = originalFindById;
  });

  const res = response();
  await deleteTollChargeUpload({
    params: { verificationId: statementId },
    user: { role: 'customer_admin', customer: '507f1f77bcf86cd799439012' },
  }, res);

  assert.equal(res.statusCode, 403);
  assert.equal(deleted, false);

  TollChargeCalculation.findById = async () => ({
    customer: '507f1f77bcf86cd799439012',
    month: new Date().toISOString().slice(0, 7),
    deleteOne: async () => { deleted = true; },
  });
  const authorized = response();
  await deleteTollChargeUpload({
    params: { verificationId: statementId },
    user: { role: 'customer_admin', customer: '507f1f77bcf86cd799439012' },
  }, authorized);
  assert.equal(authorized.statusCode, 200);
  assert.equal(deleted, true);
});

test('parses toll-specific headers from Excel and selectable-text PDF documents', async () => {
  const excelTxnTime = (Date.UTC(2026, 10, 10) - Date.UTC(1899, 11, 30)) / 86400000 + 0.75;
  const workbook = await workbookBuffer([
    ['Txn time', 'Vehicle Reg No', 'Toll Charge'],
    [new Date('2026-11-10T18:45:00.000Z'), 'KA01AB1234', 125.5],
    [excelTxnTime, 'KA01AB1234', 30.75],
    [new Date('2026-11-10T00:00:00.000Z'), 'KA01AB1234', 5],
  ], 'dd/mm/yyyy hh:mm:ss');
  const pdf = await pdfBuffer([
    'Txn Time Vehicle Number Toll Amount',
    '11-Nov-2026 KA02CD5678 80.25',
  ]);

  assert.deepEqual(await parseTollChargeRecords(workbook, 'xlsx'), [{
    date: new Date('2026-11-10T13:15:00.000Z'),
    amount: 125.5,
    vehicleNumber: 'KA01AB1234',
  }, {
    date: new Date('2026-11-10T12:30:00.000Z'),
    amount: 30.75,
    vehicleNumber: 'KA01AB1234',
  }, {
    date: new Date('2026-11-09T18:30:00.000Z'),
    amount: 5,
    vehicleNumber: 'KA01AB1234',
  }]);
  assert.deepEqual(await parseTollChargeRecords(pdf, 'pdf'), [{
    date: new Date('2026-11-11T00:00:00.000Z'),
    amount: 80.25,
    vehicleNumber: 'KA02CD5678',
  }]);
});

test('uses HPCL Fastag Travel date/time and Closing TAG Balance for Pool to Tag rows', async () => {
  const pdf = await pdfBuffer([
    'STATEMENT OF ACCOUNT',
    'Consolidated Transaction Details',
    'Vehicle Number Travel date time Processed date time Activity Pool Dr/Cr Tag Dr/Cr Closing Pool Balance Closing TAG Balance (Rs)',
    'KA01AG',
    '9418',
    '30-11-2',
    '026 07:2',
    '6:23',
    '30-11-2',
    '026 07:2',
    '6:56',
    '007420635',
    '220_045001',
    'Guduru Toll Plaza 045001 Toll -585.00 0.00',
    'KA01AG',
    '9418',
    '30-11-2',
    '026 07:2',
    '6:23',
    '30-11-2',
    '026 07:2',
    '6:55',
    '007420635',
    '220_045001_AUTOPAY',
    'Guduru Toll Plaza 045001 Pool to Tag -585.00 +585.00 4909.60 585.00',
    'KA01AG',
    '9418',
    '29-11-2',
    '026 21:0',
    '3:33',
    '29-11-2',
    '026 21:0',
    '4:07',
    '213888090',
    '000407768_350032_AUTOPAY',
    'Komalla Fee Plaza 350032 Pool to Tag -380.00 +380.00 6179.60 380.00',
  ]);

  assert.deepEqual(await parseTollChargeRecords(pdf, 'pdf'), [
    {
      date: new Date('2026-11-30T01:56:23.000Z'),
      amount: 585,
      vehicleNumber: 'KA01AG9418',
    },
    {
      date: new Date('2026-11-29T15:33:33.000Z'),
      amount: 380,
      vehicleNumber: 'KA01AG9418',
    },
  ]);
});

test('parses all multi-line Toll Reader PDF rows by Toll Reader Time, not file order', async () => {
  const pdf = await pdfBuffer([
    'Wallet Account Statement',
    'Toll Reader Time TXN Time Vehicle No Type Amount Opening Balance Closing Balance',
    '08-11-2026 08-11-2026',
    '01:00:00 01:01:00',
    'KA01AH6269 DEBIT 356383 LN005 275 5000 4725',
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
  ]);

  assert.deepEqual(await parseTollChargeRecords(pdf, 'pdf'), [
    {
      date: new Date('2026-11-07T19:30:00.000Z'),
      amount: 275,
      vehicleNumber: 'KA01AH6269',
    },
    {
      date: new Date('2026-10-31T19:07:58.000Z'),
      amount: 90,
      vehicleNumber: 'KA01AH6269',
      tollPlazaName: 'BRAHAMARAKOTLU TOLL PLAZA',
    },
    {
      date: new Date('2026-11-06T19:13:04.000Z'),
      amount: 270,
      vehicleNumber: 'KA01AH6269',
    },
  ]);

  const tollReaderOnlyPdf = await pdfBuffer([
    'Wallet Account Statement',
    'Toll Reader Time Vehicle No Type Amount Opening Balance Closing Balance',
    '08-11-2026',
    '01:00:00',
    'KA01AH6269 DEBIT 356383 LN005 275 5000 4725',
  ]);
  assert.deepEqual(await parseTollChargeRecords(tollReaderOnlyPdf, 'pdf'), [{
    date: new Date('2026-11-07T19:30:00.000Z'),
    amount: 275,
    vehicleNumber: 'KA01AH6269',
  }]);
});

test('reads each toll route column as a route header followed by its toll names', async () => {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Sheet1');
  sheet.getCell('A1').value = 'IPPL, Chennai → Mannargudi → IPPL, Chennai';
  sheet.getCell('A2').value = 'Athur Toll Plaza';
  sheet.getCell('A3').value = 'Vanagaram Toll Plaza';
  sheet.getCell('B1').value = 'IPPL, Chennai → Trichy → IPPL, Chennai';
  sheet.getCell('B2').value = 'Brahamarakotlu Toll Plaza';
  const buffer = await workbook.xlsx.writeBuffer();

  assert.deepEqual(await parseTollRouteWorkbook(buffer, 'xlsx'), [
    {
      route: 'IPPL, Chennai → Mannargudi → IPPL, Chennai',
      tollNames: ['Athur Toll Plaza', 'Vanagaram Toll Plaza'],
    },
    {
      route: 'IPPL, Chennai → Trichy → IPPL, Chennai',
      tollNames: ['Brahamarakotlu Toll Plaza'],
    },
  ]);
});

test('keeps Toll Reader Time when a separate TXN date follows it', async () => {
  const pdf = await pdfBuffer([
    'Wallet Account Statement',
    'Toll Reader Time TXN Time Vehicle No Type Amount Opening Balance Closing Balance',
    '27-11-2026',
    '01:58:26',
    '27-11-2026',
    '03:24:55 TN28BL6304 DEBIT VANAGARAM TOLL PLAZA 360034 B06 179573009476707 295 4697 4402',
  ]);

  assert.deepEqual(await parseTollChargeRecords(pdf, 'pdf'), [{
    date: new Date('2026-11-26T20:28:26.000Z'),
    amount: 295,
    vehicleNumber: 'TN28BL6304',
    tollPlazaName: 'VANAGARAM TOLL PLAZA',
  }]);
});

test('skips CREDIT refund rows in Excel toll statements', async () => {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Sheet1');
  sheet.addRow(['Toll Reader Time', 'Vehicle Number', 'Type', 'Amount']);
  sheet.addRow(['01-12-2026 00:16:34', 'TN28BJ6378', 'DEBIT', 395]);
  sheet.addRow(['26-11-2026 16:58:21', 'TN28BJ6378', 'CREDIT', 210]);
  const buffer = await workbook.xlsx.writeBuffer();

  assert.deepEqual(await parseTollChargeRecords(buffer, 'xlsx'), [{
    date: new Date('2026-11-30T18:46:34.000Z'),
    amount: 395,
    vehicleNumber: 'TN28BJ6378',
  }]);
});

test('reads the toll plaza from the otherPartyName column in Excel toll statements', async () => {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Sheet1');
  sheet.addRow(['tollReaderDate', 'truckNo', 'type', 'otherPartyName', 'amount']);
  sheet.addRow(['2026-12-01T00:16:34.000Z', 'TN28BJ6378', 'DEBIT', 'ATHUR TOLL PLAZA', 395]);
  const buffer = await workbook.xlsx.writeBuffer();

  assert.deepEqual(await parseTollChargeRecords(buffer, 'xlsx'), [{
    date: new Date('2026-12-01T00:16:34.000Z'),
    amount: 395,
    vehicleNumber: 'TN28BJ6378',
    tollPlazaName: 'ATHUR TOLL PLAZA',
  }]);
});

test('ignores summary dates when reading the first Toll Reader row time', async () => {
  const pdf = await pdfBuffer([
    'Wallet Account Statement',
    'Debit Count From Date Opening Balance To Date',
    '295 2026-12-01 00:00:00 11052 2026-12-30 23:59:00',
    'Toll Reader Time TXN Time Vehicle No Type Amount Opening Balance Closing Balance',
    '01-12-2026',
    '00:16:34',
    '01-12-2026',
    '00:17:10 TN28BJ6378 DEBIT ATHUR TOLL PLAZA 360030 LN006 179606442966244 NETCAC2633500190967340 395 11052 10657',
  ]);

  assert.deepEqual(await parseTollChargeRecords(pdf, 'pdf'), [{
    date: new Date('2026-11-30T18:46:34.000Z'),
    amount: 395,
    vehicleNumber: 'TN28BJ6378',
    tollPlazaName: 'ATHUR TOLL PLAZA',
  }]);
});
