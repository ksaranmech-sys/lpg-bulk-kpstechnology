import React, { useEffect, useState } from 'react';
import SearchableVehicleSelect from '../../components/SearchableVehicleSelect';
import DieselVerificationSection from './DieselVerificationSection';
import AdvanceVerificationSection from './AdvanceVerificationSection';
import TollChargeCalculationSection from './TollChargeCalculationSection';
import DashboardDisclosure from './DashboardDisclosure';
import { getDashboardSelectionStorageKey } from './verificationStorage';

function currentMonth() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export default function VerificationCombinedSection({ vehicles, loading }) {
  const [selectedVehicleId, setSelectedVehicleId] = useState('');
  const [month, setMonth] = useState(currentMonth);
  const selectionStorageKey = getDashboardSelectionStorageKey(vehicles);

  useEffect(() => {
    if (loading || vehicles.length === 0) return;
    const storedVehicleId = localStorage.getItem(`${selectionStorageKey}:vehicle`);
    const nextVehicleId = vehicles.some((vehicle) => String(vehicle._id) === storedVehicleId)
      ? storedVehicleId
      : String(vehicles[0]?._id || '');
    const storedMonth = localStorage.getItem(`${selectionStorageKey}:month`);
    setSelectedVehicleId(nextVehicleId);
    if (/^\d{4}-(0[1-9]|1[0-2])$/.test(storedMonth || '')) setMonth(storedMonth);
  }, [vehicles, loading, selectionStorageKey]);

  useEffect(() => {
    if (loading || !vehicles.some((vehicle) => String(vehicle._id) === String(selectedVehicleId))) return;
    localStorage.setItem(`${selectionStorageKey}:vehicle`, String(selectedVehicleId));
    localStorage.setItem(`${selectionStorageKey}:month`, month);
  }, [loading, vehicles, selectedVehicleId, month, selectionStorageKey]);

  if (loading) {
    return (
      <DashboardDisclosure
        title="Diesel, DEF, Advance & Toll Verification"
        className="card"
        dashboardSection="verification"
        style={{ order: 9999 }}
      >
        <p>Loading vehicles...</p>
      </DashboardDisclosure>
    );
  }

  if (vehicles.length === 0) {
    return (
      <DashboardDisclosure
        title="Diesel, DEF, Advance & Toll Verification"
        className="card"
        dashboardSection="verification"
        style={{ order: 9999 }}
      >
        <p>No vehicles available for verification.</p>
      </DashboardDisclosure>
    );
  }

  return (
    <DashboardDisclosure
      title="Diesel, DEF, Advance & Toll Verification"
      className="card"
      dashboardSection="verification"
      style={{ order: 9999 }}
    >
      <div style={{ display: 'flex', alignItems: 'end', gap: 14, flexWrap: 'wrap' }}>
        <div className="field" style={{ minWidth: 220 }}>
          <label htmlFor="verification-vehicle">Select Vehicle</label>
          <SearchableVehicleSelect
            id="verification-vehicle"
            vehicles={vehicles}
            value={selectedVehicleId}
            onChange={setSelectedVehicleId}
            getOptionLabel={(vehicle) => (
              `${vehicle.vehicleNumber}${vehicle.driverName ? ` | ${vehicle.driverName}` : ''}`
            )}
          />
        </div>
        <div className="field">
          <label htmlFor="verification-month">Report Month</label>
          <input
            id="verification-month"
            type="month"
            required
            value={month}
            onChange={(event) => setMonth(event.target.value)}
          />
        </div>
      </div>

      <DashboardDisclosure
        title="Diesel Verification & DEF"
        headingLevel={4}
        style={{ marginTop: 20 }}
      >
        <DieselVerificationSection
          vehicles={vehicles}
          loading={false}
          selectedVehicleId={selectedVehicleId}
          month={month}
          onSelectedVehicleId={setSelectedVehicleId}
          onMonth={setMonth}
          hideVehicleSelector
          hideMonthSelector
          hideHeading
        />
      </DashboardDisclosure>

      <DashboardDisclosure
        title="Advance Verification"
        headingLevel={4}
        style={{ marginTop: 24 }}
      >
        <AdvanceVerificationSection
          vehicles={vehicles}
          loading={false}
          selectedVehicleId={selectedVehicleId}
          month={month}
          onSelectedVehicleId={setSelectedVehicleId}
          onMonth={setMonth}
          hideVehicleSelector
          hideMonthSelector
          hideHeading
        />
      </DashboardDisclosure>

      <TollChargeCalculationSection
        vehicles={vehicles}
        selectedVehicleId={selectedVehicleId}
        month={month}
      />
    </DashboardDisclosure>
  );
}
