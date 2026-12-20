import React, { useEffect, useState } from 'react';
import SearchableVehicleSelect from '../../components/SearchableVehicleSelect';
import VehicleReminderEditor from './VehicleReminderEditor';
import VehicleMaintenanceSection from './VehicleMaintenanceSection';
import VehicleMonthlyTripKm from './VehicleMonthlyTripKm';
import VehicleWarrantyDetails from '../driver/VehicleWarrantyDetails';
import VehicleTyreDetails from '../driver/VehicleTyreDetails';
import DashboardDisclosure from './DashboardDisclosure';
import * as api from '../../api/api';
import { buildMonthlyTripKmRows } from './monthlyTripKm';
import {
  ALL_PERIODS,
  SectionPeriodControls,
  SectionReport,
  periodLabelFor,
  printSectionReport,
} from './SectionReport';
import {
  MaintenanceReport,
  ReminderReport,
  TripKmReport,
  TyreReport,
  WarrantyReport,
} from './SectionReports';

export default function VehicleReminderMaintenanceSection({
  vehicles,
  loading,
  setVehicles,
  onVehicleUpdated,
  latestTripKmByVehicle = {},
}) {
  const [selectedVehicleId, setSelectedVehicleId] = useState('');
  const [periods, setPeriods] = useState({});
  const [printTarget, setPrintTarget] = useState(null);
  const [tripRowsByVehicle, setTripRowsByVehicle] = useState([]);
  const [tripKmError, setTripKmError] = useState('');
  const year = String(new Date().getFullYear());

  useEffect(() => {
    setSelectedVehicleId((currentId) => (
      vehicles.some((vehicle) => String(vehicle._id) === String(currentId))
        ? currentId
        : vehicles[0]?._id || ''
    ));
  }, [vehicles]);

  // Runs after the report for the clicked section has rendered with its data.
  useEffect(() => {
    if (!printTarget) return;
    printSectionReport(printTarget.id, printTarget.title);
    setPrintTarget(null);
  }, [printTarget]);

  const selectedVehicle = vehicles.find((vehicle) => String(vehicle._id) === String(selectedVehicleId));

  function periodFor(sectionId) {
    return periods[sectionId] || ALL_PERIODS;
  }

  function setPeriodFor(sectionId) {
    return (month) => setPeriods((current) => ({ ...current, [sectionId]: month }));
  }

  function reportTitle(sectionId, title) {
    return `${title} - ${periodLabelFor(year, periodFor(sectionId))}`;
  }

  function downloadSection(sectionId, title) {
    setPrintTarget({ id: `report-${sectionId}`, title: reportTitle(sectionId, title) });
  }

  // Monthly Trip KM is the only dated section, so its PDF loads trips for every vehicle first.
  async function downloadTripKm() {
    setTripKmError('');
    try {
      const rows = await Promise.all(vehicles.map((vehicle) => (
        api.listTripsForVehicle(vehicle._id).then((res) => ({
          vehicle,
          rows: buildMonthlyTripKmRows(res.data.trips || []),
        }))
      )));
      setTripRowsByVehicle(rows);
      downloadSection('trip-km', 'Monthly Trip KM');
    } catch (err) {
      setTripKmError(err.response?.data?.error || 'Failed to load trip KM for the PDF.');
    }
  }

  const controlsDisabled = vehicles.length === 0;

  if (loading) return (
    <DashboardDisclosure
      title="Vehicle Reminders & Maintenance"
      className="card"
      style={{ order: 9999 }}
    >
      <p>Loading vehicles...</p>
    </DashboardDisclosure>
  );

  if (vehicles.length === 0) return null;

  return (
    <>
    <DashboardDisclosure
      title="Vehicle Reminders & Maintenance"
      className="card"
      dashboardSection="vehicle-reminders-maintenance"
      style={{ order: 9999 }}
    >
      <div className="field" style={{ maxWidth: 420 }}>
        <label htmlFor="reminder-maintenance-vehicle">Select Vehicle</label>
        <SearchableVehicleSelect
          id="reminder-maintenance-vehicle"
          vehicles={vehicles}
          value={selectedVehicleId}
          onChange={setSelectedVehicleId}
          getOptionLabel={(vehicle) => (
            `${vehicle.vehicleNumber}${vehicle.driverName ? ` | ${vehicle.driverName}` : ''}`
          )}
        />
      </div>

      <DashboardDisclosure
        title="Warranty Details/Major work done"
        headingLevel={4}
        style={{ marginTop: 12 }}
      >
        <SectionPeriodControls
          year={year}
          selectedMonth={periodFor('warranty')}
          onMonthChange={setPeriodFor('warranty')}
          onDownload={() => downloadSection('warranty', 'Warranty Details')}
          disabled={controlsDisabled}
        />
        <VehicleWarrantyDetails vehicle={selectedVehicle} onVehicleUpdated={onVehicleUpdated} />
      </DashboardDisclosure>

      <DashboardDisclosure
        title="Reminder / Expiry Dates"
        headingLevel={4}
        style={{ marginTop: 12 }}
      >
        <SectionPeriodControls
          year={year}
          selectedMonth={periodFor('reminder')}
          onMonthChange={setPeriodFor('reminder')}
          onDownload={() => downloadSection('reminder', 'Reminder / Expiry Dates')}
          disabled={controlsDisabled}
        />
        <VehicleReminderEditor
          vehicles={vehicles}
          setVehicles={setVehicles}
          selectedVehicleId={selectedVehicleId}
          onSelectedVehicleId={setSelectedVehicleId}
          hideVehicleSelector
          hideHeading
        />
      </DashboardDisclosure>

      <DashboardDisclosure
        title="Monthly Trip KM"
        headingLevel={4}
        style={{ marginTop: 12 }}
      >
        <SectionPeriodControls
          year={year}
          selectedMonth={periodFor('trip-km')}
          onMonthChange={setPeriodFor('trip-km')}
          onDownload={downloadTripKm}
          disabled={controlsDisabled}
        />
        {tripKmError && <p className="error-text" role="alert">{tripKmError}</p>}
        <VehicleMonthlyTripKm vehicleId={selectedVehicleId} year={year} selectedMonth={periodFor('trip-km')} />
      </DashboardDisclosure>

      <DashboardDisclosure
        title="Vehicle Maintenance"
        headingLevel={4}
        style={{ marginTop: 12 }}
      >
        <SectionPeriodControls
          year={year}
          selectedMonth={periodFor('maintenance')}
          onMonthChange={setPeriodFor('maintenance')}
          onDownload={() => downloadSection('maintenance', 'Vehicle Maintenance')}
          disabled={controlsDisabled}
        />
        <VehicleMaintenanceSection
          vehicles={vehicles}
          loading={loading}
          onVehicleUpdated={onVehicleUpdated}
          selectedVehicleId={selectedVehicleId}
          onSelectedVehicleId={setSelectedVehicleId}
          hideVehicleSelector
          hideHeading
          hideWarrantyAndTyres
        />
      </DashboardDisclosure>

      <DashboardDisclosure
        title="Tyre Details"
        headingLevel={4}
        style={{ marginTop: 12 }}
      >
        <SectionPeriodControls
          year={year}
          selectedMonth={periodFor('tyre')}
          onMonthChange={setPeriodFor('tyre')}
          onDownload={() => downloadSection('tyre', 'Tyre Details')}
          disabled={controlsDisabled}
        />
        <VehicleTyreDetails vehicle={selectedVehicle} onVehicleUpdated={onVehicleUpdated} />
      </DashboardDisclosure>
    </DashboardDisclosure>
    {/* Reports sit outside the disclosures: closed <details> would hide them from the print. */}
    <div>
      <SectionReport id="report-warranty" title={reportTitle('warranty', 'Warranty Details')}>
        <WarrantyReport vehicles={vehicles} />
      </SectionReport>
      <SectionReport id="report-reminder" title={reportTitle('reminder', 'Reminder / Expiry Dates')}>
        <ReminderReport vehicles={vehicles} />
      </SectionReport>
      <SectionReport id="report-trip-km" title={reportTitle('trip-km', 'Monthly Trip KM')}>
        <TripKmReport tripRowsByVehicle={tripRowsByVehicle} year={year} selectedMonth={periodFor('trip-km')} />
      </SectionReport>
      <SectionReport id="report-maintenance" title={reportTitle('maintenance', 'Vehicle Maintenance')}>
        <MaintenanceReport vehicles={vehicles} latestTripKmByVehicle={latestTripKmByVehicle} />
      </SectionReport>
      <SectionReport id="report-tyre" title={reportTitle('tyre', 'Tyre Details')}>
        <TyreReport vehicles={vehicles} />
      </SectionReport>
    </div>
    </>
  );
}
