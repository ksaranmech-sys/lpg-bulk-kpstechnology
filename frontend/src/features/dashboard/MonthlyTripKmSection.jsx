import React, { useEffect, useState } from 'react';
import * as api from '../../api/api';
import DashboardDisclosure from './DashboardDisclosure';
import MonthlyTripKmChart from './MonthlyTripKmChart';
import { buildMonthlyTripKmRows } from './monthlyTripKm';
import {
  ALL_PERIODS,
  SectionPeriodControls,
  SectionReport,
  downloadSectionReportCsv,
  printSectionReport,
} from './SectionReport';
import { TripKmReport } from './SectionReports';
import { VEHICLE_DATA_CHANGED_EVENT } from '../../utils/vehicleDataRefresh';

const REPORT_ID = 'report-trip-km';
const SECTION_TITLE = 'Monthly Trip KM';

// One entry per month of the year, summing trip KM across the given vehicles.
function buildMonthlyTotals(rowsByVehicle, year) {
  const rows = rowsByVehicle.flat();
  return Array.from({ length: 12 }, (_, index) => {
    const monthKey = `${year}-${String(index + 1).padStart(2, '0')}`;
    const matches = rows.filter((row) => row.monthKey === monthKey);
    return {
      monthKey,
      label: new Date(Number(year), index, 1).toLocaleDateString('en-IN', { month: 'short' }),
      km: matches.reduce((sum, row) => sum + row.km, 0),
      tripCount: matches.reduce((sum, row) => sum + row.tripCount, 0),
    };
  });
}

export default function MonthlyTripKmSection({ vehicles, loading }) {
  const [combinedVehicleId, setCombinedVehicleId] = useState('all');
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [tripRowsByVehicle, setTripRowsByVehicle] = useState([]);
  const [chartRowsByVehicle, setChartRowsByVehicle] = useState([]);
  const [chartLoading, setChartLoading] = useState(false);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [error, setError] = useState('');
  const [printTarget, setPrintTarget] = useState(null);

  const selectedVehicle = vehicles.find((vehicle) => String(vehicle._id) === String(combinedVehicleId)) || vehicles[0];
  const scopeVehicles = combinedVehicleId === 'all' ? vehicles : [selectedVehicle].filter(Boolean);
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
    Promise.all(scopeKey.split(',').map((vehicleId) => (
      api.listTripsForVehicle(vehicleId).then((res) => buildMonthlyTripKmRows(res.data.trips || []))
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
  }, [scopeKey, refreshVersion]);

  // Runs after the report has rendered with the freshly loaded trip rows.
  useEffect(() => {
    if (!printTarget) return;
    const frame = window.requestAnimationFrame(() => {
      if (printTarget.format === 'csv') {
        downloadSectionReportCsv(REPORT_ID, printTarget.title);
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
  const reportTitle = `${SECTION_TITLE} - ${year}`;
  const monthlyTotals = buildMonthlyTotals(chartRowsByVehicle, year);

  // The PDF/CSV covers every vehicle when "All vehicles" is selected, otherwise only the chosen one.
  async function downloadTripKm(format = 'pdf') {
    setError('');
    const scopes = combinedVehicleId === 'all' ? vehicles : [selectedVehicle];
    try {
      const rows = await Promise.all(scopes.map((vehicle) => (
        api.listTripsForVehicle(vehicle._id).then((res) => ({
          vehicle,
          rows: buildMonthlyTripKmRows(res.data.trips || []),
        }))
      )));
      setTripRowsByVehicle(rows);
      setPrintTarget({ title: reportTitle, format });
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to load trip KM for the PDF.');
    }
  }

  const periodControls = (
    <>
      <div className="combined-reminder-vehicle field">
        <label htmlFor="monthly-trip-km-vehicle">Vehicle</label>
        <select
          id="monthly-trip-km-vehicle"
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
      <SectionPeriodControls
        year={year}
        onYearChange={setYear}
        showMonth={false}
        onDownload={() => downloadTripKm('pdf')}
        onDownloadCsv={() => downloadTripKm('csv')}
      />
    </>
  );

  return (
    <>
      <DashboardDisclosure
        title={SECTION_TITLE}
        className="card"
        iconSrc="/dashboard-icons/trip_income.png"
      >
        {error && <p className="error-text" role="alert">{error}</p>}
        <div className="section-detail-header">
          <h3 className="section-title section-detail-title">{SECTION_TITLE} - {scopeLabel}</h3>
          <div className="section-detail-periods">{periodControls}</div>
        </div>
        {chartLoading ? <p>Loading trip KM...</p> : <MonthlyTripKmChart data={monthlyTotals} />}
      </DashboardDisclosure>
      {/* The report sits outside the disclosure: a collapsed <details> would hide it from the print. */}
      <div>
        <SectionReport id={REPORT_ID} title={reportTitle}>
          <TripKmReport tripRowsByVehicle={tripRowsByVehicle} year={year} selectedMonth={ALL_PERIODS} />
        </SectionReport>
      </div>
    </>
  );
}
