import React, { useEffect, useState } from 'react';
import SearchableVehicleSelect from '../../components/SearchableVehicleSelect';
import VehicleReminderEditor from './VehicleReminderEditor';
import VehicleMaintenanceSection from './VehicleMaintenanceSection';
import VehicleMonthlyTripKm from './VehicleMonthlyTripKm';
import VehicleWarrantyDetails from '../driver/VehicleWarrantyDetails';
import VehicleTyreDetails from '../driver/VehicleTyreDetails';
import DashboardDisclosure from './DashboardDisclosure';

export default function VehicleReminderMaintenanceSection({
  vehicles,
  loading,
  setVehicles,
  onVehicleUpdated,
}) {
  const [selectedVehicleId, setSelectedVehicleId] = useState('');

  useEffect(() => {
    setSelectedVehicleId((currentId) => (
      vehicles.some((vehicle) => String(vehicle._id) === String(currentId))
        ? currentId
        : vehicles[0]?._id || ''
    ));
  }, [vehicles]);

  const selectedVehicle = vehicles.find((vehicle) => String(vehicle._id) === String(selectedVehicleId));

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
        <VehicleWarrantyDetails vehicle={selectedVehicle} onVehicleUpdated={onVehicleUpdated} />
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
        />
      </DashboardDisclosure>

      <DashboardDisclosure
        title="Monthly Trip KM"
        headingLevel={4}
        style={{ marginTop: 12 }}
      >
        <VehicleMonthlyTripKm vehicleId={selectedVehicleId} />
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
        />
      </DashboardDisclosure>

      <DashboardDisclosure
        title="Tyre Details"
        headingLevel={4}
        style={{ marginTop: 12 }}
      >
        <VehicleTyreDetails vehicle={selectedVehicle} onVehicleUpdated={onVehicleUpdated} />
      </DashboardDisclosure>
    </DashboardDisclosure>
  );
}
