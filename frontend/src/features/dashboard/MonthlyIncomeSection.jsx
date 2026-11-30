import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { currentMonth, previousMonth, formatMonthLabel, formatDateLong } from '@kps/shared';
import * as api from '../../api/api';

const money = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const formatMoney = (value) => (Number.isFinite(value) ? money.format(value) : 'NA');
const moneyNumber = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const formatMoneyNumber = (value) => (Number.isFinite(value) ? moneyNumber.format(value) : 'NA');
const totalNumber = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
const formatTotal = (value) => {
  if (!Number.isFinite(value)) return 'NA';
  return totalNumber.format(value);
};

// "BPC up to the 5th of the next month; others the calendar month"
function cutoffText(cutoffDays) {
  const entries = Object.entries(cutoffDays || {}).filter(([, day]) => day > 0);
  if (!entries.length) return 'all corporations use the calendar month';
  const ordinal = (n) => { const s = ['th', 'st', 'nd', 'rd']; const v = n % 100; return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`; };
  return `${entries.map(([corp, day]) => `${corp} vehicles up to the ${ordinal(day)} of the next month`).join(', ')}; other corporations (IOC, HPC, ...) the calendar month`;
}

// Show the current month from the 11th; before then, keep the latest completed month first.
function recentMonths(today = new Date()) {
  if (today.getDate() >= 11) {
    const last = currentMonth(today);
    const [year, month] = last.split('-').map(Number);
    const previous = previousMonth(new Date(year, month - 1, 1));
    const [previousYear, previousMonthNumber] = previous.split('-').map(Number);
    return [last, previous, previousMonth(new Date(previousYear, previousMonthNumber - 1, 1))];
  }

  const last = previousMonth(today);
  const [year, month] = last.split('-').map(Number);
  const beforeLast = previousMonth(new Date(year, month - 1, 1));
  const [beforeYear, beforeMonth] = beforeLast.split('-').map(Number);
  return [last, beforeLast, previousMonth(new Date(beforeYear, beforeMonth - 1, 1))];
}

const cell = { padding: '8px 10px', border: '1px solid #1f4d2b', verticalAlign: 'top' };
const right = { ...cell, textAlign: 'right' };
const head = { ...cell, textAlign: 'left', fontSize: 12 };
const incomeInputStyle = { width: '100%', minWidth: 62, boxSizing: 'border-box', textAlign: 'right' };

function incomeNumberText(value) {
  return value == null ? '' : String(value);
}

function IncomeTableRow({ row, onSaveRow, saving }) {
  const [loadingWeight, setLoadingWeight] = useState(incomeNumberText(row.loadingWeightTons));
  const [shortage, setShortage] = useState(incomeNumberText(row.shortage));
  const [recoveryExtra, setRecoveryExtra] = useState(incomeNumberText(row.recoveryExtra ?? 0));
  const [rowError, setRowError] = useState('');

  useEffect(() => {
    setLoadingWeight(incomeNumberText(row.loadingWeightTons));
    setShortage(incomeNumberText(row.shortage));
    setRecoveryExtra(incomeNumberText(row.recoveryExtra ?? 0));
  }, [row.loadingWeightTons, row.shortage, row.recoveryExtra]);

  const weightChanged = loadingWeight !== incomeNumberText(row.loadingWeightTons);
  const shortageChanged = shortage !== incomeNumberText(row.shortage);
  const recoveryChanged = recoveryExtra !== incomeNumberText(row.recoveryExtra ?? 0);
  const hasChanges = weightChanged || shortageChanged || recoveryChanged;

  async function save() {
    const changes = { leg: row.leg };
    if (weightChanged) {
      const value = Number(loadingWeight);
      if (!Number.isFinite(value) || value <= 0) {
        setRowError('Load weight must be greater than 0.');
        return;
      }
      changes.loadingWeightTons = value;
    }
    if (shortageChanged) {
      const value = shortage === '' ? null : Number(shortage);
      if (value !== null && (!Number.isFinite(value) || value < 0)) {
        setRowError('Shortage must be non-negative.');
        return;
      }
      changes.shortageOverride = value;
    }
    if (recoveryChanged) {
      const value = recoveryExtra === '' ? 0 : Number(recoveryExtra);
      if (!Number.isFinite(value)) {
        setRowError('Recovery / Extra must be a valid number.');
        return;
      }
      changes.recoveryExtra = value;
    }
    setRowError('');
    try {
      await onSaveRow(row, changes);
    } catch (err) {
      setRowError(err.response?.data?.error || 'Failed to save income changes.');
    }
  }

  return (
    <tr>
      <td className="num" style={right}>{row.sNo}</td>
      <td style={{ ...cell, fontWeight: 600 }}>
        <Link to={`/trips/${row.tripId}`}>{row.vehicleNumber || '-'}</Link>
        {row.status !== 'closed' && (
          <div style={{ fontWeight: 400, fontSize: 11, color: '#4b5f52' }}>
            {row.status === 'open' ? 'Open' : 'Closing'}
          </div>
        )}
      </td>
      <td style={cell}>{row.loadingLocation || '-'}</td>
      <td style={cell}>
        {row.unloadingLocation || '-'}
        {row.leg === 'divert' && <div style={{ fontSize: 11, color: '#4b5f52' }}>Divert (new unloading)</div>}
      </td>
      <td style={cell}>{row.loadingDate ? formatDateLong(row.loadingDate) : '-'}</td>
      <td style={cell}>
        <input
          className="no-print"
          aria-label={`Load weight for ${row.vehicleNumber} ${row.leg}`}
          type="number"
          min="0.01"
          step="0.01"
          value={loadingWeight}
          onChange={(event) => setLoadingWeight(event.target.value)}
          style={incomeInputStyle}
        />
        <span className="print-only">{Number.isFinite(row.loadingWeightTons)
          ? `${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(row.loadingWeightTons)} t`
          : '-'}</span>
      </td>
      <td style={cell}>{row.unloadingDate ? formatDateLong(row.unloadingDate) : '-'}</td>
      <td className="num" style={right}>{Number.isFinite(row.incomeKm) ? formatMoneyNumber(row.incomeKm) : '-'}</td>
      <td className="num" style={right}>
        {row.incomeRateLabel && <div style={{ fontSize: 11 }}>{row.incomeRateLabel}</div>}
        {Number.isFinite(row.incomeRate) ? formatMoneyNumber(row.incomeRate) : '-'}
      </td>
      <td className="num" style={right}>
        {formatMoneyNumber(row.tripIncome)}
        {row.tripIncome == null && row.notes?.length > 0 && (
          <div style={{ fontWeight: 400, fontSize: 11, color: '#8a5a00', textAlign: 'left', whiteSpace: 'normal' }}>{row.notes[0]}</div>
        )}
      </td>
      <td className="num" style={right}>
        <input
          className="no-print"
          aria-label={`Shortage for ${row.vehicleNumber} ${row.leg}`}
          type="number"
          min="0"
          step="0.01"
          value={shortage}
          onChange={(event) => setShortage(event.target.value)}
          style={incomeInputStyle}
        />
        <span className="print-only">{formatMoney(row.shortage)}</span>
      </td>
      <td className="num" style={right}>
        <input
          className="no-print"
          aria-label={`Recovery or Extra for ${row.vehicleNumber} ${row.leg}`}
          type="number"
          step="0.01"
          value={recoveryExtra}
          onChange={(event) => setRecoveryExtra(event.target.value)}
          style={incomeInputStyle}
        />
        <span className="print-only">{formatMoneyNumber(row.recoveryExtra ?? 0)}</span>
      </td>
      <td className="num" style={right}>{formatMoney(row.tds)}</td>
      <td className="num" style={right}>{formatMoney(row.diesel)}</td>
      <td className="num" style={right}>{formatMoney(row.amount)}</td>
      <td style={cell}>
        <button type="button" className="btn secondary no-print" onClick={save} disabled={!hasChanges || saving}>
          {saving ? 'Saving...' : 'Save'}
        </button>
        {rowError && <div className="error-text no-print" role="alert">{rowError}</div>}
      </td>
    </tr>
  );
}

// One route-corporation table inside a vehicle-corporation block (e.g. IOC > IOC-TN routes).
function IncomeTable({ vehicleCorporation, group, onSaveRow, savingRowKey }) {
  const { rows, totals } = group;
  const routeNote = group.corporations?.length ? ` (${group.corporations.join(', ')} routes)` : '';
  const routeCorporation = group.corporation || group.corporations?.[0] || group.state;
  return (
    <div className="income-group" style={{ marginTop: 12 }} data-testid={`income-group-${vehicleCorporation}-${routeCorporation}`}>
      <h6 style={{ margin: '0 0 6px', fontSize: 13 }}>
        {group.state}{routeNote}
        <span style={{ fontWeight: 400, color: '#4b5f52', fontSize: 12 }}> - {totals.trips} unloading{totals.trips === 1 ? '' : 's'}</span>
      </h6>
      <div style={{ overflowX: 'auto' }}>
        <table className="trip-km-table income-trip-table" style={{ width: '100%', minWidth: 1600, borderCollapse: 'collapse', tableLayout: 'fixed' }}>
          <colgroup>
            {[3, 7, 8, 8, 7, 7, 7, 5, 5, 8, 7, 7, 5, 6, 7, 3].map((width, index) => (
              <col key={index} style={{ width: `${width}%` }} />
            ))}
          </colgroup>
          <thead>
            <tr>
              <th style={{ ...head, whiteSpace: 'nowrap' }}>S.No</th>
              <th style={head}>Vehicle Number</th>
              <th style={head}>Loading location</th>
              <th style={head}>Unloading location</th>
              <th style={head}>Loading date</th>
              <th style={head}>Load weight (tons)</th>
              <th style={head}>Unloading date</th>
              <th style={{ ...right, fontSize: 12 }}>KM for income</th>
              <th style={{ ...right, fontSize: 12 }}>Rate used</th>
              <th style={{ ...right, fontSize: 12 }}>Trip Income</th>
              <th style={{ ...right, fontSize: 12 }}>Shortage</th>
              <th style={{ ...right, fontSize: 12 }}>Recovery / Extra</th>
              <th style={{ ...right, fontSize: 12 }}>TDS</th>
              <th style={{ ...right, fontSize: 12 }}>Diesel</th>
              <th style={{ ...right, fontSize: 12 }}>Amount</th>
              <th className="no-print" style={head}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <IncomeTableRow
                key={`${row.tripId}-${row.leg}`}
                row={row}
                onSaveRow={onSaveRow}
                saving={savingRowKey === `${row.tripId}-${row.leg}`}
              />
            ))}
            <tr>
              <td style={{ ...right, fontWeight: 700 }} colSpan={9}>
                ₹Total {routeCorporation}
                {totals.pricedTrips < totals.trips && (
                  <div style={{ fontWeight: 400, fontSize: 11, color: '#4b5f52' }}>{totals.trips - totals.pricedTrips} unloading(s) without income not included</div>
                )}
              </td>
              <td className="num" style={{ ...right, fontWeight: 700 }}>{formatTotal(totals.tripIncome)}</td>
              <td className="num" style={{ ...right, fontWeight: 700 }}>{formatTotal(totals.shortage)}</td>
              <td className="num" style={{ ...right, fontWeight: 700 }}>{formatTotal(totals.recoveryExtra ?? 0)}</td>
              <td className="num" style={{ ...right, fontWeight: 700 }}>{formatTotal(totals.tds)}</td>
              <td className="num" style={{ ...right, fontWeight: 700 }}>{formatTotal(totals.diesel)}</td>
              <td className="num" style={{ ...right, fontWeight: 700 }}>{formatTotal(totals.amount)}</td>
              <td className="no-print" style={cell} />
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}

function TotalsRow({ label, sub, totals, strong = false }) {
  return (
    <tr>
      <td style={{ ...cell, fontWeight: 700 }}>
        {label}
        {sub && <div style={{ fontWeight: 400, fontSize: 11, color: '#4b5f52' }}>{sub}</div>}
      </td>
      <td className="num" style={{ ...right, fontWeight: 700 }}>Trip Income {formatTotal(totals.tripIncome)}</td>
      <td className="num" style={{ ...right, fontWeight: 700 }}>Shortage {formatTotal(totals.shortage)}</td>
      <td className="num" style={{ ...right, fontWeight: 700 }}>Recovery / Extra {formatTotal(totals.recoveryExtra ?? 0)}</td>
      <td className="num" style={{ ...right, fontWeight: 700 }}>TDS {formatTotal(totals.tds)}</td>
      <td className="num" style={{ ...right, fontWeight: 700 }}>Diesel {formatTotal(totals.diesel)}</td>
      <td className="num" style={{ ...right, fontWeight: strong ? 800 : 700 }}>Amount {formatTotal(totals.amount)}</td>
    </tr>
  );
}

function TotalsTable({ label, sub, totals, strong }) {
  return (
    <div style={{ marginTop: 10, overflowX: 'auto' }}>
      <table className="trip-km-table" style={{ width: '100%', minWidth: 720, borderCollapse: 'collapse', tableLayout: 'auto' }}>
        <tbody>
          <TotalsRow label={label} sub={sub} totals={totals} strong={strong} />
        </tbody>
      </table>
    </div>
  );
}

// One billing period of a vehicle corporation: IOC / HPC have "1 - 15" and "16 - 30" blocks,
// everyone else a single block covering the whole (cut-off adjusted) month.
function PeriodBlock({ group, period, monthLabel, onSaveRow, savingRowKey }) {
  const title = `${group.vehicleCorporation} - ${period.label} ${monthLabel}`;
  return (
    <div
      className="income-period"
      style={{ marginTop: 12, padding: '10px 12px', border: '1px solid #c9d8cc', borderRadius: 8, background: '#fbfdfb' }}
      data-testid={`income-period-${group.vehicleCorporation}-${period.key}`}
    >
      <h5 style={{ margin: 0, fontSize: 14 }}>
        {title}
        <span style={{ fontWeight: 400, color: '#4b5f52', fontSize: 12 }}> - {period.totals.trips} unloading{period.totals.trips === 1 ? '' : 's'}</span>
      </h5>
      {period.states.length === 0 && <p style={{ margin: '8px 0 0', fontSize: 13, color: '#4b5f52' }}>No unloadings in this period.</p>}
      {period.states.map((state) => (
        <IncomeTable
          key={state.corporation || state.state}
          vehicleCorporation={`${group.vehicleCorporation}-${period.key}`}
          group={state}
          onSaveRow={onSaveRow}
          savingRowKey={savingRowKey}
        />
      ))}
      {period.states.length > 1 && (
        <TotalsTable label={`Total ${title}`} sub={`${period.totals.pricedTrips} of ${period.totals.trips} unloadings priced`} totals={period.totals} />
      )}
    </div>
  );
}

// Main split: one block per vehicle corporation (IOC, BPC, HPC, ...), then per billing period,
// then a table per KM-table route corporation.
function CorporationBlock({ group, monthLabel, onSaveRow, savingRowKey }) {
  const cutoff = group.cutoffDay > 0 ? `cut-off: up to the ${group.cutoffDay}th of the next month` : 'cut-off: calendar month';
  const billing = group.halfMonth ? 'billed per half month' : 'billed once a month';
  return (
    <div className="income-corporation" style={{ marginTop: 20 }} data-testid={`income-corporation-${group.vehicleCorporation}`}>
      <h4 style={{ margin: '0 0 4px', fontSize: 15, paddingBottom: 4, borderBottom: '2px solid #1f4d2b' }}>
        {group.vehicleCorporation}
        <span style={{ fontWeight: 400, color: '#4b5f52', fontSize: 12 }}> - {group.totals.trips} unloading{group.totals.trips === 1 ? '' : 's'} - {billing} - {cutoff}</span>
      </h4>
      {group.periods.map((period) => (
        <PeriodBlock
          key={period.key}
          group={group}
          period={period}
          monthLabel={monthLabel}
          onSaveRow={onSaveRow}
          savingRowKey={savingRowKey}
        />
      ))}
      {group.periods.length > 1 && (
        <TotalsTable label={`Total ${group.vehicleCorporation} - ${monthLabel}`} sub={`${group.totals.pricedTrips} of ${group.totals.trips} unloadings priced`} totals={group.totals} />
      )}
    </div>
  );
}

// Admin-only: every unloading in a month (a trip's Load leg by its Unloading date, a diverted
// trip's Divert leg by its Divert date) with that leg's Trip Income -> TDS / Diesel / Amount
// split, one table per corporation. Shows last month by default; the month before it is one
// two clicks away and older months are "archived" behind a month picker.
export default function MonthlyIncomeSection({ customerId, className = '' }) {
  const recentMonthKeys = recentMonths();
  const [recentLast] = recentMonthKeys;
  const [month, setMonth] = useState(recentLast);
  const [showArchive, setShowArchive] = useState(false);
  const [income, setIncome] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [savingRowKey, setSavingRowKey] = useState('');

  useEffect(() => {
    if (!customerId || !month) return undefined;
    let cancelled = false;
    setLoading(true);
    setError('');
    api.getCustomerMonthlyIncome(customerId, month)
      .then((res) => { if (!cancelled) setIncome(res.data); })
      .catch((err) => { if (!cancelled) { setIncome(null); setError(err.response?.data?.error || 'Failed to load monthly income'); } })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [customerId, month]);

  async function saveIncomeRow(row, changes) {
    const rowKey = `${row.tripId}-${row.leg}`;
    setSavingRowKey(rowKey);
    setSaveError('');
    try {
      await api.updateCustomerMonthlyIncomeRow(customerId, row.tripId, changes);
      const response = await api.getCustomerMonthlyIncome(customerId, month);
      setIncome(response.data);
    } catch (err) {
      setSaveError(err.response?.data?.error || 'Failed to save monthly income changes');
      throw err;
    } finally {
      setSavingRowKey('');
    }
  }

  const isArchivedMonth = month !== currentMonth() && !recentMonthKeys.includes(month);
  const monthButton = (key) => (
    <button
      key={key}
      type="button"
      className={`btn ${month === key ? '' : 'secondary'}`}
      onClick={() => setMonth(key)}
      style={{ padding: '6px 12px', fontSize: 13 }}
    >
      {formatMonthLabel(key)}
    </button>
  );

  // Browser print dialog, landscape A4, with only this card visible. The document title becomes
  // the default PDF filename when the user picks "Save as PDF".
  function printIncome() {
    const originalTitle = document.title;
    document.title = `Monthly-Income_${formatMonthLabel(month).replace(/\s+/g, '-')}`;
    window.addEventListener('afterprint', () => { document.title = originalTitle; }, { once: true });
    window.print();
  }

  return (
    <div className={`card monthly-income-section monthly-income-print-area ${className}`} style={{ marginTop: 24 }} data-testid="monthly-income">
      <style>{`
        @page { size: A4 landscape; margin: 8mm 9mm; }

        @media print {
          html, body {
            background: #fff !important;
            margin: 0 !important;
            padding: 0 !important;
            color: #000 !important;
            font-family: Arial, 'Segoe UI', sans-serif !important;
          }
          /* Hide everything else outright (not just visibility) so nothing keeps page height
             and the printout never ends with a blank sheet. */
          .topbar,
          .app-shell > *:not(.container),
          .container > *:not(.monthly-income-print-wrapper) {
            display: none !important;
          }
          .app-shell,
          .container,
          .monthly-income-print-wrapper,
          .monthly-income-print-wrapper > [data-dashboard-section="monthly-income"] {
            display: block !important;
            width: 100% !important;
            max-width: none !important;
            margin: 0 !important;
            padding: 0 !important;
            overflow: visible !important;
          }
          .monthly-income-print-area {
            display: block !important;
            width: 100% !important;
            max-width: 100% !important;
            box-sizing: border-box !important;
            margin: 0 !important;
            padding: 0 !important;
            border: 0 !important;
            border-radius: 0 !important;
            box-shadow: none !important;
            background: #fff !important;
            font-size: 8pt !important;
            line-height: 1.25 !important;
          }
          .monthly-income-print-area .no-print { display: none !important; }
          .monthly-income-print-area .print-only { display: block !important; }
          .monthly-income-print-area .monthly-income-header { display: block !important; margin: 0 0 5pt !important; page-break-after: avoid; break-after: avoid; }
          .monthly-income-print-area h3 {
            font-size: 16pt !important;
            margin: 0 !important;
            padding: 7pt 9pt !important;
            background: #e8f1eb !important;
            border: 1px solid #1f4d2b !important;
            border-left-width: 4px !important;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
          .monthly-income-print-area .monthly-income-print-note {
            margin: 0 0 7pt !important;
            padding: 4pt 7pt !important;
            color: #34443a !important;
            border-bottom: 1px solid #c5d0c7;
            font-size: 8pt !important;
          }
          .monthly-income-print-area h4 {
            padding: 4pt 6pt !important;
            border-left: 3px solid #1f4d2b !important;
            background: #edf3ee !important;
            font-size: 10pt !important;
            margin: 7pt 0 3pt !important;
            page-break-after: avoid;
            break-after: avoid;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
          .monthly-income-print-area h5 {
            padding: 3pt 5pt !important;
            background: #f5f7f5 !important;
            font-size: 9pt !important;
            margin: 4pt 0 2pt !important;
            page-break-after: avoid;
            break-after: avoid;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
          .monthly-income-print-area .income-corporation,
          .monthly-income-print-area .income-period,
          .monthly-income-print-area .income-group {
            page-break-inside: auto !important;
            break-inside: auto !important;
          }
          .monthly-income-print-area .income-period { border-color: #b6c7ba !important; background: #fff !important; }
          .monthly-income-print-area h6 {
            font-size: 8pt !important;
            margin: 4pt 0 2pt !important;
            padding: 2pt 4pt !important;
            background: #fafbfa !important;
            page-break-after: avoid;
            break-after: avoid;
          }
          .monthly-income-print-area div { overflow: visible !important; }
          .monthly-income-print-area .income-group { margin-top: 2pt !important; }
          .monthly-income-print-area table {
            min-width: 0 !important;
            width: 100% !important;
            border-collapse: collapse !important;
            table-layout: fixed !important;
            font-size: 7.5pt !important;
          }
          .monthly-income-print-area thead { display: table-header-group; }
          .monthly-income-print-area tr { page-break-inside: avoid; }
          .monthly-income-print-area th,
          .monthly-income-print-area td {
            padding: 3pt 3px !important;
            vertical-align: top !important;
            color: #000 !important;
            border: 0.5pt solid #9aa89e !important;
            overflow-wrap: anywhere;
          }
          .monthly-income-print-area table.trip-km-table thead th {
            background: #e3ebe5 !important;
            font-size: 7pt !important;
            vertical-align: middle !important;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
          .monthly-income-print-area .income-group table tbody tr:nth-child(even) td {
            background: #f7f9f7 !important;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
          .monthly-income-print-area .income-group table tbody tr:last-child td {
            background: #eaf2ec !important;
            font-weight: 700 !important;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
          .monthly-income-print-area th div,
          .monthly-income-print-area td div,
          .monthly-income-print-area h6 span {
            font-size: 7pt !important;
          }
          .monthly-income-print-area table.income-trip-table td.num,
          .monthly-income-print-area table.income-trip-table td:nth-child(2),
          .monthly-income-print-area table.income-trip-table td:nth-child(5),
          .monthly-income-print-area table.income-trip-table td:nth-child(6),
          .monthly-income-print-area table.income-trip-table td:nth-child(7) { white-space: nowrap !important; }
          .monthly-income-print-area a { color: #000 !important; text-decoration: none !important; }
        }
        .monthly-income-print-area .print-only { display: none; }
      `}</style>
      <div className="monthly-income-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <h3 className="section-title" style={{ marginTop: 0 }}>Monthly Income ({formatMonthLabel(month)}){isArchivedMonth ? ' - Archived' : ''}</h3>
        <div className="no-print" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {recentMonthKeys.map(monthButton)}
          <button
            type="button"
            className="btn secondary"
            onClick={printIncome}
            disabled={loading || !income || income.groups.length === 0}
            title="Print / Save as PDF (A4 landscape)"
            style={{ padding: '6px 12px', fontSize: 13, display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            {'\uD83D\uDDA8\uFE0F'} Print / Save PDF
          </button>
        </div>
      </div>
      <p className="print-only monthly-income-print-note" style={{ margin: '0 0 8pt', fontSize: 9, color: '#4b5f52' }}>
        Monthly trip income by vehicle corporation and route. Includes unloadings dated in the selected billing period.
        {' '}
        Printed on {formatDateLong(new Date())}
      </p>
      <p className="no-print" style={{ margin: '0 0 12px', color: '#666', fontSize: 13 }}>
        Income for all vehicles unloaded in {formatMonthLabel(month)}{month === currentMonth() ? ' (live through today; available from the 11th)' : ''}, split by the vehicle&apos;s corporation (IOC, BPC, HPC, ...)
        - IOC and HPC in two periods (1-15 and 16-month end), the rest once - and then by the route&apos;s state from the
        KM table (TN, KA, TS, PY, ...) - a trip counts in the
        month of its Unloading date; a diverted trip&apos;s new unloading counts in the month of its Divert date.
        {' '}Cut-off follows the vehicle&apos;s corporation: {cutoffText(income?.cutoffDays)}.
        {month === currentMonth()
          ? 'The current month and two most recent completed months are available above; older months are under archived income.'
          : 'The three most recent completed months are available above; older months are under archived income.'}
      </p>

      {error && <p className="error-text">{error}</p>}
      {saveError && <p className="error-text" role="alert">{saveError}</p>}
      {loading && <p>Loading monthly income...</p>}
      {!loading && !error && income && income.groups.length === 0 && (
        <p>No unloadings in {formatMonthLabel(month)}.</p>
      )}
      {!loading && !error && income && income.groups.map((group) => (
        <CorporationBlock
          key={group.vehicleCorporation}
          group={group}
          monthLabel={formatMonthLabel(month)}
          onSaveRow={saveIncomeRow}
          savingRowKey={savingRowKey}
        />
      ))}
      {!loading && !error && income && income.groups.length > 1 && (
        <div style={{ marginTop: 20, overflowX: 'auto' }}>
          <table className="trip-km-table" style={{ width: '100%', minWidth: 600, borderCollapse: 'collapse', tableLayout: 'auto' }}>
            <tbody>
              <TotalsRow label="Total - all corporations" sub={`${income.totals.pricedTrips} of ${income.totals.trips} unloadings priced`} totals={income.totals} strong />
            </tbody>
          </table>
        </div>
      )}

      <div className="salary-archive-footer no-print">
        <button
          type="button"
          className="salary-archive-link"
          onClick={() => {
            setShowArchive((current) => !current);
            if (showArchive && isArchivedMonth) setMonth(recentLast);
          }}
        >
          {showArchive ? 'Hide archived income' : 'View archived income'}
        </button>
        {showArchive && (
          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="income-month">Income Month</label>
            <input
              id="income-month"
              type="month"
              value={month}
              max={currentMonth()}
              onChange={(event) => event.target.value && setMonth(event.target.value)}
            />
          </div>
        )}
      </div>
    </div>
  );
}
