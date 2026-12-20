import React, { useMemo, useState } from 'react';
import { formatMonthLabel, monthKey } from '@kps/shared';
import SearchableVehicleSelect from '../../components/SearchableVehicleSelect';

function formatRs(value) {
  return `Rs ${Math.round(Number(value) || 0).toLocaleString('en-IN')}`;
}

const ALL_MONTHS = 'all';
const MONTHS = Array.from({ length: 12 }, (_, index) => String(index + 1).padStart(2, '0'));

// The report is shown on screen and is also the only part printed by Download PDF.
const REPORT_CSS = `
.vehicle-expenses-report-title { display: none; }
.vehicle-expenses-report table { width: 100%; border-collapse: collapse; margin-bottom: 4px; }
.vehicle-expenses-report th, .vehicle-expenses-report td { border: 1px solid #cfd8dc; padding: 6px 8px; text-align: left; }
.vehicle-expenses-report .num { text-align: right; }
@media print {
  @page { size: A4; margin: 12mm; }
  body * { visibility: hidden; }
  .vehicle-expenses-report, .vehicle-expenses-report * { visibility: visible; }
  .vehicle-expenses-report { position: absolute; left: 0; top: 0; width: 100%; color: #000; }
  .vehicle-expenses-report-title { display: block; }
  .vehicle-expenses-print-vehicle { break-inside: avoid; margin-bottom: 16px; }
  .vehicle-expenses-report th, .vehicle-expenses-report td { border-color: #999; padding: 4px 6px; font-size: 12px; }
}`;

function shortMonthLabel(year, month) {
  return new Date(Number(year), Number(month) - 1, 1).toLocaleDateString('en-IN', { month: 'short' });
}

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

// One row per expense month for the selected vehicle, filterable by year and month.
export default function VehicleExpensesSection({
  vehicles,
  driverUsers = [],
  expenses,
  loading,
  error,
  selectedVehicleId: controlledVehicleId,
  onSelectedVehicleId,
  hideHeading = false,
}) {
  const [internalVehicleId, setInternalVehicleId] = useState('');
  const selectedVehicleId = controlledVehicleId ?? internalVehicleId;
  const vehicleId = selectedVehicleId && vehicles.some((vehicle) => String(vehicle._id) === selectedVehicleId)
    ? selectedVehicleId
    : String(vehicles[0]?._id || '');
  function driverNameFor(entry) {
    const driverUser = driverUsers.find((user) => String(user.vehicle) === String(entry._id));
    return driverUser?.displayName || driverUser?.name || driverUser?.username || entry.driverName || 'Unassigned';
  }

  const currentYear = new Date().getFullYear();
  const [selectedYear, setSelectedYear] = useState(String(currentYear));
  const [selectedMonth, setSelectedMonth] = useState(ALL_MONTHS);

  // Every year from the current year back to the earliest expense, so no year is skipped.
  const yearOptions = useMemo(() => {
    let earliest = currentYear;
    expenses.forEach((expense) => {
      const key = monthKey(expense.date);
      if (key) earliest = Math.min(earliest, Number(key.slice(0, 4)));
    });
    const list = [];
    for (let year = currentYear; year >= earliest; year -= 1) list.push(String(year));
    return list;
  }, [expenses, currentYear]);

  const periodLabel = selectedMonth === ALL_MONTHS
    ? selectedYear
    : formatMonthLabel(`${selectedYear}-${selectedMonth}`);
  function printExpenses() {
    const originalTitle = document.title;
    document.title = `Vehicle-Expenses_${periodLabel.replace(/\s+/g, '-')}`;
    window.addEventListener('afterprint', () => { document.title = originalTitle; }, { once: true });
    window.print();
  }

  // The report lists every vehicle, not only the selected one.
  const printSections = vehicles.map((entry) => ({
    vehicle: entry,
    driverName: driverNameFor(entry),
    summary: summarizeExpenses(expenses, String(entry._id), selectedYear, selectedMonth),
  }));
  const grandTotal = printSections.reduce((sum, section) => sum + section.summary.total, 0);

  return (
    <div className={`${hideHeading ? '' : 'card'} customer-admin-vehicle-expenses`} style={hideHeading ? undefined : { marginTop: 24 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        {!hideHeading && <h3 className="section-title" style={{ marginTop: 0 }}>Vehicle Expenses</h3>}
        <span style={{ fontWeight: 700, fontSize: 16 }}>Total {periodLabel}: {formatRs(grandTotal)}</span>
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'end', gap: 12, flexWrap: 'wrap', marginBottom: 12 }}>
        <div style={{ display: 'flex', alignItems: 'end', gap: 12, flexWrap: 'wrap' }}>
          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="vehicle-expense-year">Year</label>
            <select
              id="vehicle-expense-year"
              value={selectedYear}
              onChange={(event) => setSelectedYear(event.target.value)}
              style={{ minWidth: 110 }}
            >
              {yearOptions.map((year) => <option key={year} value={year}>{year}</option>)}
            </select>
          </div>
          <div role="tablist" aria-label="Expense month" style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {[ALL_MONTHS, ...MONTHS].map((key) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={selectedMonth === key}
                className={`btn ${selectedMonth === key ? '' : 'secondary'}`}
                onClick={() => setSelectedMonth(key)}
                style={{ padding: '6px 12px', fontSize: 13 }}
              >
                {key === ALL_MONTHS ? 'All months' : shortMonthLabel(selectedYear, key)}
              </button>
            ))}
          </div>
        </div>
        <button type="button" className="btn" onClick={printExpenses} disabled={loading || vehicles.length === 0}>
          Download PDF
        </button>
      </div>
      <div className="field" style={{ maxWidth: 420, marginBottom: 12 }}>
        {vehicles.length > 0 && (
          <>
            <label htmlFor="vehicle-expense-vehicle">Vehicle Number</label>
            <SearchableVehicleSelect
              id="vehicle-expense-vehicle"
              vehicles={vehicles}
              value={vehicleId}
              onChange={(id) => (onSelectedVehicleId ? onSelectedVehicleId(id) : setInternalVehicleId(id))}
            />
          </>
        )}
      </div>
      {error && <p className="error-text">{error}</p>}
      {loading ? <p>Loading vehicle expenses...</p> : vehicles.length === 0 ? (
        <p>No vehicles found.</p>
      ) : (
        <div className="vehicle-expenses-report">
          <style>{REPORT_CSS}</style>
          <h2 className="vehicle-expenses-report-title" style={{ margin: '0 0 12px' }}>Vehicle Expenses - {periodLabel}</h2>
          {printSections.map(({ vehicle: entry, driverName, summary }) => (
            <section key={String(entry._id)} className="vehicle-expenses-print-vehicle" style={{ marginBottom: 20 }}>
              <h3 style={{ margin: '0 0 4px' }}>{entry.vehicleNumber}</h3>
              <p style={{ margin: '0 0 6px', color: '#666', fontSize: 13 }}>Driver: {driverName}</p>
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
          <p style={{ fontWeight: 700 }}>All vehicles - {periodLabel}: {formatRs(grandTotal)}</p>
        </div>
      )}
    </div>
  );
}
