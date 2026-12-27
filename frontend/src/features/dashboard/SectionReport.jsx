import React from 'react';
import * as XLSX from 'xlsx-js-style';
import { formatMonthLabel } from '@kps/shared';

export const ALL_PERIODS = 'all';
export const PERIOD_MONTHS = Array.from({ length: 12 }, (_, index) => String(index + 1).padStart(2, '0'));

// Hidden on screen. Download PDF prints a copy of it inside a separate frame (see printSectionReport).
const REPORT_CSS = `.kps-section-report { display: none; }`;

const printCss = (orientation) => `
@page { size: A4 ${orientation}; margin: 12mm; }
 * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { font-family: Arial, Helvetica, sans-serif; color: #000; margin: 0; }
h2 { margin: 0 0 12px; font-size: 18px; }
h3 { margin: 0 0 4px; font-size: 15px; }
p { margin: 0 0 12px; font-size: 13px; }
table { width: 100%; border-collapse: collapse; margin-bottom: 4px; }
th, td { border: 1px solid #999; padding: 4px 6px; font-size: 12px; text-align: left; }
.kps-section-report-vehicle { break-inside: avoid; margin-bottom: 16px; }`;

export function periodLabelFor(year, month) {
  return month === ALL_PERIODS ? year : formatMonthLabel(`${year}-${month}`);
}

// Year and month selectors stay in one compact row beside Download PDF.
export function SectionPeriodControls({
  year,
  selectedMonth,
  onMonthChange,
  onYearChange,
  onDownload,
  onDownloadExcel,
  disabled = false,
  yearOptions,
  showMonth = true,
}) {
  const currentYear = new Date().getFullYear();
  const years = yearOptions || Array.from({ length: 11 }, (_, index) => String(currentYear - 5 + index));
  const yearSelectId = React.useId();
  const monthSelectId = React.useId();

  return (
    <div className="section-period-form">
      <div className="section-period-field section-period-year">
        <label htmlFor={yearSelectId}>Year</label>
        <select
          id={yearSelectId}
          value={year}
          onChange={(event) => onYearChange?.(event.target.value)}
          disabled={!onYearChange}
        >
          {years.map((optionYear) => (
            <option key={optionYear} value={optionYear}>{optionYear}</option>
          ))}
        </select>
      </div>
      {showMonth && (
        <div className="section-period-field section-period-month">
          <label htmlFor={monthSelectId}>Month</label>
          <select
            id={monthSelectId}
            value={selectedMonth}
            onChange={(event) => onMonthChange(event.target.value)}
          >
            <option value={ALL_PERIODS}>All</option>
            {PERIOD_MONTHS.map((key) => (
              <option key={key} value={key}>
                {new Date(Number(year), Number(key) - 1, 1).toLocaleDateString('en-IN', {
                  month: 'long',
                })}
              </option>
            ))}
          </select>
        </div>
      )}
      <button type="button" className="btn" onClick={onDownload} disabled={disabled} style={{ flex: 'none' }}>
        Download PDF
      </button>
      {onDownloadExcel && (
        <button type="button" className="btn" onClick={onDownloadExcel} disabled={disabled} style={{ flex: 'none' }}>
          Download Excel
        </button>
      )}
    </div>
  );
}

// Hidden on screen; only the report with the printing class is shown by Download PDF.
export function SectionReport({ id, title, children }) {
  return (
    <div id={id} className="kps-section-report">
      <style>{REPORT_CSS}</style>
      <h2 className="kps-section-report-title">{title}</h2>
      {children}
    </div>
  );
}

// Amounts are written as numbers so Excel can sum them; Indian grouping ("1,17,285.38") is accepted.
// Leading zeros (vehicle or document codes such as "007") stay text.
const NUMBER_TEXT = /^-?(0|[1-9]\d{0,2}(,\d{2,3})*|[1-9]\d*)(\.\d+)?$/;
function excelCell(text) {
  if (NUMBER_TEXT.test(text)) return Number(text.replace(/,/g, ''));
  return text;
}

// The nearest heading before a table names it in the sheet, matching the printed PDF layout.
function headingBefore(table) {
  let element = table.previousElementSibling;
  while (element) {
    if (/^H[1-6]$/.test(element.tagName)) return element.textContent.replace(/\s+/g, ' ').trim();
    element = element.previousElementSibling;
  }
  return '';
}

// Editable inputs and other on-screen-only nodes (class "no-print") are not part of the printed table.
// Text from sibling text nodes stays joined ("unloading" + "s"); text from different elements gets a space
// so label and value blocks do not run together. Blocks marked data-excel-line are separated by a line break,
// so a list such as toll names reads as one item per line.
function cellText(cell) {
  const clone = cell.cloneNode(true);
  clone.querySelectorAll('.no-print').forEach((node) => node.remove());
  const walker = clone.ownerDocument.createTreeWalker(clone, NodeFilter.SHOW_TEXT);
  let text = '';
  let previous = null;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const piece = node.textContent.replace(/\s+/g, ' ');
    if (!piece.trim()) continue;
    if (previous && previous.parentNode !== node.parentNode) {
      const sameLine = previous.parentElement?.closest('[data-excel-line]') === node.parentElement?.closest('[data-excel-line]');
      text += sameLine ? ' ' : '\n';
    } else if (previous && /[A-Za-z]$/.test(text) && /^\d/.test(piece)) {
      text += ' ';
    }
    text += piece;
    previous = node;
  }
  return text.trim();
}

// Collapsible Monthly Income groups (corporation > period > state) carry their names in their summaries;
// the outermost one comes first so the CSV reads top-down like the printed page.
const HEADING_DETAILS = 'details.income-corporation, details.income-period, details.income-group';
function sectionHeadings(table) {
  const headings = [];
  for (let element = table.parentElement; element; element = element.parentElement) {
    if (!element.matches(HEADING_DETAILS)) continue;
    const summary = element.querySelector(':scope > summary');
    if (summary) headings.unshift(cellText(summary).replace(/[▼▲]/g, '').replace(/\s+/g, ' ').trim());
  }
  return headings;
}

// Rows of the report in reading order, each tagged with its role (title, heading, header, body, blank)
// so the Excel export can style them like the printed page.
function reportEntries(report) {
  const entries = [];
  const title = report.querySelector('.kps-section-report-title')?.textContent.replace(/\s+/g, ' ').trim();
  if (title) entries.push({ kind: 'title', cells: [title] });
  let shownHeadings = [];
  report.querySelectorAll('table').forEach((table) => {
    const headings = sectionHeadings(table);
    const ownHeading = headingBefore(table);
    if (ownHeading) headings.push(ownHeading);
    // Only write the heading levels that changed since the previous table, so nested groups are not repeated.
    let shared = 0;
    while (shared < headings.length && shared < shownHeadings.length && headings[shared] === shownHeadings[shared]) shared += 1;
    headings.slice(shared).forEach((heading) => entries.push({ kind: 'heading', cells: [heading] }));
    shownHeadings = headings;
    table.querySelectorAll('tr').forEach((row) => {
      const cells = Array.from(row.querySelectorAll('th, td')).map(cellText);
      if (cells.length) entries.push({ kind: row.querySelector('th') ? 'header' : 'body', cells });
    });
    entries.push({ kind: 'blank', cells: [] });
  });
  return entries;
}

// Rows of the report in reading order: title, then each table with its headings and a blank separator row.
export function reportToRows(report) {
  return reportEntries(report).map((entry) => entry.cells);
}

// Excel sheet names are limited to 31 characters and cannot contain these characters.
function sheetNameFor(title) {
  return (title.replace(/[\\/?*[\]:]+/g, ' ').replace(/\s+/g, ' ').trim() || 'Report').slice(0, 31);
}

const THIN_BORDER = {
  top: { style: 'thin', color: { rgb: '999999' } },
  bottom: { style: 'thin', color: { rgb: '999999' } },
  left: { style: 'thin', color: { rgb: '999999' } },
  right: { style: 'thin', color: { rgb: '999999' } },
};
const CELL_STYLES = {
  title: { font: { bold: true, sz: 14 } },
  heading: { font: { bold: true, sz: 12 } },
  header: {
    font: { bold: true },
    fill: { patternType: 'solid', fgColor: { rgb: 'E8EEF0' } },
    border: THIN_BORDER,
    alignment: { wrapText: true, vertical: 'top' },
  },
  body: {
    border: THIN_BORDER,
    alignment: { wrapText: true, vertical: 'top' },
  },
};

// Sets column widths from the longest text in each column, and applies the table styling used by the PDF.
function styledSheet(entries, rows) {
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  const widths = [];
  entries.forEach((entry, rowIndex) => {
    entry.cells.forEach((text, columnIndex) => {
      const style = CELL_STYLES[entry.kind];
      const cell = sheet[XLSX.utils.encode_cell({ r: rowIndex, c: columnIndex })];
      if (cell && style) cell.s = style;
      const longest = String(text).split('\n').reduce((max, line) => Math.max(max, line.length), 0);
      widths[columnIndex] = Math.max(widths[columnIndex] || 8, Math.min(longest + 2, 60));
    });
  });
  sheet['!cols'] = widths.map((wch) => ({ wch }));
  return sheet;
}

// Saves every table under the given element as one Excel workbook named after the title.
export function downloadElementExcel(element, title) {
  if (!element) return;
  const entries = reportEntries(element);
  const sheet = styledSheet(entries, entries.map((entry) => entry.cells.map(excelCell)));
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, sheetNameFor(title));
  const bytes = XLSX.write(workbook, { bookType: 'xlsx', type: 'array', cellStyles: true });

  const blob = new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${title.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim() || 'report'}.xlsx`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadSectionReportExcel(reportId, title) {
  downloadElementExcel(document.getElementById(reportId), title);
}

export function printSectionReport(reportId, title, orientation = 'portrait', extraCss = '') {
  const report = document.getElementById(reportId);
  if (!report) return;
  const copy = report.cloneNode(true);
  copy.querySelectorAll('style').forEach((style) => style.remove());
  copy.classList.remove('kps-section-report');

  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
  document.body.appendChild(frame);
  const doc = frame.contentDocument;
  doc.open();
  doc.write(`<!doctype html><html><head><meta charset="utf-8"><style>${printCss(orientation)}${extraCss}</style></head><body>${copy.outerHTML}</body></html>`);
  doc.close();
  doc.title = title;
  frame.contentWindow.focus();
  frame.contentWindow.print();
  setTimeout(() => frame.remove(), 1000);
}
