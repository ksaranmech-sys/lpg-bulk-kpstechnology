import React from 'react';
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
  disabled = false,
  yearOptions,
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
      <button type="button" className="btn" onClick={onDownload} disabled={disabled} style={{ flex: 'none' }}>
        Download PDF
      </button>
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
