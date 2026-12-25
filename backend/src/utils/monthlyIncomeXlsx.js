// Monthly Income Excel workbook: one sheet, one row per unloading, with numeric cells and real dates so
// Excel can sort, filter and total the columns.
const ExcelJS = require('exceljs');
const { monthlyIncomeColumns, monthlyIncomeRecords } = require('./monthlyIncomeTable');

const NUMBER_FORMAT = '#,##0.00';
const DATE_FORMAT = 'dd-mmm-yyyy';

// Builds the .xlsx file as a Buffer.
async function buildMonthlyIncomeXlsx(income) {
  const columns = monthlyIncomeColumns(income.taxLabel);
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Monthly Income');
  sheet.columns = columns.map(({ header, key, width }) => ({ header, key, width }));
  sheet.getRow(1).font = { bold: true };
  sheet.views = [{ state: 'frozen', ySplit: 1 }];

  monthlyIncomeRecords(income).forEach((record) => {
    const row = sheet.addRow(record);
    columns.forEach((column) => {
      if (column.type === 'date') row.getCell(column.key).numFmt = DATE_FORMAT;
      if (column.type === 'number') row.getCell(column.key).numFmt = NUMBER_FORMAT;
    });
  });

  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } };
  return workbook.xlsx.writeBuffer();
}

module.exports = { buildMonthlyIncomeXlsx };
