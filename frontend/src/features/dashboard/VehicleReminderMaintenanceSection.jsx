import React, { useEffect, useState } from 'react';
import VehicleReminderEditor from './VehicleReminderEditor';
import VehicleMaintenanceSection from './VehicleMaintenanceSection';
import VehicleExpensesSection, { downloadVehicleExpensesExcel, printVehicleExpenses, vehicleExpensesPeriodLabel } from './VehicleExpensesSection';
import VehicleExpenseManagementSection from './VehicleExpenseManagementSection';
import VehicleWarrantyDetails, { warrantyDetailsInPeriod } from '../driver/VehicleWarrantyDetails';
import VehicleTyreDetails from '../driver/VehicleTyreDetails';
import DashboardDisclosure from './DashboardDisclosure';
import * as api from '../../api/api';
import { buildMonthlyTripKmRows } from './monthlyTripKm';
import {
  ALL_PERIODS,
  SectionPeriodControls,
  SectionReport,
  downloadSectionReportExcel,
  periodLabelFor,
  printSectionReport,
} from './SectionReport';
import {
  MaintenanceReport,
  ReminderReport,
  TyreReport,
  WarrantyReport,
} from './SectionReports';
import { latestOdometerFromTrips, notifyVehicleDataChanged } from '../../utils/vehicleDataRefresh';

export default function VehicleReminderMaintenanceSection({
  vehicles,
  loading,
  setVehicles,
  onVehicleUpdated,
  latestTripKmByVehicle = {},
  defaultOpen = false,
  expenses = [],
  expensesLoading = false,
  expenseError = '',
  driverUsers = [],
  maintenanceExpenses = [],
  maintenanceExpensesLoading = false,
  maintenanceExpenseError = '',
  canManageMaintenance = false,
  customerId,
}) {
  const [selectedVehicleId, setSelectedVehicleId] = useState('');
  const [periods, setPeriods] = useState({});
  const [printTarget, setPrintTarget] = useState(null);
  const [tripKmError, setTripKmError] = useState('');
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [combinedVehicleId, setCombinedVehicleId] = useState('all');
  const [warrantyVehicleFilter, setWarrantyVehicleFilter] = useState('all');
  const [freshCombinedVehicles, setFreshCombinedVehicles] = useState(null);
  const [freshLatestTripKmByVehicle, setFreshLatestTripKmByVehicle] = useState({});
  const [freshLatestOdometerByVehicle, setFreshLatestOdometerByVehicle] = useState({});
  const [pdfLoading, setPdfLoading] = useState(false);
  // Vehicle/Year/Month for Maintenance Expenses; set in its Manage header and used by the summary and PDF/Excel.
  const [maintenanceFilters, setMaintenanceFilters] = useState(() => ({ vehicle: 'all', year: new Date().getFullYear(), month: 'all' }));
  const maintenancePeriodLabel = vehicleExpensesPeriodLabel(maintenanceFilters.year, maintenanceFilters.month);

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
    const frame = window.requestAnimationFrame(() => {
      if (printTarget.format === 'excel') {
        downloadSectionReportExcel(printTarget.id, printTarget.title);
      } else {
        printSectionReport(printTarget.id, printTarget.title);
      }
      setPrintTarget(null);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [printTarget]);

  const selectedVehicle = vehicles.find((vehicle) => String(vehicle._id) === String(selectedVehicleId));

  function periodFor(sectionId) {
    return periods[sectionId] || ALL_PERIODS;
  }

  function setPeriodFor(sectionId) {
    return (month) => setPeriods((current) => ({ ...current, [sectionId]: month }));
  }

  function reportTitle(sectionId, title) {
    if (sectionId === 'warranty') {
      const vehicleLabel = warrantyVehicleFilter === 'all'
        ? 'All vehicles'
        : vehicles.find((vehicle) => String(vehicle._id) === String(warrantyVehicleFilter))?.vehicleNumber || 'All vehicles';
      return `${title} - ${vehicleLabel} - ${periodLabelFor(year, periodFor(sectionId))}`;
    }
    return `${title} - ${periodLabelFor(year, periodFor(sectionId))}`;
  }

  async function downloadSection(sectionId, title, format = 'pdf') {
    setPdfLoading(true);
    try {
      const responses = await Promise.all(
        vehicles.map((vehicle) => api.getVehicle(vehicle._id).then((response) => response.data.vehicle))
      );
      const tripResponses = await Promise.all(
        responses.map((vehicle) => api.listTripsForVehicle(vehicle._id).then((response) => ({
          vehicleId: String(vehicle._id),
          trips: response.data.trips || [],
        })))
      );
      const nextLatestTripKmByVehicle = Object.fromEntries(tripResponses.map(({ vehicleId, trips }) => {
        const rows = buildMonthlyTripKmRows(trips);
        return [vehicleId, rows.length ? rows[rows.length - 1].cumulativeKm : 0];
      }));
      const nextLatestOdometerByVehicle = Object.fromEntries(tripResponses.map(({ vehicleId, trips }) => {
        const vehicle = responses.find((entry) => String(entry._id) === vehicleId);
        return [vehicleId, latestOdometerFromTrips(trips, vehicle?.lastKnownOdometer)];
      }).filter(([, odometer]) => odometer != null));
      setVehicles((current) => current.map((vehicle) => (
        responses.find((entry) => String(entry._id) === String(vehicle._id)) || vehicle
      )));
      setFreshCombinedVehicles(responses);
      setFreshLatestTripKmByVehicle(nextLatestTripKmByVehicle);
      setFreshLatestOdometerByVehicle(nextLatestOdometerByVehicle);
      // Lets the dashboard usage hook (which feeds the reminder popup) reload the same recalculated figures.
      notifyVehicleDataChanged();
      setPrintTarget({ id: `report-${sectionId}`, title: reportTitle(sectionId, title), format });
    } catch (err) {
      setTripKmError(err.response?.data?.error || 'Failed to recalculate vehicle data for the PDF.');
    } finally {
      setPdfLoading(false);
    }
  }

  const controlsDisabled = vehicles.length === 0;
  const combinedVehicles = combinedVehicleId === 'all'
    ? vehicles
    : vehicles.filter((vehicle) => String(vehicle._id) === String(combinedVehicleId));

  async function downloadMaintenanceAndReminders(format = 'pdf') {
    setPdfLoading(true);
    const reportVehicle = combinedVehicleId === 'all'
      ? 'All Vehicles'
      : combinedVehicles[0]?.vehicleNumber || 'Selected Vehicle';
    try {
      const scopedVehicles = combinedVehicleId === 'all'
        ? vehicles
        : vehicles.filter((vehicle) => String(vehicle._id) === String(combinedVehicleId));
      const responses = await Promise.all(
        scopedVehicles.map((vehicle) => api.getVehicle(vehicle._id).then((response) => response.data.vehicle))
      );
      const tripResponses = await Promise.all(
        responses.map((vehicle) => api.listTripsForVehicle(vehicle._id).then((response) => ({
          vehicleId: String(vehicle._id),
          trips: response.data.trips || [],
        })))
      );
      const nextLatestTripKmByVehicle = Object.fromEntries(tripResponses.map(({ vehicleId, trips }) => {
        const rows = buildMonthlyTripKmRows(trips);
        return [vehicleId, rows.length ? rows[rows.length - 1].cumulativeKm : 0];
      }));
      const nextLatestOdometerByVehicle = Object.fromEntries(tripResponses.map(({ vehicleId, trips }) => {
        const vehicle = responses.find((entry) => String(entry._id) === vehicleId);
        return [vehicleId, latestOdometerFromTrips(trips, vehicle?.lastKnownOdometer)];
      }).filter(([, odometer]) => odometer != null));
      setFreshCombinedVehicles(responses);
      setFreshLatestTripKmByVehicle(nextLatestTripKmByVehicle);
      setFreshLatestOdometerByVehicle(nextLatestOdometerByVehicle);
      setVehicles((current) => current.map((vehicle) => (
        responses.find((entry) => String(entry._id) === String(vehicle._id)) || vehicle
      )));
      notifyVehicleDataChanged();
      setPrintTarget({
        id: 'report-maintenance-reminders',
        title: `Vehicle Maintenance and Reminders - ${reportVehicle}`,
        format,
      });
    } catch (err) {
      setTripKmError(err.response?.data?.error || 'Failed to recalculate PDF data.');
    } finally {
      setPdfLoading(false);
    }
  }

  if (loading) return (
    <DashboardDisclosure
      title="Vehicle Reminders & Maintenance"
      className="card"
      iconSrc="/dashboard-icons/vehicle_reminders_maintenance.png"
      style={{ order: 9999 }}
    >
      <p>Loading vehicles...</p>
    </DashboardDisclosure>
  );

  if (vehicles.length === 0) return null;

  return (
    <>
    {tripKmError && <p className="error-text" role="alert">{tripKmError}</p>}
    <DashboardDisclosure
      title="Vehicle Reminders & Maintenance"
      className="card"
      dashboardSection="vehicle-reminders-maintenance"
      iconSrc="/dashboard-icons/vehicle_reminders_maintenance.png"
      defaultOpen={defaultOpen}
      style={{ order: 9999 }}
      summaryActions={(
        <>
          <div className="combined-reminder-vehicle field">
            <label htmlFor="combined-reminder-vehicle">Vehicle</label>
            <select
              id="combined-reminder-vehicle"
              value={combinedVehicleId}
              onChange={(event) => {
                const nextVehicleId = event.target.value;
                setCombinedVehicleId(nextVehicleId);
                if (nextVehicleId !== 'all') setSelectedVehicleId(nextVehicleId);
              }}
            >
              <option value="all">All vehicles</option>
              {vehicles.map((vehicle) => (
                <option key={vehicle._id} value={vehicle._id}>
                  {vehicle.vehicleNumber}{vehicle.driverName ? ` | ${vehicle.driverName}` : ''}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            className="btn"
            onClick={() => downloadMaintenanceAndReminders('pdf')}
            disabled={pdfLoading}
          >
            {pdfLoading ? 'Calculating...' : 'Download PDF'}
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => downloadMaintenanceAndReminders('excel')}
            disabled={pdfLoading}
          >
            Download Excel
          </button>
        </>
      )}
    >
      <DashboardDisclosure
        title="Warranty Details/Major work done"
        headingLevel={4}
        style={{ marginTop: 12 }}
      >
        <VehicleWarrantyDetails
          vehicle={selectedVehicle}
          vehicles={vehicles}
          onVehicleUpdated={onVehicleUpdated}
          vehicleFilter={warrantyVehicleFilter}
          onVehicleFilterChange={setWarrantyVehicleFilter}
          year={year}
          month={periodFor('warranty')}
          periodControls={(
            <SectionPeriodControls
              year={year}
              onYearChange={setYear}
              selectedMonth={periodFor('warranty')}
              onMonthChange={setPeriodFor('warranty')}
              onDownload={() => downloadSection('warranty', 'Warranty Details')}
              onDownloadExcel={() => downloadSection('warranty', 'Warranty Details', 'excel')}
              disabled={controlsDisabled}
            />
          )}
        />
      </DashboardDisclosure>

      <DashboardDisclosure
        title="Reminder / Expiry Dates"
        headingLevel={4}
        style={{ marginTop: 12 }}
      >
        <VehicleReminderEditor
          vehicles={vehicles}
          setVehicles={setVehicles}
          selectedVehicleId={selectedVehicleId}
          onSelectedVehicleId={setSelectedVehicleId}
          hideVehicleSelector
          hideHeading
          periodControls={(
            <SectionPeriodControls
              year={year}
              onYearChange={setYear}
              selectedMonth={periodFor('reminder')}
              onMonthChange={setPeriodFor('reminder')}
              onDownload={() => downloadSection('reminder', 'Reminder / Expiry Dates')}
              onDownloadExcel={() => downloadSection('reminder', 'Reminder / Expiry Dates', 'excel')}
              disabled={controlsDisabled}
            />
          )}
        />
      </DashboardDisclosure>

      <DashboardDisclosure
        title="Vehicle Maintenance"
        headingLevel={4}
        style={{ marginTop: 12 }}
      >
        <VehicleMaintenanceSection
          vehicles={vehicles}
          loading={loading}
          onVehicleUpdated={onVehicleUpdated}
          selectedVehicleId={selectedVehicleId}
          onSelectedVehicleId={setSelectedVehicleId}
          hideVehicleSelector
          hideHeading
          hideWarrantyAndTyres
          periodControls={(
            <SectionPeriodControls
              year={year}
              onYearChange={setYear}
              selectedMonth={periodFor('maintenance')}
              onMonthChange={setPeriodFor('maintenance')}
              onDownload={() => downloadSection('maintenance', 'Vehicle Maintenance')}
              onDownloadExcel={() => downloadSection('maintenance', 'Vehicle Maintenance', 'excel')}
              disabled={controlsDisabled}
            />
          )}
        />
      </DashboardDisclosure>

      <DashboardDisclosure
        title="Tyre Details"
        headingLevel={4}
        style={{ marginTop: 12 }}
      >
        <VehicleTyreDetails
          vehicle={selectedVehicle}
          onVehicleUpdated={onVehicleUpdated}
          periodControls={(
            <SectionPeriodControls
              year={year}
              onYearChange={setYear}
              selectedMonth={periodFor('tyre')}
              onMonthChange={setPeriodFor('tyre')}
              onDownload={() => downloadSection('tyre', 'Tyre Details')}
              onDownloadExcel={() => downloadSection('tyre', 'Tyre Details', 'excel')}
              disabled={controlsDisabled}
            />
          )}
        />
      </DashboardDisclosure>

      <DashboardDisclosure
        title="Maintenance Expenses"
        headingLevel={4}
        style={{ marginTop: 12 }}
      >
        <VehicleExpensesSection
          vehicles={vehicles}
          driverUsers={driverUsers}
          expenses={maintenanceExpenses}
          loading={maintenanceExpensesLoading}
          error={maintenanceExpenseError}
          vehicleFilter={maintenanceFilters.vehicle}
          year={maintenanceFilters.year}
          month={maintenanceFilters.month}
          hideHeading
          reportId="maintenance-expenses-report"
          reportTitle="Maintenance Expenses"
        />
        {canManageMaintenance && (
          // Admins manage maintenance expenses here; this list is live (add, edit, delete).
          <VehicleExpenseManagementSection
            vehicles={vehicles}
            customerId={customerId}
            hideVehicleSelector
            hideHeading
            kind="maintenance"
            filters={maintenanceFilters}
            onFiltersChange={setMaintenanceFilters}
            onDownloadPdf={() => printVehicleExpenses(maintenancePeriodLabel, 'maintenance-expenses-report', 'Maintenance-Expenses')}
            onDownloadExcel={() => downloadVehicleExpensesExcel(maintenancePeriodLabel, 'maintenance-expenses-report', 'Maintenance-Expenses')}
          />
        )}
      </DashboardDisclosure>
    </DashboardDisclosure>
    {/* Reports sit outside the disclosures: closed <details> would hide them from the print. */}
    <div>
      <SectionReport
        id="report-maintenance-reminders"
        title={`Vehicle Maintenance and Reminders - ${combinedVehicleId === 'all'
          ? 'All Vehicles'
          : combinedVehicles[0]?.vehicleNumber || 'Selected Vehicle'}`}
      >
        <MaintenanceReport
          vehicles={freshCombinedVehicles || combinedVehicles}
          latestTripKmByVehicle={
            Object.keys(freshLatestTripKmByVehicle).length
              ? freshLatestTripKmByVehicle
              : latestTripKmByVehicle
          }
          latestOdometerByVehicle={freshLatestOdometerByVehicle}
          dueOnly
        />
        <ReminderReport vehicles={freshCombinedVehicles || combinedVehicles} dueOnly />
      </SectionReport>
      <SectionReport id="report-warranty" title={reportTitle('warranty', 'Warranty Details')}>
        <WarrantyReport
          vehicles={vehicles
            .filter((vehicle) => warrantyVehicleFilter === 'all' || String(vehicle._id) === String(warrantyVehicleFilter))
            .map((vehicle) => ({
              ...vehicle,
              warrantyDetails: (vehicle.warrantyDetails || []).filter((detail) => (
                warrantyDetailsInPeriod(detail, year, periodFor('warranty'))
              )),
            }))}
        />
      </SectionReport>
      <SectionReport id="report-reminder" title={reportTitle('reminder', 'Reminder / Expiry Dates')}>
        <ReminderReport vehicles={vehicles} />
      </SectionReport>
      <SectionReport id="report-maintenance" title={reportTitle('maintenance', 'Vehicle Maintenance')}>
        <MaintenanceReport
          vehicles={freshCombinedVehicles || vehicles}
          latestTripKmByVehicle={
            Object.keys(freshLatestTripKmByVehicle).length
              ? freshLatestTripKmByVehicle
              : latestTripKmByVehicle
          }
          latestOdometerByVehicle={freshLatestOdometerByVehicle}
        />
      </SectionReport>
      <SectionReport id="report-tyre" title={reportTitle('tyre', 'Tyre Details')}>
        <TyreReport vehicles={vehicles} />
      </SectionReport>
    </div>
    </>
  );
}
