import React from 'react';
import * as XLSX from '@e965/xlsx';
import { formatMonthLabel } from '@kps/shared';

export const ALL_PERIODS = 'all';
export const PERIOD_MONTHS = Array.from({ length: 12 }, (_, index) => String(index + 1).padStart(2, '0'));

// Hidden on screen. Download PDF prints a copy of it inside a separate frame (see printSectionReport).
const REPORT_CSS = `.kps-section-report { display: none; }`;

const PRINT_CSS = `
@page { size: A4; margin: 12mm; }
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
// so label and value blocks do not run together.
function cellText(cell) {
  const clone = cell.cloneNode(true);
  clone.querySelectorAll('.no-print').forEach((node) => node.remove());
  const walker = clone.ownerDocument.createTreeWalker(clone, NodeFilter.SHOW_TEXT);
  let text = '';
  let previous = null;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const piece = node.textContent.replace(/\s+/g, ' ');
    if (!piece.trim()) continue;
    if (previous && (previous.parentNode !== node.parentNode || (/[A-Za-z]$/.test(text) && /^\d/.test(piece)))) text += ' ';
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

// Rows of the report in reading order: title, then each table with its headings and a blank separator row.
export function reportToRows(report) {
  const lines = [];
  const title = report.querySelector('.kps-section-report-title')?.textContent.replace(/\s+/g, ' ').trim();
  if (title) lines.push([title]);
  let shownHeadings = [];
  report.querySelectorAll('table').forEach((table) => {
    const headings = sectionHeadings(table);
    const ownHeading = headingBefore(table);
    if (ownHeading) headings.push(ownHeading);
    // Only write the heading levels that changed since the previous table, so nested groups are not repeated.
    let shared = 0;
    while (shared < headings.length && shared < shownHeadings.length && headings[shared] === shownHeadings[shared]) shared += 1;
    headings.slice(shared).forEach((heading) => lines.push([heading]));
    shownHeadings = headings;
    table.querySelectorAll('tr').forEach((row) => {
      const cells = Array.from(row.querySelectorAll('th, td')).map(cellText);
      if (cells.length) lines.push(cells);
    });
    lines.push([]);
  });
  return lines;
}

// Excel sheet names are limited to 31 characters and cannot contain these characters.
function sheetNameFor(title) {
  return (title.replace(/[\\/?*[\]:]+/g, ' ').replace(/\s+/g, ' ').trim() || 'Report').slice(0, 31);
}

// Saves every table under the given element as one Excel workbook named after the title.
export function downloadElementExcel(element, title) {
  if (!element) return;
  const rows = reportToRows(element).map((row) => row.map(excelCell));
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, sheetNameFor(title));
  const bytes = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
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

export function printSectionReport(reportId, title) {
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
  doc.write(`<!doctype html><html><head><meta charset="utf-8"><style>${PRINT_CSS}</style></head><body>${copy.outerHTML}</body></html>`);
  doc.close();
  doc.title = title;
  frame.contentWindow.focus();
  frame.contentWindow.print();
  setTimeout(() => frame.remove(), 1000);
}
