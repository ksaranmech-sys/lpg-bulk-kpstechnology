import React, { useState } from 'react';
import { formatMonthLabel, monthKey } from '@kps/shared';
import { downloadSectionReportExcel } from './SectionReport';

function formatRs(value) {
  return `Rs ${Math.round(Number(value) || 0).toLocaleString('en-IN')}`;
}

const ALL_MONTHS = 'all';
const ALL_VEHICLES = 'all';
const MONTHS = Array.from({ length: 12 }, (_, index) => String(index + 1).padStart(2, '0'));

// The report is shown on screen and is also the only part printed by Download PDF.
const REPORT_CSS = `
.vehicle-expenses-report-title { display: none; }
.vehicle-expenses-report table { width: 100%; border-collapse: collapse; margin-bottom: 4px; }
.vehicle-expenses-report th, .vehicle-expenses-report td { border: 1px solid #cfd8dc; padding: 6px 8px; text-align: left; }
.vehicle-expenses-report .num { text-align: right; }
.vehicle-expenses-collapsed { display: none; }
.vehicle-expenses-toggle { background: none; border: none; cursor: pointer; padding: 2px 6px; font-size: 14px; color: #183b4b; }
@media print {
  @page { size: A4; margin: 12mm; }
  .vehicle-expenses-collapsed { display: block !important; }
  .vehicle-expenses-toggle { display: none; }
  body.printing-vehicle-expenses * { visibility: hidden; }
  body.printing-vehicle-expenses .vehicle-expenses-report, body.printing-vehicle-expenses .vehicle-expenses-report * { visibility: visible; }
  .vehicle-expenses-report { position: absolute; left: 0; top: 0; width: 100%; color: #000; }
  .vehicle-expenses-report-title { display: block; }
  .vehicle-expenses-print-vehicle { break-inside: avoid; margin-bottom: 16px; }
  .vehicle-expenses-report th, .vehicle-expenses-report td { border-color: #999; padding: 4px 6px; font-size: 12px; }
}`;

// Month rows (newest first) and total for one vehicle in a year, or in one month of that year.
function summarizeExpenses(expenses, vehicleId, year, month) {
  const months = {};
  expenses.forEach((expense) => {
    if (String(expense.vehicle?._id || expense.vehicle || '') !== vehicleId) return;
    const key = monthKey(expense.date);
    if (!key || !key.startsWith(`${year}-`)) return;
    if (month !== ALL_MONTHS && key !== `${year}-${month}`) return;
    const entry = months[key] || (months[key] = { key, total: 0, categories: new Set() });
    entry.total += Number(expense.amount) || 0;
    if (expense.category) entry.categories.add(expense.category);
  });
  const rows = Object.values(months).sort((a, b) => b.key.localeCompare(a.key));
  return { rows, total: rows.reduce((sum, row) => sum + row.total, 0) };
}

// One row per expense month for each vehicle, filterable by year and month.
export default function VehicleExpensesSection({
  vehicles,
  driverUsers = [],
  expenses,
  loading,
  error,
  hideHeading = false,
}) {
  function driverNameFor(entry) {
    const driverUser = driverUsers.find((user) => String(user.vehicle) === String(entry._id));
    return driverUser?.displayName || driverUser?.name || driverUser?.username || entry.driverName || 'Unassigned';
  }

  const currentYear = new Date().getFullYear();
  const [selectedYear, setSelectedYear] = useState(String(currentYear));
  const yearOptions = Array.from({ length: 11 }, (_, index) => String(currentYear - 5 + index));
  const [selectedMonth, setSelectedMonth] = useState(ALL_MONTHS);
  const [selectedVehicle, setSelectedVehicle] = useState(ALL_VEHICLES);
  // Vehicles stay collapsed until the user expands them.
  const [expandedVehicles, setExpandedVehicles] = useState(() => new Set());

  function toggleVehicle(vehicleId) {
    setExpandedVehicles((current) => {
      const next = new Set(current);
      if (next.has(vehicleId)) next.delete(vehicleId);
      else next.add(vehicleId);
      return next;
    });
  }

  const periodLabel = selectedMonth === ALL_MONTHS
    ? selectedYear
    : formatMonthLabel(`${selectedYear}-${selectedMonth}`);
  function printExpenses() {
    const originalTitle = document.title;
    document.title = `Vehicle-Expenses_${periodLabel.replace(/\s+/g, '-')}`;
    // Scopes the print-only hiding to this report; a global rule would blank every other print.
    document.body.classList.add('printing-vehicle-expenses');
    window.addEventListener('afterprint', () => {
      document.title = originalTitle;
      document.body.classList.remove('printing-vehicle-expenses');
    }, { once: true });
    window.print();
  }

  function downloadExpensesExcel() {
    downloadSectionReportExcel('vehicle-expenses-report', `Vehicle-Expenses_${periodLabel}`);
  }

  // The report lists every vehicle, or only the one picked in the Vehicle filter.
  const printSections = vehicles
    .filter((entry) => selectedVehicle === ALL_VEHICLES || String(entry._id) === selectedVehicle)
    .map((entry) => ({
      vehicle: entry,
      driverName: driverNameFor(entry),
      summary: summarizeExpenses(expenses, String(entry._id), selectedYear, selectedMonth),
    }));
  const grandTotal = printSections.reduce((sum, section) => sum + section.summary.total, 0);
  const vehicleLabel = selectedVehicle === ALL_VEHICLES
    ? 'All vehicles'
    : vehicles.find((entry) => String(entry._id) === selectedVehicle)?.vehicleNumber || 'Vehicle';

  return (
    <div className={`${hideHeading ? '' : 'card'} customer-admin-vehicle-expenses`} style={hideHeading ? undefined : { marginTop: 24 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 12 }}>
        <div>
          {!hideHeading && <h3 className="section-title" style={{ margin: '0 0 4px' }}>Vehicle Expenses</h3>}
          <span style={{ fontWeight: 700, fontSize: 16 }}>Total {periodLabel}: {formatRs(grandTotal)}</span>
        </div>
        <form
          onSubmit={(event) => event.preventDefault()}
          className="section-period-form vehicle-expense-period-form"
        >
          <div className="section-period-field section-period-vehicle">
            <label htmlFor="vehicle-expense-vehicle">Vehicle</label>
            <select
              id="vehicle-expense-vehicle"
              value={selectedVehicle}
              onChange={(event) => setSelectedVehicle(event.target.value)}
            >
              <option value={ALL_VEHICLES}>All vehicles</option>
              {vehicles.map((entry) => (
                <option key={String(entry._id)} value={String(entry._id)}>{entry.vehicleNumber}</option>
              ))}
            </select>
          </div>
          <div className="section-period-field section-period-year">
            <label htmlFor="vehicle-expense-year">Year</label>
            <select
              id="vehicle-expense-year"
              value={selectedYear}
              onChange={(event) => setSelectedYear(event.target.value)}
            >
              {yearOptions.map((optionYear) => (
                <option key={optionYear} value={optionYear}>{optionYear}</option>
              ))}
            </select>
          </div>
          <div className="section-period-field section-period-month">
            <label htmlFor="vehicle-expense-month">Month</label>
            <select
              id="vehicle-expense-month"
              value={selectedMonth}
              onChange={(event) => setSelectedMonth(event.target.value)}
            >
              <option value={ALL_MONTHS}>All</option>
              {MONTHS.map((key) => (
                <option key={key} value={key}>
                  {new Date(Number(selectedYear), Number(key) - 1, 1).toLocaleDateString('en-IN', {
                    month: 'long',
                  })}
                </option>
              ))}
            </select>
          </div>
          <button type="button" className="btn" onClick={printExpenses} disabled={loading || vehicles.length === 0}>
            Download PDF
          </button>
          <button type="button" className="btn" onClick={downloadExpensesExcel} disabled={loading || vehicles.length === 0}>
            Download Excel
          </button>
        </form>
      </div>
      {error && <p className="error-text">{error}</p>}
      {loading ? <p>Loading vehicle expenses...</p> : vehicles.length === 0 ? (
        <p>No vehicles found.</p>
      ) : (
        <div className="vehicle-expenses-report" id="vehicle-expenses-report">
          <style>{REPORT_CSS}</style>
          <h2 className="vehicle-expenses-report-title" style={{ margin: '0 0 4px' }}>Vehicle Expenses - {periodLabel}</h2>
          <p className="vehicle-expenses-report-title" style={{ margin: '0 0 12px', fontWeight: 700, fontSize: 16 }}>Total {periodLabel}: {formatRs(grandTotal)}</p>
          {printSections.map(({ vehicle: entry, driverName, summary }) => {
            const vehicleId = String(entry._id);
            const isCollapsed = !expandedVehicles.has(vehicleId);
            return (
              <section key={vehicleId} className="vehicle-expenses-print-vehicle" style={{ marginBottom: 20 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 4, margin: '0 0 4px' }}>
                  <h3 style={{ margin: 0 }}>{entry.vehicleNumber}</h3>
                  <button
                    type="button"
                    className="vehicle-expenses-toggle"
                    aria-expanded={!isCollapsed}
                    aria-label={`${isCollapsed ? 'Expand' : 'Collapse'} ${entry.vehicleNumber}`}
                    onClick={() => toggleVehicle(vehicleId)}
                  >
                    {isCollapsed ? '▸' : '▾'}
                  </button>
                </div>
                <p style={{ margin: '0 0 6px', color: '#666', fontSize: 13 }}>Driver: {driverName}</p>
                <div className={isCollapsed ? 'vehicle-expenses-collapsed' : undefined}>
                  {summary.rows.length === 0 ? <p>No expenses recorded for {periodLabel}.</p> : (
                    <table>
                      <thead>
                        <tr>
                          <th>Expense Month</th>
                          <th>Expense Types</th>
                          <th className="num">Month Total</th>
                        </tr>
                      </thead>
                      <tbody>
                        {summary.rows.map((row) => (
                          <tr key={row.key}>
                            <td style={{ fontWeight: 700 }}>{formatMonthLabel(row.key)}</td>
                            <td style={{ color: '#4b6470' }}>{Array.from(row.categories).join(', ')}</td>
                            <td className="num">{formatRs(row.total)}</td>
                          </tr>
                        ))}
                        <tr>
                          <td colSpan={2} className="num"><strong>Total {periodLabel}</strong></td>
                          <td className="num"><strong>{formatRs(summary.total)}</strong></td>
                        </tr>
                      </tbody>
                    </table>
                  )}
                </div>
              </section>
            );
          })}
          <p style={{ fontWeight: 700 }}>{vehicleLabel} - {periodLabel}: {formatRs(grandTotal)}</p>
        </div>
      )}
    </div>
  );
}
