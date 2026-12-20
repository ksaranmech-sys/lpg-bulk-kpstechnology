import React from 'react';
import { formatMonthLabel } from '@kps/shared';

export const ALL_PERIODS = 'all';
export const PERIOD_MONTHS = Array.from({ length: 12 }, (_, index) => String(index + 1).padStart(2, '0'));

const REPORT_CSS = `
.kps-section-report { display: none; }
.kps-section-report-title { margin: 0 0 12px; }
.kps-section-report table { width: 100%; border-collapse: collapse; margin-bottom: 4px; }
.kps-section-report th, .kps-section-report td { border: 1px solid #cfd8dc; padding: 6px 8px; text-align: left; }
@media print {
  @page { size: A4; margin: 12mm; }
  body * { visibility: hidden; }
  .kps-section-report.kps-section-report-printing,
  .kps-section-report.kps-section-report-printing * { visibility: visible; }
  .kps-section-report.kps-section-report-printing { display: block; position: absolute; left: 0; top: 0; width: 100%; color: #000; }
  .kps-section-report th, .kps-section-report td { border-color: #999; padding: 4px 6px; font-size: 12px; }
  .kps-section-report-vehicle { break-inside: avoid; margin-bottom: 16px; }
}`;

export function periodLabelFor(year, month) {
  return month === ALL_PERIODS ? year : formatMonthLabel(`${year}-${month}`);
}

// Period tabs (All + 12 months) on the left and Download PDF on the right, in one row.
export function SectionPeriodControls({ year, selectedMonth, onMonthChange, onDownload, disabled = false }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
      <div
        role="tablist"
        aria-label={`Period for ${year}`}
        style={{ display: 'grid', gridTemplateColumns: 'repeat(13, minmax(44px, 1fr))', gap: 6, flex: 1, minWidth: 0, overflowX: 'auto' }}
      >
        {[ALL_PERIODS, ...PERIOD_MONTHS].map((key) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={selectedMonth === key}
            className={`btn ${selectedMonth === key ? '' : 'secondary'}`}
            onClick={() => onMonthChange(key)}
            style={{ padding: '6px 4px', fontSize: 13, width: '100%', whiteSpace: 'nowrap' }}
          >
            {key === ALL_PERIODS ? 'All' : new Date(Number(year), Number(key) - 1, 1).toLocaleDateString('en-IN', { month: 'short' })}
          </button>
        ))}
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
  const originalTitle = document.title;
  document.title = title;
  report.classList.add('kps-section-report-printing');
  const restore = () => {
    report.classList.remove('kps-section-report-printing');
    document.title = originalTitle;
    window.removeEventListener('afterprint', restore);
  };
  window.addEventListener('afterprint', restore);
  window.print();
}
