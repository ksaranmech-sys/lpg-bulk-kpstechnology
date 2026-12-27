import React from 'react';
import { formatMonthLabel, monthKey } from '@kps/shared';
import { downloadSectionReportExcel, printSectionReport } from './SectionReport';

function formatRs(value) {
  return `Rs ${Math.round(Number(value) || 0).toLocaleString('en-IN')}`;
}

const ALL_MONTHS = 'all';
const ALL_VEHICLES = 'all';

export function vehicleExpensesPeriodLabel(year, month) {
  return month === ALL_MONTHS ? String(year) : formatMonthLabel(`${year}-${month}`);
}

const VEHICLE_EXPENSES_REPORT_ID = 'vehicle-expenses-report';

// Prints a copy of the report in its own frame, so the page layout cannot blank the output.
export function printVehicleExpenses(periodLabel, reportId = VEHICLE_EXPENSES_REPORT_ID, fileName = 'Vehicle-Expenses') {
  printSectionReport(reportId, `${fileName}_${periodLabel.replace(/\s+/g, '-')}`, 'portrait', '.vehicle-expenses-report .num { text-align: right; }');
}

export function downloadVehicleExpensesExcel(periodLabel, reportId = VEHICLE_EXPENSES_REPORT_ID, fileName = 'Vehicle-Expenses') {
  downloadSectionReportExcel(reportId, `${fileName}_${periodLabel}`);
}

// The report is shown on screen and is the source for Download PDF and Excel.
const REPORT_CSS = `
.vehicle-expenses-report-title { display: none; }
.vehicle-expenses-report table { width: 100%; border-collapse: collapse; margin-bottom: 4px; }
.vehicle-expenses-report th, .vehicle-expenses-report td { border: 1px solid #cfd8dc; padding: 6px 8px; text-align: left; }
.vehicle-expenses-report .num { text-align: right; }
/* The on-screen summary shows only the total; the per-vehicle detail stays in the DOM for PDF and Excel. */
@media screen {
  .vehicle-expenses-report .vehicle-expenses-print-vehicle { display: none; }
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
// The Vehicle/Year/Month filters are owned by the parent and set in the Manage header.
export default function VehicleExpensesSection({
  vehicles,
  driverUsers = [],
  expenses,
  loading,
  error,
  vehicleFilter = ALL_VEHICLES,
  year,
  month = ALL_MONTHS,
  hideHeading = false,
  reportId = VEHICLE_EXPENSES_REPORT_ID,
  reportTitle = 'Vehicle Expenses',
}) {
  function driverNameFor(entry) {
    const driverUser = driverUsers.find((user) => String(user.vehicle) === String(entry._id));
    return driverUser?.displayName || driverUser?.name || driverUser?.username || entry.driverName || 'Unassigned';
  }

  const selectedYear = String(year);
  const selectedMonth = month;
  const selectedVehicle = vehicleFilter;
  const periodLabel = vehicleExpensesPeriodLabel(selectedYear, selectedMonth);

  // The report lists every vehicle, or only the one picked in the Vehicle filter.
  const printSections = vehicles
    .filter((entry) => selectedVehicle === ALL_VEHICLES || String(entry._id) === selectedVehicle)
    .map((entry) => ({
      vehicle: entry,
      driverName: driverNameFor(entry),
      summary: summarizeExpenses(expenses, String(entry._id), selectedYear, selectedMonth),
    }));
  const grandTotal = printSections.reduce((sum, section) => sum + section.summary.total, 0);

  return (
    <div className={`${hideHeading ? '' : 'card'} customer-admin-vehicle-expenses`} style={hideHeading ? undefined : { marginTop: 24 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 12 }}>
        <div>
          {!hideHeading && <h3 className="section-title" style={{ margin: '0 0 4px' }}>Vehicle Expenses</h3>}
          <span style={{ fontWeight: 700, fontSize: 16 }}>Total {periodLabel}: {formatRs(grandTotal)}</span>
        </div>
      </div>
      {error && <p className="error-text">{error}</p>}
      {loading ? <p>Loading vehicle expenses...</p> : vehicles.length === 0 ? (
        <p>No vehicles found.</p>
      ) : (
        <div className="vehicle-expenses-report" id={reportId}>
          <style>{REPORT_CSS}</style>
          <h2 className="vehicle-expenses-report-title kps-section-report-title" style={{ margin: '0 0 4px' }}>{reportTitle} - {periodLabel}</h2>
          <p className="vehicle-expenses-report-title" style={{ margin: '0 0 12px', fontWeight: 700, fontSize: 16 }}>Total {periodLabel}: {formatRs(grandTotal)}</p>
          {printSections.map(({ vehicle: entry, driverName, summary }) => (
            <section key={String(entry._id)} className="vehicle-expenses-print-vehicle" style={{ marginBottom: 20 }}>
              {/* The heading sits right before its table so the Excel export labels each table with its vehicle. */}
              <h3 style={{ margin: '0 0 6px' }}>
                {entry.vehicleNumber} <span style={{ fontWeight: 400, color: '#666', fontSize: 13 }}>Driver: {driverName}</span>
              </h3>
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
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
