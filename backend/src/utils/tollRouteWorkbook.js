const { loadSpreadsheetWorkbook } = require('./spreadsheet');

function cellText(value) {
  if (value == null) return '';
  if (typeof value === 'object' && 'result' in value) return cellText(value.result);
  if (typeof value === 'object' && 'text' in value) return cellText(value.text);
  return String(value).replace(/\s+/g, ' ').trim();
}

// Each column is one route: row 1 holds "Loading → Unloading → Filling order", rows below list its toll names.
async function parseTollRouteWorkbook(buffer, format) {
  const workbook = await loadSpreadsheetWorkbook(buffer, format);
  const routes = [];
  workbook.worksheets.forEach((worksheet) => {
    for (let columnNumber = 1; columnNumber <= worksheet.columnCount; columnNumber += 1) {
      const route = cellText(worksheet.getRow(1).getCell(columnNumber).value);
      if (!route) continue;
      const tollNames = [];
      for (let rowNumber = 2; rowNumber <= worksheet.rowCount; rowNumber += 1) {
        const name = cellText(worksheet.getRow(rowNumber).getCell(columnNumber).value);
        if (name) tollNames.push(name);
      }
      routes.push({ route, tollNames });
    }
  });
  return routes;
}

module.exports = { parseTollRouteWorkbook };
