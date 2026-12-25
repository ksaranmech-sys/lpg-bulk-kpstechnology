import React, { useEffect, useState } from 'react';
import SearchableVehicleSelect from '../../components/SearchableVehicleSelect';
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
      vehicles.some((vehicle) => String(vehicle._id) === String(currentId)) ? currentId : ''
    ));
  }, [vehicles]);

  if (loading) {
    return (
      <DashboardDisclosure
        title="Vehicle Expenses"
        className="card"
        dashboardSection="vehicle-expenses"
        iconSrc="/dashboard-icons/vehicle_expenses.png"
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
        iconSrc="/dashboard-icons/vehicle_expenses.png"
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
      iconSrc="/dashboard-icons/vehicle_expenses.png"
      style={{ marginTop: 24 }}
    >
      <VehicleExpensesSection
        vehicles={vehicles}
        driverUsers={driverUsers}
        expenses={expenses}
        loading={false}
        error={error}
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
          <div className="field" style={{ maxWidth: 420 }}>
            <label htmlFor="combined-expense-vehicle">Vehicle Number</label>
            <SearchableVehicleSelect
              id="combined-expense-vehicle"
              vehicles={vehicles}
              value={selectedVehicleId}
              onChange={setSelectedVehicleId}
              listMaxHeight="none"
            />
          </div>
          {selectedVehicleId && (
            <VehicleExpenseManagementSection
              vehicles={vehicles}
              customerId={customerId}
              selectedVehicleId={selectedVehicleId}
              onSelectedVehicleId={setSelectedVehicleId}
              hideVehicleSelector
              hideHeading
            />
          )}
        </DashboardDisclosure>
      )}
    </DashboardDisclosure>
  );
}
