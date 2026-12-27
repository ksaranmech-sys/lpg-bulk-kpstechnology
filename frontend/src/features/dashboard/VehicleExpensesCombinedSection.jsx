import React, { useState } from 'react';
import VehicleExpensesSection, { downloadVehicleExpensesExcel, printVehicleExpenses, vehicleExpensesPeriodLabel } from './VehicleExpensesSection';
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
  // One set of filters, edited in the Manage header, drives the summary and PDF/Excel.
  const [filters, setFilters] = useState(() => ({ vehicle: 'all', year: new Date().getFullYear(), month: 'all' }));
  const periodLabel = vehicleExpensesPeriodLabel(filters.year, filters.month);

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
        vehicleFilter={filters.vehicle}
        year={filters.year}
        month={filters.month}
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
            hideVehicleSelector
            hideHeading
            filters={filters}
            onFiltersChange={setFilters}
            onDownloadPdf={() => printVehicleExpenses(periodLabel)}
            onDownloadExcel={() => downloadVehicleExpensesExcel(periodLabel)}
          />
        </DashboardDisclosure>
      )}
    </DashboardDisclosure>
  );
}
