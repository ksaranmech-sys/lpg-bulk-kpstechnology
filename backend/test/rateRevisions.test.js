const test = require('node:test');
const assert = require('node:assert/strict');
const ExcelJS = require('exceljs');
const { parseRateSheet, applyRevisionsToTable } = require('../src/utils/rateRevisions');

async function workbookFrom(rows) {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Rates');
  rows.forEach((row) => sheet.addRow(row));
  return workbook;
}

test('parses a wide rate sheet into table and row entries, skipping blank cells', async () => {
  const workbook = await workbookFrom([
    ['KM', 'TN 18MT', 'ka-21mt'],
    ['0~50', 610.5, null],
    ['451 Normal base', '3.7', 3.5],
  ]);
  const { entries } = parseRateSheet(workbook);
  assert.deepEqual(entries, [
    { tableId: 'tn-18mt', rowKey: 'km-0-50', value: 610.5 },
    { tableId: 'tn-18mt', rowKey: 'normal-451', value: 3.7 },
    { tableId: 'ka-21mt', rowKey: 'normal-451', value: 3.5 },
  ]);
});

test('imports uploaded columns for every state, including KL, for pricing', async () => {
  const workbook = await workbookFrom([
    ['KM', 'TN 18MT', 'AP 18MT', 'KL 21MT', 'KA 21MT'],
    ['0~50', 610.5, 590, 700, 620],
  ]);
  const { entries } = parseRateSheet(workbook);
  assert.deepEqual(entries, [
    { tableId: 'tn-18mt', rowKey: 'km-0-50', value: 610.5 },
    { tableId: 'ap-18mt', rowKey: 'km-0-50', value: 590 },
    { tableId: 'kl-21mt', rowKey: 'km-0-50', value: 700 },
    { tableId: 'ka-21mt', rowKey: 'km-0-50', value: 620 },
  ]);
});

test('rejects the whole file on an unknown table, unknown row or invalid value', async () => {
  const workbook = await workbookFrom([
    ['KM', 'TN 18MT', 'XX 19MT'],
    ['0~50', -4, 5],
    ['999~1000', 1, 2],
  ]);
  assert.throws(() => parseRateSheet(workbook), (err) => {
    assert.equal(err.status, 400);
    assert.match(err.message, /Nothing was uploaded/);
    assert.ok(err.errors.some((message) => /unknown rate table "XX 19MT"/.test(message)));
    assert.ok(err.errors.some((message) => /invalid rate "-4"/.test(message)));
    assert.ok(err.errors.some((message) => /unknown rate row "999~1000"/.test(message)));
    return true;
  });
});

test('an applied revision changes only the effective month onwards and leaves earlier months as calculated', () => {
  const table = {
    id: 'tn-18mt',
    months: ['2025-11', '2025-12', '2026-01'],
    rows: [{
      key: 'km-0-50',
      values: {
        '2025-11': { value: 600, calculated: 600 },
        '2025-12': { value: 601, calculated: 601 },
        '2026-01': { value: 602, calculated: 602 },
      },
    }],
  };
  applyRevisionsToTable(table, [{
    effectiveMonth: '2025-12',
    appliedAt: new Date('2025-12-05'),
    entries: [{ tableId: 'tn-18mt', rowKey: 'km-0-50', value: 650 }],
  }]);
  assert.equal(table.rows[0].values['2025-11'].value, 600);
  assert.equal(table.rows[0].values['2025-12'].value, 650);
  assert.equal(table.rows[0].values['2026-01'].value, 650);
  assert.equal(table.rows[0].values['2026-01'].calculated, 602);
});
