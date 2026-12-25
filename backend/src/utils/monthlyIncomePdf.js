// Server-rendered Monthly Income PDF. Always A4 landscape, so the saved file does not depend on the
// browser print dialog's orientation. Draws the shared layout from monthlyIncomeLayout.js.
const PDFDocument = require('pdfkit');
const { TOTALS_LABEL_SPAN, buildMonthlyIncomeLayout } = require('./monthlyIncomeLayout');

const PAGE_MARGIN = 28;
const CONTENT_WIDTH = 842 - PAGE_MARGIN * 2;
const CELL_PADDING = 3;
const BODY_SIZE = 7;
const INK = '#102f52';
const GRID = '#1f4d2b';
const MUTED = '#4b5f52';
const TOTAL_FILL = '#e8f0ea';

const HEADING_STYLES = {
  corporation: { size: 11, color: INK, gapBefore: 12 },
  period: { size: 9.5, color: INK, gapBefore: 6 },
  state: { size: 8.5, color: MUTED, gapBefore: 6 },
};

// Column widths are weights; they are scaled to the printable width below.
function columnWidths(columns) {
  const total = columns.reduce((sum, column) => sum + column.weight, 0);
  return columns.map((column) => (column.weight / total) * CONTENT_WIDTH);
}

function setFont(doc, bold, size) {
  doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(size);
}

// Lays one row out as cells with x positions. A totals row passes `span` on its label cell.
function layoutCells(cells, widths) {
  let x = PAGE_MARGIN;
  let index = 0;
  return cells.map((cell) => {
    const span = cell.span || 1;
    const width = widths.slice(index, index + span).reduce((sum, w) => sum + w, 0);
    const placed = { ...cell, x, width };
    x += width;
    index += span;
    return placed;
  });
}

function rowHeight(doc, cells, bold, size) {
  setFont(doc, bold, size);
  const lines = cells.map((cell) => doc.heightOfString(String(cell.text ?? ''), { width: cell.width - CELL_PADDING * 2 }));
  return Math.max(size + 1, ...lines) + CELL_PADDING * 2;
}

function drawRow(doc, placed, { bold = false, size = BODY_SIZE, fill = null, color = '#000' } = {}) {
  const height = rowHeight(doc, placed, bold, size);
  const top = doc.y;
  if (fill) {
    doc.save().rect(PAGE_MARGIN, top, CONTENT_WIDTH, height).fill(fill).restore();
  }
  placed.forEach((cell) => {
    doc.save().rect(cell.x, top, cell.width, height).lineWidth(0.5).strokeColor(GRID).stroke().restore();
    setFont(doc, bold, size);
    doc.fillColor(color).text(String(cell.text ?? ''), cell.x + CELL_PADDING, top + CELL_PADDING, {
      width: cell.width - CELL_PADDING * 2,
      align: cell.align || 'left',
      lineBreak: true,
    });
  });
  doc.y = top + height;
}

// Starts a new page when `needed` points do not fit.
function ensureSpace(doc, needed, onNewPage = null) {
  const bottom = doc.page.height - PAGE_MARGIN - 14;
  if (doc.y + needed <= bottom) return;
  doc.addPage();
  doc.y = PAGE_MARGIN;
  if (onNewPage) onNewPage();
}

function drawHeading(doc, text, { size, color, gapBefore }) {
  ensureSpace(doc, size + 30);
  doc.y += gapBefore;
  setFont(doc, true, size);
  doc.fillColor(color).text(text, PAGE_MARGIN, doc.y, { width: CONTENT_WIDTH, lineBreak: true });
  doc.y += 3;
}

function drawNote(doc, text, size) {
  ensureSpace(doc, size + 10);
  setFont(doc, false, size);
  doc.fillColor(MUTED).text(text, PAGE_MARGIN, doc.y, { width: CONTENT_WIDTH });
  doc.moveDown(0.3);
}

function drawTable(doc, columns, widths, rows) {
  const drawHeader = () => drawRow(doc, layoutCells(columns.map((column) => ({ text: column.label, align: column.align || 'left' })), widths), { bold: true, fill: TOTAL_FILL, color: INK });
  ensureSpace(doc, 40);
  drawHeader();
  rows.forEach((values) => {
    const cells = layoutCells(columns.map((column, index) => ({ text: values[index], align: column.align || 'left' })), widths);
    ensureSpace(doc, rowHeight(doc, cells, false, BODY_SIZE), drawHeader);
    drawRow(doc, cells);
  });
}

function drawTotals(doc, block, widths) {
  ensureSpace(doc, 30);
  const cells = layoutCells([
    { text: block.label, span: TOTALS_LABEL_SPAN, align: 'right' },
    ...block.values.map((text) => ({ text, align: 'right' })),
  ], widths);
  drawRow(doc, cells, { bold: true, fill: TOTAL_FILL, color: INK });
}

function drawLayout(doc, layout) {
  const widths = columnWidths(layout.columns);
  doc.font('Helvetica-Bold').fontSize(14).fillColor(INK).text(layout.title, PAGE_MARGIN, PAGE_MARGIN, { width: CONTENT_WIDTH, lineBreak: false });
  setFont(doc, false, 8);
  doc.fillColor(MUTED).text(layout.meta, PAGE_MARGIN, doc.y + 2, { width: CONTENT_WIDTH, lineBreak: false });
  doc.moveDown(0.6);

  layout.blocks.forEach((block) => {
    if (block.kind === 'heading') {
      drawHeading(doc, block.text, HEADING_STYLES[block.level]);
    } else if (block.kind === 'note') {
      drawNote(doc, block.text, block.size || 8);
    } else if (block.kind === 'table') {
      drawTable(doc, layout.columns, widths, block.rows);
    } else if (block.kind === 'totals') {
      drawTotals(doc, block, widths);
    }
  });
}

// Resolves with the PDF bytes. Page numbers are added once all pages exist.
function buildMonthlyIncomePdf(income, customer) {
  return new Promise((resolve, reject) => {
    const layout = buildMonthlyIncomeLayout(income, customer);
    const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: PAGE_MARGIN, bufferPages: true, info: { Title: layout.title } });
    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    try {
      drawLayout(doc, layout);
      const range = doc.bufferedPageRange();
      for (let i = range.start; i < range.start + range.count; i += 1) {
        doc.switchToPage(i);
        // The footer sits inside the bottom margin; without this, pdfkit starts a blank page for it.
        doc.page.margins.bottom = 0;
        setFont(doc, false, 7);
        doc.fillColor(MUTED).text(`Page ${i + 1} of ${range.count}`, PAGE_MARGIN, doc.page.height - 18, { width: CONTENT_WIDTH, align: 'right', lineBreak: false });
      }
      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}

module.exports = { buildMonthlyIncomePdf };
