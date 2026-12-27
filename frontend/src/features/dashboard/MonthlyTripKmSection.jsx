import React, { useEffect, useMemo, useState } from 'react';
import { formatMonthLabel } from '@kps/shared';
import * as api from '../../api/api';
import DashboardDisclosure from './DashboardDisclosure';
import MonthlyTripKmChart from './MonthlyTripKmChart';
import { buildMonthlyTripKmRows, cutoffDayForCorporation, lastTwelveMonthKeys } from './monthlyTripKm';
import {
  SectionReport,
  downloadSectionReportExcel,
  printSectionReport,
} from './SectionReport';
import { TripKmReport } from './SectionReports';
import { VEHICLE_DATA_CHANGED_EVENT } from '../../utils/vehicleDataRefresh';

const REPORT_ID = 'report-trip-km';
const SECTION_TITLE = 'Monthly trip KM and Cumulative KM';

// One entry per month for the last 12 months, summing trip KM across the given vehicles.
function buildMonthlyTotals(rowsByVehicle, monthKeys) {
  const rows = rowsByVehicle.flat();
  return monthKeys.map((monthKey) => {
    const matches = rows.filter((row) => row.monthKey === monthKey);
    const [year, month] = monthKey.split('-').map(Number);
    return {
      monthKey,
      label: new Date(year, month - 1, 1).toLocaleDateString('en-IN', { month: 'short', year: '2-digit' }),
      km: matches.reduce((sum, row) => sum + row.km, 0),
      tripCount: matches.reduce((sum, row) => sum + row.tripCount, 0),
    };
  });
}

export default function MonthlyTripKmSection({ vehicles, loading }) {
  const [combinedVehicleId, setCombinedVehicleId] = useState('all');
  const monthKeys = lastTwelveMonthKeys();
  const [tripRowsByVehicle, setTripRowsByVehicle] = useState([]);
  const [chartRowsByVehicle, setChartRowsByVehicle] = useState([]);
  const [chartLoading, setChartLoading] = useState(false);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [error, setError] = useState('');
  const [printTarget, setPrintTarget] = useState(null);

  const selectedVehicle = vehicles.find((vehicle) => String(vehicle._id) === String(combinedVehicleId)) || vehicles[0];
  const scopeVehicles = useMemo(
    () => (combinedVehicleId === 'all' ? vehicles : [vehicles.find((vehicle) => String(vehicle._id) === String(combinedVehicleId)) || vehicles[0]].filter(Boolean)),
    [vehicles, combinedVehicleId],
  );
  const scopeKey = scopeVehicles.map((vehicle) => String(vehicle._id)).join(',');

  useEffect(() => {
    function refresh(event) {
      const changedVehicleId = event.detail?.vehicleId;
      if (!changedVehicleId || scopeKey.split(',').includes(String(changedVehicleId))) {
        setRefreshVersion((current) => current + 1);
      }
    }
    window.addEventListener(VEHICLE_DATA_CHANGED_EVENT, refresh);
    window.addEventListener('focus', refresh);
    return () => {
      window.removeEventListener(VEHICLE_DATA_CHANGED_EVENT, refresh);
      window.removeEventListener('focus', refresh);
    };
  }, [scopeKey]);

  useEffect(() => {
    if (!scopeKey) {
      setChartRowsByVehicle([]);
      return undefined;
    }
    let cancelled = false;
    setChartLoading(true);
    Promise.all(scopeVehicles.map((vehicle) => (
      api.listTripsForVehicle(vehicle._id).then((res) => buildMonthlyTripKmRows(res.data.trips || [], undefined, cutoffDayForCorporation(vehicle.corporation)))
    )))
      .then((rows) => {
        if (!cancelled) setChartRowsByVehicle(rows);
      })
      .catch((err) => {
        if (!cancelled) setError(err.response?.data?.error || 'Failed to load trip KM');
      })
      .finally(() => {
        if (!cancelled) setChartLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [scopeKey, scopeVehicles, refreshVersion]);

  // Runs after the report has rendered with the freshly loaded trip rows.
  useEffect(() => {
    if (!printTarget) return;
    const frame = window.requestAnimationFrame(() => {
      if (printTarget.format === 'excel') {
        downloadSectionReportExcel(REPORT_ID, printTarget.title);
      } else {
        printSectionReport(REPORT_ID, printTarget.title);
      }
      setPrintTarget(null);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [printTarget]);

  if (loading) return (
    <DashboardDisclosure title={SECTION_TITLE} className="card" iconSrc="/dashboard-icons/trip_income.png">
      <p>Loading vehicles...</p>
    </DashboardDisclosure>
  );

  if (vehicles.length === 0) return null;

  const scopeLabel = combinedVehicleId === 'all' ? 'All vehicles' : selectedVehicle.vehicleNumber;
  const reportTitle = `${SECTION_TITLE} - ${formatMonthLabel(monthKeys[0])} to ${formatMonthLabel(monthKeys[11])}`;
  const monthlyTotals = buildMonthlyTotals(chartRowsByVehicle, monthKeys);

  // The PDF/CSV covers every vehicle when "All vehicles" is selected, otherwise only the chosen one.
  async function downloadTripKm(format = 'pdf') {
    setError('');
    const scopes = combinedVehicleId === 'all' ? vehicles : [selectedVehicle];
    try {
      const rows = await Promise.all(scopes.map((vehicle) => (
        api.listTripsForVehicle(vehicle._id).then((res) => ({
          vehicle,
          rows: buildMonthlyTripKmRows(res.data.trips || [], undefined, cutoffDayForCorporation(vehicle.corporation)),
        }))
      )));
      setTripRowsByVehicle(rows);
      setPrintTarget({ title: reportTitle, format });
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to load trip KM for the PDF.');
    }
  }

  const vehicleSelect = (id, wrapperStyle) => (
    <div className="combined-reminder-vehicle field" style={wrapperStyle}>
      <label htmlFor={id}>Vehicle</label>
      <select
        id={id}
        value={combinedVehicleId}
        onChange={(event) => setCombinedVehicleId(event.target.value)}
      >
        <option value="all">All vehicles</option>
        {vehicles.map((vehicle) => (
          <option key={vehicle._id} value={vehicle._id}>
            {vehicle.vehicleNumber}{vehicle.driverName ? ` | ${vehicle.driverName}` : ''}
          </option>
        ))}
      </select>
    </div>
  );

  // The vehicle select and the PDF/CSV buttons share the header row.
  const headerControls = (
    <div style={{ display: 'flex', alignItems: 'flex-end', flexWrap: 'nowrap', gap: 12 }}>
      {vehicleSelect('monthly-trip-km-vehicle', { marginBottom: 0 })}
      <button type="button" className="btn" onClick={() => downloadTripKm('pdf')} disabled={!scopeKey} style={{ flex: 'none', height: 38, whiteSpace: 'nowrap' }}>
        Download PDF
      </button>
      <button type="button" className="btn" onClick={() => downloadTripKm('excel')} disabled={!scopeKey} style={{ flex: 'none', height: 38, whiteSpace: 'nowrap' }}>
        Download Excel
      </button>
    </div>
  );

  // Month-by-month table for the chosen vehicle, shown under the chart.
  const selectedVehicleRows = combinedVehicleId === 'all'
    ? []
    : (chartRowsByVehicle[0] || []).filter((row) => monthKeys.includes(row.monthKey));
  const headerCellStyle = { padding: '8px 12px', textAlign: 'right', borderBottom: '1px solid #d0d7de' };
  const cellStyle = { padding: '8px 12px', textAlign: 'right', borderBottom: '1px solid #eef1f4' };

  return (
    <>
      <DashboardDisclosure
        title={SECTION_TITLE}
        className="card"
        iconSrc="/dashboard-icons/trip_income.png"
      >
        {error && <p className="error-text" role="alert">{error}</p>}
        <div className="section-detail-header">
          <h3 className="section-title section-detail-title">Monthly KM - {scopeLabel}</h3>
          <div className="section-detail-periods">{headerControls}</div>
        </div>
        <h4 style={{ margin: '12px 0 8px' }}>Monthly KM and Cumulative KM</h4>
        {chartLoading ? <p>Loading trip KM...</p> : <MonthlyTripKmChart data={monthlyTotals} />}
        {!chartLoading && selectedVehicleRows.length > 0 && (
          <div style={{ overflowX: 'auto', marginTop: 16 }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  <th style={{ ...headerCellStyle, textAlign: 'left' }}>Month</th>
                  <th style={headerCellStyle}>Trips</th>
                  <th style={headerCellStyle}>Monthly Trip KM</th>
                  <th style={headerCellStyle}>Cumulative Trip KM</th>
                </tr>
              </thead>
              <tbody>
                {selectedVehicleRows.map((row) => (
                  <tr key={row.monthKey}>
                    <td style={{ ...cellStyle, textAlign: 'left' }}>{formatMonthLabel(row.monthKey)}</td>
                    <td style={cellStyle}>{row.tripCount}</td>
                    <td style={cellStyle}>{Math.round(row.km)} km</td>
                    <td style={{ ...cellStyle, fontWeight: 700 }}>{Math.round(row.cumulativeKm)} km</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </DashboardDisclosure>
      {/* The report sits outside the disclosure: a collapsed <details> would hide it from the print. */}
      <div>
        <SectionReport id={REPORT_ID} title={reportTitle}>
          <TripKmReport tripRowsByVehicle={tripRowsByVehicle} monthKeys={monthKeys} />
        </SectionReport>
      </div>
    </>
  );
}
