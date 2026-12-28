const test = require('node:test');
const assert = require('node:assert/strict');
const ExcelJS = require('exceljs');
const { parseTripWorkbookRows, isCompleteImportedTrip } = require('../src/routes/metaRoutes');

async function buildWorkbook(turnTime) {
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet('Trips');
  worksheet.addRow(['Vehicle No.', 'Turn Date', 'Turn Time']);
  worksheet.addRow(['TN01AB1234', '2025-01-10', turnTime]);
  return workbook;
}

test('parses a PM turn time without throwing', async () => {
  const rows = parseTripWorkbookRows(await buildWorkbook('10:30 PM'));
  assert.equal(rows.length, 1);
  assert.equal(rows[0].turnDate.toISOString(), '2025-01-10T17:00:00.000Z');
});

test('converts 12 AM to midnight IST', async () => {
  const rows = parseTripWorkbookRows(await buildWorkbook('12:15 am'));
  assert.equal(rows[0].turnDate.toISOString(), '2025-01-09T18:45:00.000Z');
});

test('parses the three Other Expenses groups from a trip row', async () => {
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet('Trip');
  const headers = ['Vehicle No.', 'Turn Date', 'Turn Time'];
  for (let i = 0; i < 27; i += 1) headers.push(`Col${i}`);
  headers.push('Category', 'Amount(Rs)', 'Date', 'Category', 'Amount(Rs)', 'Date', 'Category', 'Amount(Rs)', 'Date');
  worksheet.addRow(headers);
  const values = ['TN01AB1234', '2026-11-26', '06:00'];
  for (let i = 0; i < 27; i += 1) values.push('');
  values.push('puntcure', 1000, '26.11.2026', 'firegun', 100, '26.11.2026', '', '', '');
  worksheet.addRow(values);

  const [row] = parseTripWorkbookRows(workbook);
  assert.deepEqual(row.otherExpenses.map((e) => e.description), ['puntcure', 'firegun', '']);
  assert.deepEqual(row.otherExpenses.map((e) => e.amount), [1000, 100, null]);
  assert.equal(row.otherExpenses[0].date.getDate(), 26);
  assert.equal(row.otherExpenses[0].date.getMonth(), 10);
});

test('reads Other Expenses dates from the "Expenses Date" header', async () => {
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet('Trip');
  const headers = ['Vehicle No.', 'Turn Date', 'Turn Time'];
  for (let i = 0; i < 27; i += 1) headers.push(`Col${i}`);
  headers.push('Category', 'Amount(Rs)', 'Expenses Date', 'Category', 'Amount(Rs)', 'Expenses Date', 'Category', 'Amount(Rs)', 'Expenses Date');
  worksheet.addRow(headers);
  const values = ['TN01AB1234', '2026-11-26', '06:00'];
  for (let i = 0; i < 27; i += 1) values.push('');
  values.push('Puncture', 1000, '27.11.2026', 'Firegun', 100, '28.11.2026', '', '', '');
  worksheet.addRow(values);

  const [row] = parseTripWorkbookRows(workbook);
  assert.deepEqual(row.otherExpenses.map((e) => e.description), ['Puncture', 'Firegun', '']);
  assert.equal(row.otherExpenses[0].date.getDate(), 27);
  assert.equal(row.otherExpenses[1].date.getDate(), 28);
});

test('maps the Load Turn group to turnDate and the Unload Turn date to unTurnDate', async () => {
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet('Trip');
  worksheet.addRow([
    'Vehicle No.', 'Date', 'Date of loading', 'Cleaner', 'Turn', 'Turn', 'Date', 'Date', 'Date', 'Turn Date', 'Turn Time',
  ]);
  worksheet.addRow(['KA01AH6269', '13.12.2026', new Date(2026, 11, 13), 100, 100, 10, '13.12.2026', '13.12.2026', '14.12.2026', new Date(2026, 11, 15), new Date(Date.UTC(1900, 0, 5, 6, 0))]);

  const [row] = parseTripWorkbookRows(workbook);
  assert.equal(row.unTurnNumber, 100);
  assert.equal(row.turnNumber, 10);
  assert.equal(row.unTurnDate.getDate(), 14);
  assert.equal(row.unTurnDate.getMonth(), 11);
  assert.equal(row.unloadingDate.getDate(), 14);
  assert.equal(row.unloadingDate.getMonth(), 11);
  assert.equal(row.turnDate.toISOString(), '2026-12-15T00:30:00.000Z');
});

test('reads a single Unload Turn column under its group label', async () => {
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet('Trip');
  worksheet.addRow([null, null, null, null, 'Unload Turn']);
  worksheet.addRow(['Vehicle No.', null, null, null, 'Turn', 'Date']);
  worksheet.addRow(['KA01AH6269', null, null, null, 20, '02.12.2026']);

  const [row] = parseTripWorkbookRows(workbook);
  assert.equal(row.unTurnNumber, 20);
  assert.equal(row.turnNumber, null);
  assert.equal(row.unTurnDate.getDate(), 2);
  assert.equal(row.unTurnDate.getMonth(), 11);
});

test('reads the Unload Turn date from the Date column under the Unload Turn group label', async () => {
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet('Trip');
  worksheet.addRow([null, null, 'Unload Turn']);
  worksheet.addRow(['Vehicle No.', 'Date', 'Turn', 'Turn', 'Date', 'Date']);
  worksheet.addRow(['KA01AH6269', '01.12.2026', 7, 10, '14.12.2026', '20.12.2026']);

  const [row] = parseTripWorkbookRows(workbook);
  assert.equal(row.unTurnNumber, 7);
  assert.equal(row.turnNumber, 10);
  assert.equal(row.unTurnDate.getDate(), 14);
});

test('reads the unloading date from the Unloading Date column', async () => {
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet('Trip');
  worksheet.addRow([null, null, 'Unload Turn']);
  worksheet.addRow(['Vehicle No.', 'Turn', 'Date', 'Unloading Date']);
  worksheet.addRow(['KA01AH6269', 7, '14.12.2026', '16.12.2026']);

  const [row] = parseTripWorkbookRows(workbook);
  assert.equal(row.unloadingDate.getDate(), 16);
  assert.equal(row.unTurnDate.getDate(), 14);
});

test('reads the diesel date from the Diesel Date column of a diesel statement', async () => {
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet('Trip');
  worksheet.addRow(['Vehicle No.', 'Volume', 'Total Value', 'Payment Method', 'Diesel Date']);
  worksheet.addRow(['TN88L9439', 200, 19000, 'Diesel Card', '07.12.2026']);

  const [row] = parseTripWorkbookRows(workbook);
  assert.equal(row.dieselVolume, 200);
  assert.equal(row.dieselDate.getDate(), 7);
});

test('reads the RTO date from the column after RTO Amount, separate from the advance date', async () => {
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet('Trip');
  worksheet.addRow([null, 'Advance', 'Advance', null, null, 'RTO Expenses', 'RTO Expenses']);
  worksheet.addRow(['Vehicle No.', 'Amount', 'Advance Date', 'Loading Cleaner Expense', 'Parking', 'Amount', 'Date']);
  worksheet.addRow(['TN88L9439', 3000, '02.12.2026', 100, 300, 300, '03.12.2026']);

  const [row] = parseTripWorkbookRows(workbook);
  assert.equal(row.advanceDate.getDate(), 2);
  assert.equal(row.rtoAmount, 300);
  assert.equal(row.rtoDate.getDate(), 3);
});

test('reads the Unload Turn date from the Unload Turn Date column', async () => {
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet('Trip');
  worksheet.addRow(['Vehicle No.', 'Turn', 'Unload Turn Date', 'Unloading Date']);
  worksheet.addRow(['KA01AH6269', 30, '14.12.2026', '16.12.2026']);

  const [row] = parseTripWorkbookRows(workbook);
  assert.equal(row.unTurnDate.getDate(), 14);
  assert.equal(row.unloadingDate.getDate(), 16);
});

test('parses dotted Indian dates and separates statement rows into trips', async () => {
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet('Trip');
  worksheet.addRow([
    'Vehicle No.', 'Amount', 'Date', 'Loading Location', 'Date of loading',
    'Loading Weight(ton)', 'Corporation', 'State', 'Unloading Location',
    'Unloading Weight', 'Trip KM (Two Way)', 'KM Return (Two Way)',
    'Turn', 'Date', 'Fillion Oder Loaction', 'Turn Date', 'Turn Time', 'Date',
  ]);
  worksheet.addRow(['KL09AY9412', 5000, '19.11.2026', 'COCHIN', '19.11.2026', 17.5, 'HPC', 'KL', 'Palghat', 17.5, 294, 294, 10, '20.11.2026', 'COCHIN', '26.11.2026', '06:00', '25.11.2026']);
  worksheet.addRow(['KL09AY9412', 5000, '26.11.2026', 'COCHIN', '26.11.2026', 17.4, 'HPC', 'KL', 'Palghat', 17.4, 294, 294, 12, '27.11.2026', 'COCHIN', '29.11.2026', '06:00', '28.11.2026']);
  worksheet.addRow(['KL09AY9412', 5000, '29.11.2026', 'COCHIN', '29.11.2026', 17.4, 'HPC', 'KL', 'Palghat', 17.4, 294, 294, 15, '30.11.2026', 'COCHIN', '05.11.2026', '06:00', '30.11.2026']);

  const rows = parseTripWorkbookRows(workbook);
  assert.equal(rows.length, 3);
  assert.equal(rows[0].loadingDate.getDate(), 19);
  assert.equal(rows[1].loadingDate.getDate(), 26);
  assert.equal(rows[2].loadingDate.getDate(), 29);
  assert.equal(rows[0].corporation, 'HPC-KL');
  assert.equal(rows[0].tripKm, 294);
  assert.equal(rows[0].returnKm, 294);
  assert.equal(isCompleteImportedTrip({
    loadingLocation: 'COCHIN',
    loadingDate: new Date('2026-11-19T00:00:00.000Z'),
    unloadingLocation: 'Palghat',
    unloadingDate: new Date('2026-11-25T00:00:00.000Z'),
    turnNumber: 10,
    turnDate: new Date('2026-11-20T00:00:00.000Z'),
  }), true);
});

test('a later statement file joins the open trip only when its date is inside the trip dates', () => {
  const { isRowDateInsideTrip } = require('../src/routes/metaRoutes');
  const trip = {
    loadingDate: new Date('2026-11-19T00:00:00.000Z'),
    turnDate: new Date('2026-11-25T00:00:00.000Z'),
  };
  assert.equal(isRowDateInsideTrip({ dieselDate: new Date('2026-11-21T00:00:00.000Z') }, trip), true);
  assert.equal(isRowDateInsideTrip({ advanceDate: new Date('2026-11-19T00:00:00.000Z') }, trip), true);
  assert.equal(isRowDateInsideTrip({ rtoDate: new Date('2026-11-26T00:00:00.000Z') }, trip), false);
  assert.equal(isRowDateInsideTrip({ dieselDate: new Date('2026-11-10T00:00:00.000Z') }, trip), false);
  assert.equal(isRowDateInsideTrip({}, trip), true);
});

test('an advance, diesel or expense entry belongs only to a trip whose dates cover its date', () => {
  const { isEntryDateInsideTrip } = require('../src/routes/metaRoutes');
  const trip = {
    loadingDate: new Date('2026-12-03T00:00:00.000Z'),
    turnDate: new Date('2026-12-08T00:00:00.000Z'),
  };
  assert.equal(isEntryDateInsideTrip(new Date('2026-12-07T00:00:00.000Z'), trip), true);
  assert.equal(isEntryDateInsideTrip(new Date('2026-12-15T00:00:00.000Z'), trip), false);
  assert.equal(isEntryDateInsideTrip(new Date('2026-12-01T00:00:00.000Z'), trip), false);
  assert.equal(isEntryDateInsideTrip(new Date('2026-12-07T00:00:00.000Z'), { loadingDate: trip.loadingDate }), true);
  assert.equal(isEntryDateInsideTrip(new Date('2026-12-07T00:00:00.000Z'), {}), false);
});

test('an advance, diesel or RTO entry belongs to the trip running until the next loading date', () => {
  const { tripForEntryDate } = require('../src/routes/metaRoutes');
  const first = { _id: 'first', loadingDate: new Date('2026-12-01T00:00:00.000Z') };
  const second = { _id: 'second', loadingDate: new Date('2026-12-06T00:00:00.000Z') };
  const trips = [second, first];
  assert.equal(tripForEntryDate(new Date('2026-12-02T00:00:00.000Z'), trips)._id, 'first');
  assert.equal(tripForEntryDate(new Date('2026-12-05T00:00:00.000Z'), trips)._id, 'first');
  assert.equal(tripForEntryDate(new Date('2026-12-06T00:00:00.000Z'), trips)._id, 'second');
  assert.equal(tripForEntryDate(new Date('2026-12-20T00:00:00.000Z'), trips)._id, 'second');
  assert.equal(tripForEntryDate(new Date('2026-11-30T00:00:00.000Z'), trips), null);
});

test('re-importing a statement row does not duplicate its advance', () => {
  const { addMissingEntries, sameMoneyEntry } = require('../src/routes/metaRoutes');
  const saved = [{ amount: 3000, date: new Date('2026-12-02T18:30:00.000Z') }];
  addMissingEntries(saved, [{ amount: 3000, date: new Date('2026-12-02T18:30:00.000Z') }], sameMoneyEntry);
  addMissingEntries(saved, [{ amount: 3000, date: new Date('2026-12-06T18:30:00.000Z') }], sameMoneyEntry);
  assert.equal(saved.length, 2);
});
