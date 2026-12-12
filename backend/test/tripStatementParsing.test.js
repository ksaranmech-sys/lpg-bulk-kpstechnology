const test = require('node:test');
const assert = require('node:assert/strict');
const ExcelJS = require('exceljs');
const { parseTripWorkbookRows } = require('../src/routes/metaRoutes');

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
  assert.equal(rows[0].unTurnDate.getHours(), 22);
  assert.equal(rows[0].unTurnDate.getMinutes(), 30);
});

test('converts 12 AM to midnight', async () => {
  const rows = parseTripWorkbookRows(await buildWorkbook('12:15 am'));
  assert.equal(rows[0].unTurnDate.getHours(), 0);
  assert.equal(rows[0].unTurnDate.getMinutes(), 15);
});
