import React, { useEffect, useState } from 'react';
import VehicleExpensesSection from './VehicleExpensesSection';
import VehicleExpenseManagementSection from './VehicleExpenseManagementSection';
import DashboardDisclosure from './DashboardDisclosure';

export default function VehicleExpensesCombinedSection({
  vehicles,
  driverUsers = [],
  expenses,
  loading,
  error,
  customerId,
  canManage = false,
}) {
  const [selectedVehicleId, setSelectedVehicleId] = useState('');

  useEffect(() => {
    setSelectedVehicleId((currentId) => (
      vehicles.some((vehicle) => String(vehicle._id) === String(currentId))
        ? currentId
        : String(vehicles[0]?._id || '')
    ));
  }, [vehicles]);

  if (loading) {
    return (
      <DashboardDisclosure
        title="Vehicle Expenses"
        className="card"
        dashboardSection="vehicle-expenses"
        style={{ marginTop: 24 }}
      >
        <p>Loading vehicle expenses...</p>
      </DashboardDisclosure>
    );
  }

  if (vehicles.length === 0) {
    return (
      <DashboardDisclosure
        title="Vehicle Expenses"
        className="card"
        dashboardSection="vehicle-expenses"
        style={{ marginTop: 24 }}
      >
        <p>No vehicles found.</p>
      </DashboardDisclosure>
    );
  }

  return (
    <DashboardDisclosure
      title="Vehicle Expenses"
      className="card"
      dashboardSection="vehicle-expenses"
      style={{ marginTop: 24 }}
    >
      <VehicleExpensesSection
        vehicles={vehicles}
        driverUsers={driverUsers}
        expenses={expenses}
        loading={false}
        error={error}
        selectedVehicleId={selectedVehicleId}
        onSelectedVehicleId={setSelectedVehicleId}
        hideHeading
      />

      {canManage && (
        <DashboardDisclosure
          title="Manage Vehicle Expenses"
          headingLevel={4}
          className="no-disclosure-arrow"
          defaultOpen
          style={{ marginTop: 24 }}
        >
          <VehicleExpenseManagementSection
            vehicles={vehicles}
            customerId={customerId}
            selectedVehicleId={selectedVehicleId}
            onSelectedVehicleId={setSelectedVehicleId}
            hideVehicleSelector
            hideHeading
          />
        </DashboardDisclosure>
      )}
    </DashboardDisclosure>
  );
}
