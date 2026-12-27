import React, { useState } from 'react';
import DriverVehicleExpenses from '../driver/DriverVehicleExpenses';

export default function VehicleExpenseManagementSection({
  vehicles,
  customerId,
  selectedVehicleId: controlledVehicleId,
  onSelectedVehicleId,
  hideVehicleSelector = false,
  hideHeading = false,
  kind = 'running',
  filters,
  onFiltersChange,
  onDownloadPdf,
  onDownloadExcel,
}) {
  const [internalVehicleId, setInternalVehicleId] = useState('');
  const [error, setError] = useState('');
  const selectedVehicleId = controlledVehicleId ?? internalVehicleId;
  const vehicleId = vehicles.some((vehicle) => String(vehicle._id) === String(selectedVehicleId))
    ? selectedVehicleId
    : String(vehicles[0]?._id || '');
  const vehicle = vehicles.find((entry) => String(entry._id) === vehicleId);
  const expenseCustomerId = vehicle?.customer?._id || vehicle?.customer || customerId;

  function handleVehicleChange(id) {
    if (onSelectedVehicleId) onSelectedVehicleId(id);
    else setInternalVehicleId(id);
    setError('');
  }

  return (
    <section className={hideHeading ? '' : 'card'} aria-labelledby={hideHeading ? undefined : 'vehicle-expense-management-title'}>
      {!hideHeading && (
        <h3 id="vehicle-expense-management-title" className="section-title" style={{ marginTop: 0 }}>
          Manage Vehicle Expenses
        </h3>
      )}
      {vehicles.length === 0 ? (
        <p style={{ margin: 0, color: '#666' }}>Add a vehicle to manage its expenses.</p>
      ) : (
        <>
          {!hideVehicleSelector && (
            <div className="field" style={{ maxWidth: 420 }}>
              <label htmlFor="manage-expense-vehicle">Select Vehicle</label>
              <select
                id="manage-expense-vehicle"
                value={vehicleId}
                onChange={(event) => handleVehicleChange(event.target.value)}
              >
                {vehicles.map((entry) => (
                  <option key={entry._id} value={String(entry._id)}>
                    {entry.vehicleNumber}
                  </option>
                ))}
              </select>
            </div>
          )}
          {error && <p className="error-text">{error}</p>}
          {vehicle && (
            <DriverVehicleExpenses
              key={kind}
              customerId={expenseCustomerId}
              vehicle={vehicle}
              vehicles={vehicles}
              setError={setError}
              kind={kind}
              filters={filters}
              onFiltersChange={onFiltersChange}
              onDownloadPdf={onDownloadPdf}
              onDownloadExcel={onDownloadExcel}
            />
          )}
        </>
      )}
    </section>
  );
}
