import React, { useEffect, useState } from 'react';
import * as api from '../../api/api';
import DashboardDisclosure from './DashboardDisclosure';
import VehicleMonthlyTripKm from './VehicleMonthlyTripKm';
import { buildMonthlyTripKmRows } from './monthlyTripKm';
import {
  ALL_PERIODS,
  SectionPeriodControls,
  SectionReport,
  downloadSectionReportCsv,
  periodLabelFor,
  printSectionReport,
} from './SectionReport';
import { TripKmReport } from './SectionReports';

const REPORT_ID = 'report-trip-km';
const SECTION_TITLE = 'Monthly Trip KM';

export default function MonthlyTripKmSection({ vehicles, loading }) {
  const [combinedVehicleId, setCombinedVehicleId] = useState('all');
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [selectedMonth, setSelectedMonth] = useState(ALL_PERIODS);
  const [tripRowsByVehicle, setTripRowsByVehicle] = useState([]);
  const [error, setError] = useState('');
  const [printTarget, setPrintTarget] = useState(null);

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

  const selectedVehicle = vehicles.find((vehicle) => String(vehicle._id) === String(combinedVehicleId)) || vehicles[0];
  const reportTitle = `${SECTION_TITLE} - ${periodLabelFor(year, selectedMonth)}`;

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
        selectedMonth={selectedMonth}
        onMonthChange={setSelectedMonth}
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
        {combinedVehicleId === 'all' ? (
          <div>
            <div className="section-detail-header">
              <h3 className="section-title section-detail-title">{SECTION_TITLE} - All vehicles</h3>
              <div className="section-detail-periods">{periodControls}</div>
            </div>
            {vehicles.map((vehicle) => (
              <VehicleMonthlyTripKm
                key={vehicle._id}
                vehicleId={vehicle._id}
                vehicleNumber={vehicle.vehicleNumber}
                year={year}
                selectedMonth={selectedMonth}
              />
            ))}
          </div>
        ) : (
          <VehicleMonthlyTripKm
            vehicleId={selectedVehicle._id}
            vehicleNumber={selectedVehicle.vehicleNumber}
            year={year}
            selectedMonth={selectedMonth}
            periodControls={periodControls}
          />
        )}
      </DashboardDisclosure>
      {/* The report sits outside the disclosure: a collapsed <details> would hide it from the print. */}
      <div>
        <SectionReport id={REPORT_ID} title={reportTitle}>
          <TripKmReport tripRowsByVehicle={tripRowsByVehicle} year={year} selectedMonth={selectedMonth} />
        </SectionReport>
      </div>
    </>
  );
}
