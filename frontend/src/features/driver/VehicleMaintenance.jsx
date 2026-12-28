import React, { useEffect, useState } from 'react';
import * as api from '../../api/api';
import { buildMonthlyTripKmRows } from '../dashboard/monthlyTripKm';
import VehicleTyreDetails from './VehicleTyreDetails';
import VehicleWarrantyDetails from './VehicleWarrantyDetails';
import CumulativeTripKmBox from './CumulativeTripKmBox';
import {
  latestOdometerFromTrips,
  notifyVehicleDataChanged,
  VEHICLE_DATA_CHANGED_EVENT,
} from '../../utils/vehicleDataRefresh';

const STANDARD_COMPONENTS = [
  'Engine Oil',
  'Gear Oil',
  'Clutch Oil',
  'Crown Oil',
  'Wheel Grease',
  'Tyre Powder',
];

function maintenanceRows(components = []) {
  const byName = new Map(components.map((component) => [String(component.name || '').trim().toLowerCase(), component]));
  byName.delete('battery');
  const standardRows = STANDARD_COMPONENTS.map((name) => {
    const component = byName.get(name.toLowerCase()) || {};
    byName.delete(name.toLowerCase());
    return {
      name,
      startingOdometerKm: component.startingOdometerKm == null ? '' : String(component.startingOdometerKm),
      startingTripKm: component.startingTripKm == null ? '' : String(component.startingTripKm),
      expectedKm: component.expectedKm == null ? '' : String(component.expectedKm),
      reminderKm: component.reminderKm == null ? '' : String(component.reminderKm),
      isStandard: true,
    };
  });
  const customRows = [...byName.values()].map((component) => ({
    name: String(component.name || '').trim(),
    startingOdometerKm: component.startingOdometerKm == null ? '' : String(component.startingOdometerKm),
    startingTripKm: component.startingTripKm == null ? '' : String(component.startingTripKm),
    expectedKm: component.expectedKm == null ? '' : String(component.expectedKm),
    reminderKm: component.reminderKm == null ? '' : String(component.reminderKm),
    isStandard: false,
  }));
  return [...standardRows, ...customRows];
}

function numberOrNull(value) {
  return value === '' ? null : Number(value);
}

function usedKm(component, currentOdometer) {
  if (component.startingOdometerKm === '' || currentOdometer == null) return null;
  const usage = Number(currentOdometer) - Number(component.startingOdometerKm);
  return Number.isFinite(usage) && usage >= 0 ? usage : null;
}

// Trip KM till now needs a starting trip KM value; until one is entered it shows the placeholder.
function tripKmTillNow(component, latestCumulativeTripKm) {
  if (latestCumulativeTripKm == null || component.startingTripKm === '') return null;
  const usage = Number(latestCumulativeTripKm) - Number(component.startingTripKm);
  return Number.isFinite(usage) && usage >= 0 ? usage : null;
}

export default function VehicleMaintenance({ vehicle, onVehicleUpdated, hideWarrantyAndTyres = false, periodControls = null }) {
  const [components, setComponents] = useState(() => maintenanceRows(vehicle?.maintenanceComponents));
  const [newComponentName, setNewComponentName] = useState('');
  const [isEditing, setIsEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [latestCumulativeTripKm, setLatestCumulativeTripKm] = useState(null);
  const [latestOdometerKm, setLatestOdometerKm] = useState(vehicle?.lastKnownOdometer ?? null);

  useEffect(() => {
    setComponents(maintenanceRows(vehicle?.maintenanceComponents));
    setIsEditing(false);
    setNewComponentName('');
    setError('');
    setLatestOdometerKm(vehicle?.lastKnownOdometer ?? null);
  }, [vehicle?._id, vehicle?.maintenanceComponents, vehicle?.lastKnownOdometer]);

  useEffect(() => {
    if (!vehicle?._id) {
      setLatestCumulativeTripKm(null);
      setLatestOdometerKm(null);
      return undefined;
    }
    let cancelled = false;
    Promise.all([
      api.listTripsForVehicle(vehicle._id),
      api.getVehicleIncomeKm(vehicle._id),
    ])
      .then(([tripsResponse, incomeResponse]) => {
        if (cancelled) return;
        const rows = buildMonthlyTripKmRows(incomeResponse.data.months || []);
        setLatestCumulativeTripKm(rows.length ? rows[rows.length - 1].cumulativeKm : 0);
        setLatestOdometerKm(latestOdometerFromTrips(tripsResponse.data.trips || [], vehicle.lastKnownOdometer));
      })
      .catch(() => {
        if (!cancelled) setLatestCumulativeTripKm(null);
      });
    return () => {
      cancelled = true;
    };
  }, [vehicle?._id, vehicle?.lastKnownOdometer]);

  useEffect(() => {
    if (!vehicle?._id) return undefined;
    function refreshTripMileage(event) {
      const changedVehicleId = event.detail?.vehicleId;
      if (changedVehicleId && String(changedVehicleId) !== String(vehicle._id)) return;
      Promise.all([
        api.listTripsForVehicle(vehicle._id),
        api.getVehicle(vehicle._id),
        api.getVehicleIncomeKm(vehicle._id),
      ]).then(([tripsResponse, vehicleResponse, incomeResponse]) => {
        onVehicleUpdated?.(vehicleResponse.data.vehicle);
        const rows = buildMonthlyTripKmRows(incomeResponse.data.months || []);
        setLatestCumulativeTripKm(rows.length ? rows[rows.length - 1].cumulativeKm : 0);
        setLatestOdometerKm(latestOdometerFromTrips(
          tripsResponse.data.trips || [],
          vehicleResponse.data.vehicle?.lastKnownOdometer
        ));
      }).catch(() => setLatestCumulativeTripKm(null));
    }
    window.addEventListener(VEHICLE_DATA_CHANGED_EVENT, refreshTripMileage);
    window.addEventListener('focus', refreshTripMileage);
    return () => {
      window.removeEventListener(VEHICLE_DATA_CHANGED_EVENT, refreshTripMileage);
      window.removeEventListener('focus', refreshTripMileage);
    };
  }, [vehicle?._id, vehicle?.lastKnownOdometer, onVehicleUpdated]);

  if (!vehicle) return null;

  function updateComponent(index, field, value) {
    setComponents((current) => current.map((component, rowIndex) => (
      rowIndex === index ? { ...component, [field]: value } : component
    )));
  }

  function addComponent(event) {
    event.preventDefault();
    const name = newComponentName.trim();
    if (!name) return;
    if (name.toLowerCase() === 'battery') {
      setError('Battery is not available as a maintenance component.');
      return;
    }
    if (components.some((component) => component.name.trim().toLowerCase() === name.toLowerCase())) {
      setError('That maintenance component is already listed.');
      return;
    }
    setComponents((current) => [...current, {
      name,
      startingOdometerKm: '',
      startingTripKm: '',
      expectedKm: '',
      reminderKm: '',
      isStandard: false,
    }]);
    setNewComponentName('');
    setError('');
    setMessage('');
  }

  function cancelEditing() {
    setComponents(maintenanceRows(vehicle.maintenanceComponents));
    setNewComponentName('');
    setError('');
    setMessage('');
    setIsEditing(false);
  }

  async function saveMaintenance(event) {
    event.preventDefault();
    if (!isEditing) return;
    const names = components.map((component) => component.name.trim().toLowerCase());
    if (names.some((name, index) => !name || names.indexOf(name) !== index)) {
      setError('Each maintenance component must have a unique name.');
      return;
    }
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const response = await api.updateVehicleMaintenance(vehicle._id, components.map((component) => ({
        name: component.name.trim(),
        startingOdometerKm: numberOrNull(component.startingOdometerKm),
        startingTripKm: numberOrNull(component.startingTripKm),
        expectedKm: numberOrNull(component.expectedKm),
        reminderKm: numberOrNull(component.reminderKm),
      })));
      onVehicleUpdated?.(response.data.vehicle);
      notifyVehicleDataChanged(vehicle._id);
      setIsEditing(false);
      setMessage('Vehicle maintenance reminders saved.');
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to save vehicle maintenance reminders.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="card" aria-labelledby="vehicle-maintenance-title">
      <div className="section-detail-header">
        <h3 id="vehicle-maintenance-title" className="section-title section-detail-title">
          Vehicle Maintenance - {vehicle.vehicleNumber}
        </h3>
        <CumulativeTripKmBox latestCumulativeTripKm={latestCumulativeTripKm} />
        {periodControls && <div className="section-detail-periods">{periodControls}</div>}
      </div>
      <p style={{ color: '#666', marginTop: -4 }}>
        Enter the odometer reading when each component was serviced and its expected service interval.
        Starting a trip without an odometer is fine; diesel-fill odometer readings update the vehicle&apos;s
        latest odometer used to calculate Till now KM.
      </p>
      <form onSubmit={saveMaintenance}>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ minWidth: 820 }}>
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col">Starting Odo (KM) / Starting Cumulative Trip KM</th>
                <th scope="col">Till now KM (ODO) / Trip KM</th>
                <th scope="col">Expected KM</th>
                <th scope="col">Reminder KM</th>
              </tr>
            </thead>
            <tbody>
              {components.map((component, index) => {
                const tillNowKm = usedKm(component, latestOdometerKm);
                const tillNowTripKm = tripKmTillNow(component, latestCumulativeTripKm);
                return (
                  <tr key={`${component.name}-${index}`}>
                    <td>
                      {component.isStandard ? component.name : (
                        <input
                          aria-label="Maintenance component name"
                          maxLength={50}
                          readOnly={!isEditing}
                          value={component.name}
                          onChange={(event) => updateComponent(index, 'name', event.target.value)}
                        />
                      )}
                    </td>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <input
                          aria-label={`${component.name} starting odometer`}
                          type="number"
                          min="0"
                          step="1"
                          readOnly={!isEditing}
                          value={component.startingOdometerKm}
                          onChange={(event) => updateComponent(index, 'startingOdometerKm', event.target.value)}
                        />
                        <span aria-hidden="true">/</span>
                        <input
                          aria-label={`${component.name} starting trip KM`}
                          type="number"
                          min="0"
                          step="1"
                          readOnly={!isEditing}
                          value={component.startingTripKm}
                          onChange={(event) => updateComponent(index, 'startingTripKm', event.target.value)}
                        />
                      </div>
                    </td>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <input
                          aria-label={`${component.name} till now KM`}
                          type="number"
                          value={tillNowKm == null ? '' : String(tillNowKm)}
                          readOnly
                          aria-readonly="true"
                          placeholder="Calculated automatically"
                        />
                        <span aria-hidden="true">/</span>
                        <input
                          aria-label={`${component.name} till now trip KM`}
                          type="number"
                          value={tillNowTripKm == null ? '' : String(Math.round(tillNowTripKm))}
                          readOnly
                          aria-readonly="true"
                          placeholder="Calculated automatically"
                        />
                      </div>
                    </td>
                    <td>
                      <input
                        aria-label={`${component.name} expected KM`}
                        type="number"
                        min="0"
                        step="1"
                        readOnly={!isEditing}
                        value={component.expectedKm}
                        onChange={(event) => updateComponent(index, 'expectedKm', event.target.value)}
                      />
                    </td>
                    <td>
                      <input
                        aria-label={`${component.name} reminder KM`}
                        type="number"
                        min="0"
                        step="1"
                        readOnly={!isEditing}
                        value={component.reminderKm}
                        onChange={(event) => updateComponent(index, 'reminderKm', event.target.value)}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div style={{ display: 'flex', alignItems: 'end', gap: 12, flexWrap: 'wrap', marginTop: 16 }}>
          {isEditing && (
            <>
              <div className="field" style={{ minWidth: 220, marginBottom: 0 }}>
                <label htmlFor={`maintenance-component-${vehicle._id}`}>Manual Entry</label>
                <input
                  id={`maintenance-component-${vehicle._id}`}
                  value={newComponentName}
                  maxLength={50}
                  onChange={(event) => setNewComponentName(event.target.value)}
                  placeholder="Enter component name"
                />
              </div>
              <button className="btn secondary" type="button" onClick={addComponent}>
                Add Component
              </button>
              <button className="btn secondary" type="button" onClick={cancelEditing} disabled={saving}>
                Cancel
              </button>
              <button className="btn" type="submit" disabled={saving}>
                {saving ? 'Saving...' : 'Save'}
              </button>
            </>
          )}
          {!isEditing && (
            <button className="btn" type="button" onClick={() => { setMessage(''); setError(''); setIsEditing(true); }}>
              Edit
            </button>
          )}
        </div>
      </form>
      {error && <p className="error-text" role="alert">{error}</p>}
      {message && <p role="status" style={{ color: '#2f855a' }}>{message}</p>}
      {!hideWarrantyAndTyres && (
        <>
          <VehicleWarrantyDetails vehicle={vehicle} onVehicleUpdated={onVehicleUpdated} />
          <h4 style={{ margin: '20px 0 8px', color: 'var(--green-900)' }}>Tyre Details</h4>
          <div>
            <VehicleTyreDetails vehicle={vehicle} onVehicleUpdated={onVehicleUpdated} />
          </div>
        </>
      )}
    </section>
  );
}
