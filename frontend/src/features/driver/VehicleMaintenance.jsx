import React, { useEffect, useState } from 'react';
import * as api from '../../api/api';
import { buildMonthlyTripKmRows } from '../dashboard/monthlyTripKm';
import VehicleTyreDetails from './VehicleTyreDetails';
import VehicleWarrantyDetails from './VehicleWarrantyDetails';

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

// An empty starting trip KM counts as 0, so the whole cumulative total applies.
function tripKmTillNow(component, latestCumulativeTripKm) {
  if (latestCumulativeTripKm == null) return null;
  const startingTripKm = component.startingTripKm === '' ? 0 : Number(component.startingTripKm);
  const usage = Number(latestCumulativeTripKm) - startingTripKm;
  return Number.isFinite(usage) && usage >= 0 ? usage : null;
}

const HISTORY_LABELS = {
  profile: 'Vehicle profile',
  document_reminders: 'Reminder / expiry dates',
  maintenance: 'Vehicle maintenance',
  warranty: 'Warranty details / major work',
  tyres: 'Tyre details',
};

function VehicleHistoryPanel({ vehicle }) {
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    api.listVehicleHistory(vehicle._id)
      .then((response) => {
        if (active) setHistory(response.data.history || []);
      })
      .catch((err) => {
        if (active) setError(err.response?.data?.error || 'Failed to load vehicle history.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [vehicle._id, vehicle.updatedAt]);

  return (
    <section aria-labelledby={`vehicle-history-title-${vehicle._id}`} style={{ marginTop: 24 }}>
      <h4 id={`vehicle-history-title-${vehicle._id}`} style={{ color: 'var(--green-900)' }}>
        Vehicle Change History
      </h4>
      <p style={{ color: '#666' }}>Changes are retained for up to 20 years or until this vehicle is deleted.</p>
      {loading && <p>Loading vehicle history...</p>}
      {error && <p className="error-text" role="alert">{error}</p>}
      {!loading && !error && history.length === 0 && <p>No changes recorded yet.</p>}
      {!loading && !error && history.map((entry) => (
        <details key={entry._id} style={{ marginBottom: 8 }}>
          <summary>
            {new Date(entry.eventDate).toLocaleString()} - {HISTORY_LABELS[entry.category] || entry.category}
            {entry.changedBy?.name ? ` - ${entry.changedBy.name}` : ''}
          </summary>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 12 }}>
            <div>
              <h5>Before</h5>
              <pre style={{ overflowX: 'auto', whiteSpace: 'pre-wrap' }}>
                {JSON.stringify(entry.before, null, 2)}
              </pre>
            </div>
            <div>
              <h5>After</h5>
              <pre style={{ overflowX: 'auto', whiteSpace: 'pre-wrap' }}>
                {JSON.stringify(entry.after, null, 2)}
              </pre>
            </div>
          </div>
        </details>
      ))}
    </section>
  );
}

export default function VehicleMaintenance({ vehicle, onVehicleUpdated, hideWarrantyAndTyres = false }) {
  const [components, setComponents] = useState(() => maintenanceRows(vehicle?.maintenanceComponents));
  const [newComponentName, setNewComponentName] = useState('');
  const [isEditing, setIsEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [latestCumulativeTripKm, setLatestCumulativeTripKm] = useState(null);

  useEffect(() => {
    setComponents(maintenanceRows(vehicle?.maintenanceComponents));
    setIsEditing(false);
    setNewComponentName('');
    setError('');
  }, [vehicle?._id, vehicle?.maintenanceComponents]);

  useEffect(() => {
    if (!vehicle?._id) {
      setLatestCumulativeTripKm(null);
      return undefined;
    }
    let cancelled = false;
    api.listTripsForVehicle(vehicle._id)
      .then((res) => {
        if (cancelled) return;
        const rows = buildMonthlyTripKmRows(res.data.trips || []);
        setLatestCumulativeTripKm(rows.length ? rows[rows.length - 1].cumulativeKm : 0);
      })
      .catch(() => {
        if (!cancelled) setLatestCumulativeTripKm(null);
      });
    return () => {
      cancelled = true;
    };
  }, [vehicle?._id]);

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
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 8 }}>
        <h3 id="vehicle-maintenance-title" className="section-title" style={{ margin: 0 }}>
          Vehicle Maintenance - {vehicle.vehicleNumber}
        </h3>
        <div
          aria-label="Latest cumulative trip KM"
          style={{
            border: '1px solid #d0d7de',
            borderRadius: 6,
            background: '#f8fafc',
            padding: '6px 16px',
            textAlign: 'center',
            minWidth: 160,
          }}
        >
          <div style={{ fontSize: 12, color: '#64748b' }}>Cumulative Trip KM</div>
          <div style={{ fontSize: 16, fontWeight: 700, color: '#0f172a' }}>
            {latestCumulativeTripKm == null ? '—' : `${Math.round(latestCumulativeTripKm)} km`}
          </div>
        </div>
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
                const tillNowKm = usedKm(component, vehicle.lastKnownOdometer);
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
                          placeholder="0"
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
      <VehicleHistoryPanel vehicle={vehicle} />
    </section>
  );
}
