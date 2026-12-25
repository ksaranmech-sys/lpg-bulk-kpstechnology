// Server-rendered Monthly Income CSV. Reads the same layout blocks as the PDF, so the two files carry
// the same headings, columns, rows and totals.
const { TOTALS_LABEL_SPAN, buildMonthlyIncomeLayout } = require('./monthlyIncomeLayout');

function escapeCell(value) {
  const text = String(value ?? '');
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function csvLine(cells) {
  return cells.map(escapeCell).join(',');
}

// Builds the CSV text (UTF-8 with BOM so Excel opens it with the right encoding).
function buildMonthlyIncomeCsv(income, customer) {
  const layout = buildMonthlyIncomeLayout(income, customer);
  const width = layout.columns.length;
  const padTo = (cells, size) => [...cells, ...Array(Math.max(0, size - cells.length)).fill('')];
  const lines = [csvLine([layout.title]), csvLine([layout.meta]), ''];

  layout.blocks.forEach((block) => {
    if (block.kind === 'heading') {
      lines.push(csvLine([block.text]), '');
    } else if (block.kind === 'note') {
      lines.push(csvLine([block.text]), '');
    } else if (block.kind === 'table') {
      lines.push(csvLine(layout.columns.map((column) => column.label)));
      block.rows.forEach((row) => lines.push(csvLine(row)));
      lines.push('');
    } else if (block.kind === 'totals') {
      // The label spans the first columns just like the PDF totals row; values line up under their columns.
      const labelCells = padTo([block.label, block.sub], TOTALS_LABEL_SPAN);
      lines.push(csvLine([...labelCells, ...block.values].slice(0, width)));
      lines.push('');
    }
  });

  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

module.exports = { buildMonthlyIncomeCsv };
