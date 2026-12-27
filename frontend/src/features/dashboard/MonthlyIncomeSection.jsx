import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { currentMonth, previousMonth, formatMonthLabel, formatDateLong } from '@kps/shared';
import * as api from '../../api/api';
import DashboardDisclosure from './DashboardDisclosure';
import { downloadElementExcel } from './SectionReport';

const money = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const formatMoney = (value) => (Number.isFinite(value) ? money.format(value) : 'NA');
const moneyNumber = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const formatMoneyNumber = (value) => (Number.isFinite(value) ? moneyNumber.format(value) : 'NA');
const totalNumber = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
const formatTotal = (value) => {
  if (!Number.isFinite(value)) return 'NA';
  return totalNumber.format(value);
};

const round2 = (value) => Math.round((value + Number.EPSILON) * 100) / 100;
// Same rules as sumRows in backend/src/utils/monthlyIncome.js, for a plant-filtered set of rows.
function sumIncomeRows(rows) {
  const priced = rows.filter((row) => Number.isFinite(row.tripIncome));
  const total = (key) => round2(priced.reduce((sum, row) => sum + row[key], 0));
  const shortageRows = rows.filter((row) => Number.isFinite(row.shortage));
  const tollRows = rows.filter((row) => Number.isFinite(row.tollFromDocument));
  const totals = {
    trips: rows.length,
    pricedTrips: priced.length,
    tripIncome: total('tripIncome'),
    shortage: shortageRows.length ? round2(shortageRows.reduce((sum, row) => sum + row.shortage, 0)) : null,
    recoveryExtra: round2(rows.reduce((sum, row) => sum + (Number.isFinite(row.recoveryExtra) ? row.recoveryExtra : 0), 0)),
    tds: total('tds'),
    diesel: total('diesel'),
    amount: total('amount'),
  };
  if (tollRows.length) totals.tollFromDocument = round2(tollRows.reduce((sum, row) => sum + row.tollFromDocument, 0));
  return totals;
}

function sumIncomeKm(rows) {
  const kmRows = rows.filter((row) => Number.isFinite(row.incomeKm));
  return kmRows.length ? round2(kmRows.reduce((sum, row) => sum + row.incomeKm, 0)) : null;
}

// Plant (unloading location) names are compared ignoring case and surrounding spaces.
const plantKey = (value) => String(value || '').trim().toUpperCase();
// Vehicle numbers are matched ignoring spaces and case, so "tn 88" finds "TN88L9439".
const vehicleKey = (value) => String(value || '').replace(/\s+/g, '').toUpperCase();

// Distinct unloading plants in a set of rows, as [key, label] pairs sorted by label.
function plantOptionsFor(rows) {
  const options = new Map();
  rows.forEach((row) => {
    const key = plantKey(row.unloadingLocation);
    if (key && !options.has(key)) options.set(key, row.unloadingLocation.trim());
  });
  return [...options.entries()].sort((a, b) => a[1].localeCompare(b[1]));
}

// "BPC up to the 5th of the next month; others the calendar month"
function cutoffText(cutoffDays) {
  const entries = Object.entries(cutoffDays || {}).filter(([, day]) => day > 0);
  if (!entries.length) return 'all corporations use the calendar month';
  const ordinal = (n) => { const s = ['th', 'st', 'nd', 'rd']; const v = n % 100; return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`; };
  return `${entries.map(([corp, day]) => `${corp} vehicles up to the ${ordinal(day)} of the next month`).join(', ')}; other corporations (IOC, HPC, ...) the calendar month`;
}

// Current month first, then the two previous months.
function recentMonths(today = new Date()) {
  const current = currentMonth(today);
  const [year, month] = current.split('-').map(Number);
  const previous = previousMonth(new Date(year, month - 1, 1));
  const [previousYear, previousMonthNumber] = previous.split('-').map(Number);
  return [current, previous, previousMonth(new Date(previousYear, previousMonthNumber - 1, 1))];
}

const cell = { padding: '8px 10px', border: '1px solid #1f4d2b', verticalAlign: 'top' };
const right = { ...cell, textAlign: 'right' };
const head = { ...cell, textAlign: 'left', fontSize: 12 };

function incomeNumberText(value) {
  return value == null ? '' : String(value);
}

function IncomeTableRow({ row, draft, editing, saving, onDraftChange, taxLabel = 'TDS' }) {
  const loadingWeight = draft?.loadingWeightTons ?? incomeNumberText(row.loadingWeightTons);
  const incomeKm = draft?.incomeKm ?? incomeNumberText(row.incomeKm);
  const incomeRate = draft?.incomeRate ?? incomeNumberText(row.incomeRate);
  const shortage = draft?.shortage ?? incomeNumberText(row.shortage);
  const recoveryExtra = draft?.recoveryExtra ?? incomeNumberText(row.recoveryExtra ?? 0);
  const tds = draft?.tds ?? incomeNumberText(row.tds);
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
        {editing ? (
          <input
            className="no-print income-edit-input"
            aria-label={`Load weight for ${row.vehicleNumber} ${row.leg}`}
            type="number"
            min="0.01"
            step="0.01"
            value={loadingWeight}
            disabled={saving}
            onChange={(event) => onDraftChange(row, 'loadingWeightTons', event.target.value)}
          />
        ) : (
          <span className="no-print">{Number.isFinite(row.loadingWeightTons)
            ? `${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(row.loadingWeightTons)} t`
            : '-'}</span>
        )}
        <span className="print-only">{Number.isFinite(row.loadingWeightTons)
          ? `${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(row.loadingWeightTons)} t`
          : '-'}</span>
      </td>
      <td style={cell}>{row.unloadingDate ? formatDateLong(row.unloadingDate) : '-'}</td>
      <td className="num" style={right}>
        {editing ? (
          <input
            className="no-print income-edit-input"
            aria-label={`KM for income for ${row.vehicleNumber} ${row.leg}`}
            type="number"
            min="0.01"
            max="1000000"
            step="0.01"
            value={incomeKm}
            disabled={saving}
            onChange={(event) => onDraftChange(row, 'incomeKm', event.target.value)}
          />
        ) : <span className="no-print">{Number.isFinite(row.incomeKm) ? formatMoneyNumber(row.incomeKm) : '-'}</span>}
        <span className="print-only">{Number.isFinite(row.incomeKm) ? formatMoneyNumber(row.incomeKm) : '-'}</span>
      </td>
      <td className="num" style={right}>
        {editing ? (
          <input
            className="no-print income-edit-input"
            aria-label={`Rate used for ${row.vehicleNumber} ${row.leg}`}
            type="number"
            min="0"
            max="1000000000"
            step="0.0001"
            value={incomeRate}
            disabled={saving}
            onChange={(event) => onDraftChange(row, 'incomeRate', event.target.value)}
          />
        ) : <span className="no-print">{Number.isFinite(row.incomeRate) ? formatMoneyNumber(row.incomeRate) : '-'}</span>}
        <span className="print-only">{Number.isFinite(row.incomeRate) ? formatMoneyNumber(row.incomeRate) : '-'}</span>
      </td>
      <td className="num" style={right}>
        {formatMoneyNumber(row.tripIncome)}
        {row.tripIncome == null && row.notes?.length > 0 && (
          <div style={{ fontWeight: 400, fontSize: 11, color: '#8a5a00', textAlign: 'left', whiteSpace: 'normal' }}>{row.notes[0]}</div>
        )}
      </td>
      <td className="num" style={right}>
        {editing ? (
          <input
            className="no-print income-edit-input"
            aria-label={`Shortage for ${row.vehicleNumber} ${row.leg}`}
            type="number"
            min="0"
            step="0.01"
            value={shortage}
            disabled={saving}
            onChange={(event) => onDraftChange(row, 'shortage', event.target.value)}
          />
        ) : <span className="no-print">{formatMoney(row.shortage)}</span>}
        <span className="print-only">{formatMoney(row.shortage)}</span>
      </td>
      <td className="num" style={right}>
        {editing ? (
          <input
            className="no-print income-edit-input"
            aria-label={`Recovery for ${row.vehicleNumber} ${row.leg}`}
            type="number"
            step="0.01"
            value={recoveryExtra}
            disabled={saving}
            onChange={(event) => onDraftChange(row, 'recoveryExtra', event.target.value)}
          />
        ) : <span className="no-print">{formatMoneyNumber(row.recoveryExtra ?? 0)}</span>}
        <span className="print-only">{formatMoneyNumber(row.recoveryExtra ?? 0)}</span>
      </td>
      <td className="num" style={right}>
        {editing ? (
          <input
            className="no-print income-edit-input"
            aria-label={`${taxLabel} for ${row.vehicleNumber} ${row.leg}`}
            type="number"
            min="0"
            max="1000000000"
            step="0.01"
            value={tds}
            disabled={saving || !Number.isFinite(row.tripIncome)}
            onChange={(event) => onDraftChange(row, 'tds', event.target.value)}
          />
        ) : <span className="no-print">{formatMoney(row.tds)}</span>}
        <span className="print-only">{formatMoney(row.tds)}</span>
      </td>
      <td className="num" style={right}>{formatMoney(row.diesel)}</td>
      <td className="num" style={right}>{formatMoney(row.amount)}</td>
      <td className="num" style={right}>
        {row.tollFromDocument == null ? '-' : formatMoney(row.tollFromDocument)}
      </td>
    </tr>
  );
}

// One route-corporation table inside a vehicle-corporation block (e.g. IOC > IOC-TN routes).
function IncomeTable({ vehicleCorporation, group, drafts, editing, saving, onDraftChange, taxLabel, blockEdit }) {
  const [plant, setPlant] = useState('');
  const plantList = plantOptionsFor(group.rows);
  const rows = plant ? group.rows.filter((row) => plantKey(row.unloadingLocation) === plant) : group.rows;
  const totals = plant ? sumIncomeRows(rows) : group.totals;
  const incomeKmTotal = sumIncomeKm(rows);
  // The dropdown sits inside <summary>; stopping the click keeps it from opening or closing the state block.
  const keepOpen = (event) => {
    event.preventDefault();
    event.stopPropagation();
  };
  const routeCorporation = group.corporation || group.corporations?.[0] || group.state;
  const blockKey = `${vehicleCorporation}-${routeCorporation}`;
  const blockEditing = blockEdit.editingBlock === blockKey;
  const rowEditing = editing || blockEditing;
  const otherEditing = editing || (blockEdit.editingBlock !== null && !blockEditing);
  const buttonStyle = { padding: '4px 10px', fontSize: 12 };
  return (
    <details className="income-group" style={{ marginTop: 12 }} data-testid={`income-group-${vehicleCorporation}-${routeCorporation}`}>
      <summary>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <h6 style={{ margin: 0, fontSize: 13 }}>
            {group.state}
            <span style={{ fontWeight: 400, color: '#4b5f52', fontSize: 12 }}> - {totals.trips} unloading{totals.trips === 1 ? '' : 's'}</span>
          </h6>
          {plantList.length > 0 && (
            <span className="no-print" onClick={keepOpen} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#4b5f52' }}>
              Plant
              <select
                aria-label={`Plant for ${group.state}`}
                value={plant}
                onChange={(event) => setPlant(event.target.value)}
                style={{ padding: '3px 6px', fontSize: 12, minWidth: 160 }}
              >
                <option value="">All Plants</option>
                {plantList.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>
            </span>
          )}
        </div>
      </summary>
      <div className="no-print income-block-actions" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '8px 0' }}>
        {blockEditing ? (
          <>
            <button type="button" className="btn secondary" onClick={blockEdit.onCancel} disabled={blockEdit.saving} data-testid={`income-cancel-${blockKey}`} style={buttonStyle}>
              Cancel
            </button>
            <button type="button" className="btn" onClick={blockEdit.onSave} disabled={!blockEdit.hasDraftChanges || blockEdit.saving} data-testid={`income-save-${blockKey}`} style={buttonStyle}>
              {blockEdit.saving ? 'Saving...' : 'Save changes'}
            </button>
          </>
        ) : (
          <button
            type="button"
            className="btn secondary"
            onClick={() => blockEdit.onStart(blockKey)}
            disabled={otherEditing || blockEdit.saving}
            data-testid={`income-edit-${blockKey}`}
            style={buttonStyle}
          >
            Edit
          </button>
        )}
        <button
          type="button"
          className="btn secondary"
          onClick={(event) => blockEdit.onPrint(blockKey, event)}
          disabled={otherEditing || blockEdit.saving || rows.length === 0}
          title="Print / Save as PDF (this table only)"
          style={{ ...buttonStyle, display: 'inline-flex', alignItems: 'center', gap: 6 }}
        >
          {'\uD83D\uDDA8\uFE0F'} Print / Save PDF
        </button>
        <button
          type="button"
          className="btn secondary"
          onClick={(event) => blockEdit.onExcel(blockKey, event)}
          disabled={otherEditing || blockEdit.saving || rows.length === 0}
          title="Download as Excel (this table only)"
          style={buttonStyle}
        >
          Download Excel
        </button>
      </div>
      <div className="income-table-scroll">
        <table className="trip-km-table income-trip-table">
          <colgroup>
            {[3, 8, 7, 8, 6, 6, 6, 6, 6, 8, 6, 7, 5, 6, 6, 6].map((width, index) => (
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
              <th style={{ ...right, fontSize: 12 }}>Recovery</th>
              <th style={{ ...right, fontSize: 12 }}>{taxLabel}</th>
              <th style={{ ...right, fontSize: 12 }}>Diesel</th>
              <th style={{ ...right, fontSize: 12 }}>Amount</th>
              <th style={{ ...right, fontSize: 12 }}>Toll Calculation (Document)</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <IncomeTableRow
                key={`${row.tripId}-${row.leg}`}
                row={row}
                draft={drafts[`${row.tripId}-${row.leg}`]}
                editing={rowEditing}
                saving={saving}
                onDraftChange={onDraftChange}
                taxLabel={taxLabel}
              />
            ))}
            <tr>
              <td style={{ ...right, fontWeight: 700 }} colSpan={7}>
                ₹Total {routeCorporation}
                {totals.pricedTrips < totals.trips && (
                  <div style={{ fontWeight: 400, fontSize: 11, color: '#4b5f52' }}>{totals.trips - totals.pricedTrips} unloading(s) without income not included</div>
                )}
              </td>
              <td className="num" style={{ ...right, fontWeight: 700 }}>
                {incomeKmTotal == null ? '-' : formatMoneyNumber(incomeKmTotal)}
              </td>
              <td className="num" style={{ ...right, fontWeight: 700 }} />

              <td className="num" style={{ ...right, fontWeight: 700 }}>{formatTotal(totals.tripIncome)}</td>
              <td className="num" style={{ ...right, fontWeight: 700 }}>{formatTotal(totals.shortage)}</td>
              <td className="num" style={{ ...right, fontWeight: 700 }}>{formatTotal(totals.recoveryExtra ?? 0)}</td>
              <td className="num" style={{ ...right, fontWeight: 700 }}>{formatTotal(totals.tds)}</td>
              <td className="num" style={{ ...right, fontWeight: 700 }}>{formatTotal(totals.diesel)}</td>
              <td className="num" style={{ ...right, fontWeight: 700 }}>{formatTotal(totals.amount)}</td>
              <td className="num" style={{ ...right, fontWeight: 700 }}>
                {Number.isFinite(totals.tollFromDocument) ? formatMoneyNumber(totals.tollFromDocument) : '-'}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </details>
  );
}

function TotalsRow({ label, sub, totals, incomeKm, strong = false, taxLabel = 'TDS' }) {
  return (
    <tr>
      <td style={{ ...cell, fontWeight: 700 }}>
        {label}
        {sub && <div style={{ fontWeight: 400, fontSize: 11, color: '#4b5f52' }}>{sub}</div>}
      </td>
      <td className="num" style={{ ...right, fontWeight: 700 }}>KM {incomeKm == null ? '-' : formatMoneyNumber(incomeKm)}</td>
      <td className="num" style={{ ...right, fontWeight: 700 }}>Trip Income {formatTotal(totals.tripIncome)}</td>
      <td className="num" style={{ ...right, fontWeight: 700 }}>Shortage {formatTotal(totals.shortage)}</td>
      <td className="num" style={{ ...right, fontWeight: 700 }}>Recovery {formatTotal(totals.recoveryExtra ?? 0)}</td>
      <td className="num" style={{ ...right, fontWeight: 700 }}>{taxLabel} {formatTotal(totals.tds)}</td>
      <td className="num" style={{ ...right, fontWeight: 700 }}>Diesel {formatTotal(totals.diesel)}</td>
      <td className="num" style={{ ...right, fontWeight: strong ? 800 : 700 }}>Amount {formatTotal(totals.amount)}</td>
      <td className="num" style={{ ...right, fontWeight: strong ? 800 : 700 }}>
        Toll {Number.isFinite(totals.tollFromDocument) ? formatMoneyNumber(totals.tollFromDocument) : '-'}
      </td>
    </tr>
  );
}

function TotalsTable({ label, sub, totals, incomeKm, strong, taxLabel }) {
  return (
    <div style={{ marginTop: 10, overflowX: 'auto' }}>
      <table className="trip-km-table income-totals-table">
        <tbody>
          <TotalsRow label={label} sub={sub} totals={totals} incomeKm={incomeKm} strong={strong} taxLabel={taxLabel} />
        </tbody>
      </table>
    </div>
  );
}

// One billing period of a vehicle corporation: IOC / HPC have "1 - 15" and "16 - 30" blocks,
// everyone else a single block covering the whole (cut-off adjusted) month.
function PeriodBlock({ group, period, monthLabel, drafts, editing, saving, onDraftChange, taxLabel, blockEdit }) {
  const [vehicle, setVehicle] = useState('');
  const title = `${group.vehicleCorporation} - ${period.label} ${monthLabel}`;

  // Vehicles that unloaded in this period, labelled with their state, one entry per vehicle number.
  const vehicleOptions = new Map();
  period.states.forEach((state) => state.rows.forEach((row) => {
    const key = vehicleKey(row.vehicleNumber);
    if (key && !vehicleOptions.has(key)) vehicleOptions.set(key, { label: row.vehicleNumber.trim(), state: state.state });
  }));
  const vehicleList = [...vehicleOptions.entries()].sort((a, b) => a[1].label.localeCompare(b[1].label));

  const states = vehicle
    ? period.states
      .map((state) => ({ ...state, rows: state.rows.filter((row) => vehicleKey(row.vehicleNumber) === vehicle) }))
      .filter((state) => state.rows.length > 0)
      .map((state) => ({ ...state, totals: sumIncomeRows(state.rows) }))
    : period.states;
  const periodTotals = vehicle ? sumIncomeRows(states.flatMap((state) => state.rows)) : period.totals;
  const periodIncomeKm = sumIncomeKm(states.flatMap((state) => state.rows));

  // The dropdown sits inside <summary>; stopping the click keeps it from opening or closing the period.
  const keepOpen = (event) => {
    event.preventDefault();
    event.stopPropagation();
  };

  return (
    <details
      className="income-period"
      data-testid={`income-period-${group.vehicleCorporation}-${period.key}`}
      data-print-empty={period.states.length === 0 ? 'true' : undefined}
    >
      <summary>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <h5 style={{ margin: 0, fontSize: 14 }}>
            {title}
            <span style={{ fontWeight: 400, color: '#4b5f52', fontSize: 12 }}> - {periodTotals.trips} unloading{periodTotals.trips === 1 ? '' : 's'}</span>
          </h5>
          {vehicleList.length > 0 && (
            <span className="no-print" onClick={keepOpen} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#4b5f52' }}>
              Vehicle
              <select
                aria-label={`Vehicle for ${title}`}
                value={vehicle}
                onChange={(event) => setVehicle(event.target.value)}
                style={{ padding: '3px 6px', fontSize: 12, minWidth: 180 }}
              >
                <option value="">All Vehicles</option>
                {vehicleList.map(([key, option]) => <option key={key} value={key}>{`${option.label} (${option.state})`}</option>)}
              </select>
            </span>
          )}
        </div>
      </summary>
      {states.length === 0 && <p style={{ margin: '8px 0 0', fontSize: 13, color: '#4b5f52' }}>No unloadings in this period.</p>}
      {states.map((state) => (
        <IncomeTable
          key={state.corporation || state.state}
          vehicleCorporation={`${group.vehicleCorporation}-${period.key}`}
          group={state}
          drafts={drafts}
          editing={editing}
          saving={saving}
          onDraftChange={onDraftChange}
          taxLabel={taxLabel}
          blockEdit={blockEdit}
        />
      ))}
      {states.length > 1 && (
        <TotalsTable label={`Total ${title}`} sub={`${periodTotals.pricedTrips} of ${periodTotals.trips} unloadings priced`} totals={periodTotals} incomeKm={periodIncomeKm} taxLabel={taxLabel} />
      )}
    </details>
  );
}

// Main split: one block per vehicle corporation (IOC, BPC, HPC, ...), then per billing period,
// then a table per KM-table route corporation.
function CorporationBlock({ group, monthLabel, drafts, editing, saving, onDraftChange, taxLabel, blockEdit }) {
  const cutoff = group.cutoffDay > 0 ? `cut-off: up to the ${group.cutoffDay}th of the next month` : 'cut-off: calendar month';
  const billing = group.halfMonth ? 'billed per half month' : 'billed once a month';
  return (
    <details className="income-corporation" style={{ marginTop: 20 }} data-testid={`income-corporation-${group.vehicleCorporation}`} data-print-empty={group.totals.trips === 0 ? 'true' : undefined}>
      <summary>
        <h4 style={{ margin: 0, fontSize: 15, paddingBottom: 4, borderBottom: '2px solid #1f4d2b' }}>
          {group.vehicleCorporation}
          <span style={{ fontWeight: 400, color: '#4b5f52', fontSize: 12 }}> - {group.totals.trips} unloading{group.totals.trips === 1 ? '' : 's'} - {billing} - {cutoff}</span>
        </h4>
      </summary>
      {group.periods.map((period) => (
        <PeriodBlock
          key={period.key}
          group={group}
          period={period}
          monthLabel={monthLabel}
          drafts={drafts}
          editing={editing}
          saving={saving}
          onDraftChange={onDraftChange}
          taxLabel={taxLabel}
          blockEdit={blockEdit}
        />
      ))}
      {group.periods.length > 1 && (
        <TotalsTable label={`Total ${group.vehicleCorporation} - ${monthLabel}`} sub={`${group.totals.pricedTrips} of ${group.totals.trips} unloadings priced`} totals={group.totals} incomeKm={sumIncomeKm(group.periods.flatMap((period) => period.states.flatMap((state) => state.rows)))} taxLabel={taxLabel} />
      )}
    </details>
  );
}

// Admin-only: every unloading in a month (a trip's Load leg by its Unloading date, a diverted
// trip's Divert leg by its Divert date) with that leg's Trip Income -> TDS or IGST / Diesel / Amount
// split, one table per corporation. Shows the current month by default; the two months before it are one
// click away and older months are "archived" behind a month picker.
export default function MonthlyIncomeSection({ customerId, className = '' }) {
  const recentMonthKeys = recentMonths();
  const [currentMonthKey] = recentMonthKeys;
  const [month, setMonth] = useState(currentMonthKey);
  const [showArchive, setShowArchive] = useState(false);
  const [income, setIncome] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [pdfBusy, setPdfBusy] = useState(false);
  const [csvBusy, setCsvBusy] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [editing, setEditing] = useState(false);
  const [editingBlock, setEditingBlock] = useState(null);
  const [saving, setSaving] = useState(false);
  const [drafts, setDrafts] = useState({});

  useEffect(() => {
    if (!customerId || !month) return undefined;
    setEditing(false);
    setEditingBlock(null);
    setDrafts({});
    setSaveError('');
    let cancelled = false;
    setLoading(true);
    setError('');
    api.getCustomerMonthlyIncome(customerId, month)
      .then((res) => { if (!cancelled) setIncome(res.data); })
      .catch((err) => { if (!cancelled) { setIncome(null); setError(err.response?.data?.error || 'Failed to load monthly income'); } })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [customerId, month]);

  const incomeRows = income
    ? income.groups.flatMap((group) => group.periods.flatMap((period) => period.states.flatMap((state) => state.rows)))
    : [];
  const hasDraftChanges = incomeRows.some((row) => {
    const draft = drafts[`${row.tripId}-${row.leg}`];
    return draft && (
      draft.loadingWeightTons !== incomeNumberText(row.loadingWeightTons)
      || draft.incomeKm !== incomeNumberText(row.incomeKm)
      || draft.incomeRate !== incomeNumberText(row.incomeRate)
      || draft.shortage !== incomeNumberText(row.shortage)
      || draft.recoveryExtra !== incomeNumberText(row.recoveryExtra ?? 0)
      || draft.tds !== incomeNumberText(row.tds)
    );
  });

  function updateIncomeDraft(row, field, value) {
    const affectedRows = field === 'loadingWeightTons'
      ? incomeRows.filter((item) => item.tripId === row.tripId)
      : [row];
    setDrafts((current) => {
      const next = { ...current };
      affectedRows.forEach((item) => {
        const key = `${item.tripId}-${item.leg}`;
        const draft = next[key] || {
          loadingWeightTons: incomeNumberText(item.loadingWeightTons),
          incomeKm: incomeNumberText(item.incomeKm),
          incomeRate: incomeNumberText(item.incomeRate),
          shortage: incomeNumberText(item.shortage),
          recoveryExtra: incomeNumberText(item.recoveryExtra ?? 0),
          tds: incomeNumberText(item.tds),
        };
        next[key] = { ...draft, [field]: value };
      });
      return next;
    });
    setSaveError('');
  }

  async function saveMonthlyIncome() {
    const updates = [];
    for (const row of incomeRows) {
      const draft = drafts[`${row.tripId}-${row.leg}`];
      if (!draft) continue;
      const changes = { leg: row.leg };
      if (draft.loadingWeightTons !== incomeNumberText(row.loadingWeightTons)) {
        const value = Number(draft.loadingWeightTons);
        if (!Number.isFinite(value) || value <= 0) {
          setSaveError(`Load weight for ${row.vehicleNumber} must be greater than 0.`);
          return;
        }
        changes.loadingWeightTons = value;
      }
      if (draft.incomeKm !== incomeNumberText(row.incomeKm)) {
        const value = draft.incomeKm === '' ? null : Number(draft.incomeKm);
        if (value !== null && (!Number.isFinite(value) || value <= 0)) {
          setSaveError(`KM for income for ${row.vehicleNumber} must be greater than 0.`);
          return;
        }
        changes.incomeKmOverride = value;
      }
      if (draft.incomeRate !== incomeNumberText(row.incomeRate)) {
        const value = draft.incomeRate === '' ? null : Number(draft.incomeRate);
        if (value !== null && (!Number.isFinite(value) || value < 0)) {
          setSaveError(`Rate used for ${row.vehicleNumber} must be non-negative.`);
          return;
        }
        changes.incomeRateOverride = value;
      }
      if (draft.shortage !== incomeNumberText(row.shortage)) {
        const value = draft.shortage === '' ? null : Number(draft.shortage);
        if (value !== null && (!Number.isFinite(value) || value < 0)) {
          setSaveError(`Shortage for ${row.vehicleNumber} must be non-negative.`);
          return;
        }
        changes.shortageOverride = value;
      }
      if (draft.recoveryExtra !== incomeNumberText(row.recoveryExtra ?? 0)) {
        const value = draft.recoveryExtra === '' ? 0 : Number(draft.recoveryExtra);
        if (!Number.isFinite(value)) {
          setSaveError(`Recovery for ${row.vehicleNumber} must be a valid number.`);
          return;
        }
        changes.recoveryExtra = value;
      }
      if (draft.tds !== incomeNumberText(row.tds)) {
        const value = draft.tds === '' ? null : Number(draft.tds);
        if (value !== null && (!Number.isFinite(value) || value < 0)) {
          setSaveError(`${taxLabel} for ${row.vehicleNumber} must be non-negative.`);
          return;
        }
        changes.tdsOverride = value;
      }
      if (Object.keys(changes).length > 1) updates.push({ row, changes });
    }

    if (!updates.length) {
      setEditing(false);
      setEditingBlock(null);
      setDrafts({});
      return;
    }

    setSaving(true);
    setSaveError('');
    try {
      for (const { row, changes } of updates) {
        await api.updateCustomerMonthlyIncomeRow(customerId, row.tripId, changes);
      }
      const response = await api.getCustomerMonthlyIncome(customerId, month);
      setIncome(response.data);
      setEditing(false);
      setEditingBlock(null);
      setDrafts({});
    } catch (err) {
      setSaveError(err.response?.data?.error || 'Failed to save monthly income changes');
    } finally {
      setSaving(false);
    }
  }

  function cancelEditing() {
    setEditing(false);
    setEditingBlock(null);
    setDrafts({});
    setSaveError('');
  }

  function startBlockEditing(blockKey) {
    setSaveError('');
    setEditingBlock(blockKey);
  }

  // Prints only one state table with its period heading: the print CSS hides everything else while
  // data-printing-block is set. The table, its period and its corporation carry data-print-active.
  function printBlock(blockKey, event) {
    const area = event.currentTarget.closest('.monthly-income-print-area');
    const table = event.currentTarget.closest('.income-group');
    const activeNodes = [table, table.closest('.income-period'), table.closest('.income-corporation')].filter(Boolean);
    const originalTitle = document.title;
    activeNodes.forEach((node) => node.setAttribute('data-print-active', 'true'));
    area.setAttribute('data-printing-block', 'true');
    document.title = `Monthly-Income_${formatMonthLabel(month).replace(/\s+/g, '-')}_${blockKey}`;
    // Appended to the end of <body>: other dashboard sections render portrait @page rules inside <body>,
    // and the last @page rule in document order wins, so a <head> style would be overridden.
    const landscapeStyle = document.createElement('style');
    landscapeStyle.setAttribute('data-landscape-print', 'true');
    landscapeStyle.textContent = '@page { size: A4 landscape; margin: 8mm 9mm; }';
    document.body.appendChild(landscapeStyle);
    window.addEventListener('afterprint', () => {
      document.title = originalTitle;
      activeNodes.forEach((node) => node.removeAttribute('data-print-active'));
      area.removeAttribute('data-printing-block');
      landscapeStyle.remove();
    }, { once: true });
    window.print();
  }

  function excelBlock(blockKey, event) {
    const table = event.currentTarget.closest('.income-group');
    downloadElementExcel(table, `Monthly-Income_${formatMonthLabel(month).replace(/\s+/g, '-')}_${blockKey}`);
  }

  const blockEdit = {
    editingBlock,
    saving,
    hasDraftChanges,
    onStart: startBlockEditing,
    onCancel: cancelEditing,
    onSave: saveMonthlyIncome,
    onPrint: printBlock,
    onExcel: excelBlock,
  };

  const isArchivedMonth = month !== currentMonth() && !recentMonthKeys.includes(month);
  const taxLabel = income?.taxLabel || 'TDS';
  const monthButton = (key) => (
    <button
      key={key}
      type="button"
      className={`btn ${month === key ? '' : 'secondary'}`}
      onClick={() => setMonth(key)}
      disabled={editing || saving || editingBlock !== null}
      style={{ padding: '6px 12px', fontSize: 13 }}
    >
      {formatMonthLabel(key)}
    </button>
  );

  // Saves a blob response from the server as a file download.
  function saveDownload(response, type, filename) {
    const url = URL.createObjectURL(new Blob([response.data], { type }));
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  // Server-generated A4 landscape PDF of the whole month. The browser print dialog is not used, so the
  // orientation is the same whatever the user's print settings are.
  async function downloadIncomePdf() {
    setPdfBusy(true);
    setError('');
    try {
      const response = await api.downloadCustomerMonthlyIncomePdf(customerId, month);
      saveDownload(response, 'application/pdf', `Monthly-Income_${formatMonthLabel(month).replace(/\s+/g, '-')}.pdf`);
    } catch (err) {
      setError(err?.response?.data?.error || 'Could not create the PDF. Please try again.');
    } finally {
      setPdfBusy(false);
    }
  }

  // Server-generated Excel workbook with the same rows as the PDF, one row per unloading.
  async function downloadIncomeExcel() {
    setCsvBusy(true);
    setError('');
    try {
      const response = await api.downloadCustomerMonthlyIncomeXlsx(customerId, month);
      saveDownload(
        response,
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        `Monthly-Income_${formatMonthLabel(month).replace(/\s+/g, '-')}.xlsx`,
      );
    } catch (err) {
      setError(err?.response?.data?.error || 'Could not create the Excel file. Please try again.');
    } finally {
      setCsvBusy(false);
    }
  }

  return (
    <DashboardDisclosure
      title={`Monthly Income (${formatMonthLabel(month)}) - Corporation cutoff date IOC, HPC-Month end & BPC-5th${isArchivedMonth ? ' - Archived' : ''}`}
      className={`card monthly-income-section monthly-income-print-area ${className}`}
      iconSrc="/dashboard-icons/trip_income.png"
      style={{ marginTop: 24 }}
      dashboardSection="monthly-income"
      testId="monthly-income"
    >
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
          .container > *:not(.monthly-income-print-wrapper):not(:has(.monthly-income-print-wrapper)) {
            display: none !important;
          }
          /* Customer-admin tabs: print only the Monthly Income panel, whichever tab is selected */
          .customer-admin-tabs {
            display: block !important;
          }
          .customer-admin-tab-list,
          .customer-admin-tab-panel:not(:has(> .monthly-income-print-wrapper)) {
            display: none !important;
          }
          .customer-admin-tab-panel:has(> .monthly-income-print-wrapper) {
            display: block !important;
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
          .monthly-income-print-area:not([open]) > :not(summary),
          .monthly-income-print-area details:not([open]) > :not(summary) { display: block !important; }
          .monthly-income-print-area details > summary { list-style: none !important; }
          .monthly-income-print-area details > summary::after { display: none !important; content: none !important; }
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
          /* Screen CSS sets a 1240px min-width and 12.5px cell font; override both so the
             landscape page fits every column. */
          .monthly-income-print-area table.income-trip-table,
          .monthly-income-print-area table.income-totals-table {
            min-width: 0 !important;
            width: 100% !important;
            table-layout: fixed !important;
          }
          .monthly-income-print-area table.income-trip-table th,
          .monthly-income-print-area table.income-trip-table td,
          .monthly-income-print-area table.income-totals-table td {
            font-size: 7.5pt !important;
            padding: 2.5pt 3px !important;
            line-height: 1.25 !important;
          }
          .monthly-income-print-area table.income-totals-table td:first-child {
            width: 22% !important;
          }
          .monthly-income-print-area table.income-totals-table td {
            white-space: normal !important;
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
          /* Single-table print (per-table Print / Save PDF): keep only that table with its period heading. */
          .monthly-income-print-area[data-printing-block] .income-group:not([data-print-active]),
          .monthly-income-print-area[data-printing-block] .income-period:not([data-print-active]),
          .monthly-income-print-area[data-printing-block] .income-corporation:not([data-print-active]),
          .monthly-income-print-area[data-printing-block] .income-totals-table,
          .monthly-income-print-area[data-printing-block] .monthly-income-header,
          .monthly-income-print-area[data-printing-block] .monthly-income-print-note { display: none !important; }
          .monthly-income-print-area[data-printing-block] .income-corporation > summary { display: none !important; }
          .monthly-income-print-area [data-print-empty] { display: none !important; }
        }
        .monthly-income-print-area .print-only { display: none; }
      `}</style>
      <div className="monthly-income-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <div className="no-print" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {recentMonthKeys.map(monthButton)}
          {incomeRows.length > 0 && (editing ? (
            <>
              <button
                type="button"
                className="btn secondary"
                onClick={cancelEditing}
                disabled={saving}
                data-testid="income-cancel-edit"
                style={{ padding: '6px 12px', fontSize: 13 }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn"
                onClick={saveMonthlyIncome}
                disabled={!hasDraftChanges || saving}
                data-testid="income-save-month"
                style={{ padding: '6px 12px', fontSize: 13 }}
              >
                {saving ? 'Saving...' : 'Save changes'}
              </button>
            </>
          ) : (
            <button
              type="button"
              className="btn secondary"
              onClick={() => setEditing(true)}
              disabled={loading || editingBlock !== null}
              data-testid="income-edit-month"
              style={{ padding: '6px 12px', fontSize: 13 }}
            >
              Edit
            </button>
          ))}
          <button
            type="button"
            className="btn secondary"
            onClick={downloadIncomePdf}
            disabled={loading || pdfBusy || editing || editingBlock !== null || !income || income.groups.length === 0}
            title="Download PDF (A4 landscape)"
            style={{ padding: '6px 12px', fontSize: 13, display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            {'\uD83D\uDDA8\uFE0F'} {pdfBusy ? 'Preparing PDF…' : 'Download PDF'}
          </button>
          <button
            type="button"
            className="btn secondary"
            onClick={downloadIncomeExcel}
            disabled={loading || csvBusy || editing || editingBlock !== null || !income || income.groups.length === 0}
            title="Download as Excel (.xlsx)"
            style={{ padding: '6px 12px', fontSize: 13 }}
          >
            {csvBusy ? 'Preparing Excel…' : 'Download Excel'}
          </button>
        </div>
      </div>
      <p className="print-only monthly-income-print-note" style={{ margin: '0 0 8pt', fontSize: 9, color: '#4b5f52' }}>
        Monthly trip income by vehicle corporation and route. Includes unloadings dated in the selected billing period.
        {' '}
        Printed on {formatDateLong(new Date())}
      </p>
      <p className="no-print" style={{ margin: '0 0 12px', color: '#666', fontSize: 13 }}>
        Income for all vehicles unloaded in {formatMonthLabel(month)}{month === currentMonth() ? ' (live through today)' : ''}, split by the vehicle&apos;s corporation (IOC, BPC, HPC, ...)
        - IOC and HPC in two periods (1-15 and 16-month end), the rest once - and then by the route&apos;s state from the
        KM table (TN, KA) - a trip counts in the
        month of its Unloading date; a diverted trip&apos;s new unloading counts in the month of its Divert date.
        {' '}Cut-off follows the vehicle&apos;s corporation: {cutoffText(income?.cutoffDays)}.
        {' '}The current month and the two most recent completed months are available above; older months are under archived income.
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
          drafts={drafts}
          editing={editing}
          saving={saving}
          onDraftChange={updateIncomeDraft}
          taxLabel={taxLabel}
          blockEdit={blockEdit}
        />
      ))}
      {!loading && !error && income && income.groups.length > 1 && (
        <div style={{ marginTop: 20, overflowX: 'auto' }}>
          <table className="trip-km-table income-totals-table" style={{ width: '100%', minWidth: 600, borderCollapse: 'collapse', tableLayout: 'auto' }}>
            <tbody>
              <TotalsRow label="Total - all corporations" sub={`${income.totals.pricedTrips} of ${income.totals.trips} unloadings priced`} totals={income.totals} incomeKm={sumIncomeKm(income.groups.flatMap((group) => group.periods.flatMap((period) => period.states.flatMap((state) => state.rows))))} strong taxLabel={taxLabel} />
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
            if (showArchive && isArchivedMonth) setMonth(currentMonthKey);
          }}
          disabled={editing || saving}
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
              disabled={editing || saving}
              onChange={(event) => event.target.value && setMonth(event.target.value)}
            />
          </div>
        )}
      </div>
    </DashboardDisclosure>
  );
}
