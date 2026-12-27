import React, { useEffect, useState } from 'react';
import { toDateInputValue } from '@kps/shared';
import * as api from '../../api/api';
import { ALL_PERIODS, periodLabelFor } from '../dashboard/SectionReport';
import SearchableVehicleSelect from '../../components/SearchableVehicleSelect';

function warrantyRows(details = [], vehicleId = '') {
  return details.map((detail) => ({
    vehicleId: String(vehicleId),
    name: String(detail.name || '').trim(),
    installationDate: toDateInputValue(detail.installationDate) || '',
    warrantyPeriod: String(detail.warrantyPeriod || ''),
    odometerReading: detail.odometerReading == null ? '' : String(detail.odometerReading),
  }));
}

function numberOrNull(value) {
  return value === '' ? null : Number(value);
}

function warrantyPayload(detail) {
  return {
    name: detail.name.trim(),
    installationDate: detail.installationDate || null,
    warrantyPeriod: detail.warrantyPeriod.trim(),
    odometerReading: numberOrNull(detail.odometerReading),
  };
}

function hasUniqueNames(rows) {
  const names = rows.map((row) => row.name.trim().toLowerCase());
  return !names.some((name, index) => !name || names.indexOf(name) !== index);
}

// Every vehicle in the list, plus the shown vehicle if it is missing from it.
function vehicleOptionsFor(vehicles, vehicle) {
  if (!vehicle) return [];
  const list = vehicles.length ? vehicles : [vehicle];
  return list.some((item) => String(item._id) === String(vehicle._id)) ? list : [...list, vehicle];
}

function allWarrantyRows(options) {
  return options.flatMap((item) => warrantyRows(item.warrantyDetails, item._id));
}

const NO_VEHICLES = [];

// Year always applies; Month applies unless it is "All". Rows with no installation date are hidden when a year is set.
export function warrantyDetailsInPeriod(detail, year, month = ALL_PERIODS) {
  if (!year) return true;
  const key = toDateInputValue(detail.installationDate);
  if (!key) return false;
  return month === ALL_PERIODS ? key.startsWith(`${year}-`) : key.slice(0, 7) === `${year}-${month}`;
}

function rowGridStyle(editing) {
  return {
    display: 'grid',
    gridTemplateColumns: editing ? '1.2fr 1.3fr 1.1fr 1.2fr 1.2fr 140px' : '1.4fr 1.2fr 1.3fr 1.2fr 140px',
    gap: '8px 16px',
    alignItems: 'center',
  };
}

// Collapsible per-vehicle card, styled like the Vehicle Documents groups.
export function WarrantyVehicleGroup({ title, children, defaultExpanded = true }) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  return (
    <section style={{ border: '1px solid #d0d7de', borderRadius: 8, background: '#fff', padding: '12px 16px', marginBottom: 16 }}>
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded((value) => !value)}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          width: '100%',
          margin: 0,
          padding: '0 0 8px',
          border: 'none',
          borderBottom: '2px solid #1f2937',
          background: 'none',
          color: 'inherit',
          font: 'inherit',
          fontSize: 16,
          fontWeight: 700,
          cursor: 'pointer',
          textAlign: 'left',
        }}
      >
        <span>{title}</span>
        <span aria-hidden="true" style={{ transition: 'transform 0.2s', transform: expanded ? 'rotate(0deg)' : 'rotate(-90deg)' }}>
          ▼
        </span>
      </button>
      {expanded && <div style={{ marginTop: 8 }}>{children}</div>}
    </section>
  );
}

export default function VehicleWarrantyDetails({
  vehicle,
  vehicles = NO_VEHICLES,
  onVehicleUpdated,
  periodControls = null,
  vehicleFilter: controlledVehicleFilter,
  onVehicleFilterChange,
  year,
  month = ALL_PERIODS,
}) {
  const vehicleOptions = vehicleOptionsFor(vehicles, vehicle);
  const [details, setDetails] = useState(() => allWarrantyRows(vehicleOptions));
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [localVehicleFilter, setLocalVehicleFilter] = useState('all');
  // The parent can own the filter so the Download buttons export the same selection.
  const vehicleFilter = controlledVehicleFilter ?? localVehicleFilter;
  const setVehicleFilter = onVehicleFilterChange ?? setLocalVehicleFilter;

  useEffect(() => {
    setDetails(allWarrantyRows(vehicleOptionsFor(vehicles, vehicle)));
    setEditing(false);
    setError('');
  }, [vehicles, vehicle]);

  if (!vehicle) return null;

  const shownId = String(vehicle._id);
  // Rows keep their index in `details` so the save logic and labels stay unchanged.
  const visibleRows = details
    .map((detail, index) => ({ detail, index }))
    .filter(({ detail }) => vehicleFilter === 'all' || detail.vehicleId === vehicleFilter)
    // While editing, every row stays visible so new and unsaved rows are not hidden.
    .filter(({ detail }) => editing || warrantyDetailsInPeriod(detail, year, month));
  const selectedVehicleLabel = vehicleFilter === 'all'
    ? 'All vehicles'
    : vehicleOptions.find((item) => String(item._id) === vehicleFilter)?.vehicleNumber || 'All vehicles';
  const visibleGroups = [
    ...vehicleOptions.map((item) => ({ id: String(item._id), title: item.vehicleNumber })),
    { id: '', title: 'Vehicle not selected' },
  ]
    .map((group) => ({ ...group, rows: visibleRows.filter(({ detail }) => detail.vehicleId === group.id) }))
    .filter((group) => group.rows.length > 0);

  function updateDetail(index, field, value) {
    setDetails((current) => current.map((detail, rowIndex) => (
      rowIndex === index ? { ...detail, [field]: value } : detail
    )));
  }

  function addComponent() {
    setDetails((current) => [...current, {
      vehicleId: '',
      name: '',
      installationDate: '',
      warrantyPeriod: '',
      odometerReading: '',
    }]);
    setEditing(true);
    setVehicleFilter('all');
    setError('');
    setMessage('');
  }

  function startEditing() {
    setMessage('');
    setError('');
    setEditing(true);
  }

  // Deleting from view mode opens editing so the removal is saved with Save.
  function deleteDetail(index) {
    setDetails((current) => current.filter((_, rowIndex) => rowIndex !== index));
    setEditing(true);
    setError('');
    setMessage('');
  }

  function cancelEditing() {
    setDetails(allWarrantyRows(vehicleOptions));
    setError('');
    setMessage('');
    setEditing(false);
  }

  async function saveWarranties(event) {
    event.preventDefault();
    if (!editing) return;

    if (details.some((detail) => !detail.vehicleId)) {
      setError('Select a vehicle for each warranty detail.');
      return;
    }

    // Only vehicles whose warranty list changed are written back.
    const changed = vehicleOptions
      .map((item) => {
        const id = String(item._id);
        return { id, vehicle: item, rows: details.filter((detail) => detail.vehicleId === id) };
      })
      .filter((group) => JSON.stringify(group.rows.map(warrantyPayload))
        !== JSON.stringify(warrantyRows(group.vehicle.warrantyDetails, group.id).map(warrantyPayload)));
    const invalid = changed.find((group) => !hasUniqueNames(group.rows));
    if (invalid) {
      setError(`Each warranty detail must have a unique name for ${invalid.vehicle.vehicleNumber}.`);
      return;
    }

    // Other vehicles first, the shown vehicle last.
    const ordered = [
      ...changed.filter((group) => group.id !== shownId),
      ...changed.filter((group) => group.id === shownId),
    ];

    setSaving(true);
    setError('');
    setMessage('');
    try {
      for (const group of ordered) {
        const response = await api.updateVehicleWarranties(group.id, group.rows.map(warrantyPayload));
        onVehicleUpdated?.(response.data.vehicle);
      }
      setEditing(false);
      setMessage('Warranty details saved.');
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to save warranty details.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="card" aria-labelledby="vehicle-warranty-title">
      <div className="section-detail-header">
        <h4 id="vehicle-warranty-title" className="section-title section-detail-title">
          Warranty Details - {selectedVehicleLabel}{year ? ` - ${periodLabelFor(year, month)}` : ''}
        </h4>
        <div className="section-detail-periods section-detail-periods-with-action">
          <button className="btn secondary" type="button" onClick={addComponent}>Add component</button>
          <div className="section-period-field section-period-vehicle">
            <label htmlFor="warranty-vehicle-filter">Vehicle</label>
            <SearchableVehicleSelect
              id="warranty-vehicle-filter"
              vehicles={vehicleOptions}
              value={vehicleFilter === 'all' ? '' : vehicleFilter}
              onChange={(next) => setVehicleFilter(next || 'all')}
              allOptionLabel="All vehicles"
              placeholder="Search vehicle"
            />
          </div>
          {periodControls}
        </div>
      </div>
      {details.length === 0 && !editing ? <p>No warranty details added.</p> : (
        <form onSubmit={saveWarranties}>
          {visibleGroups.length === 0 && <p>No warranty details match the filter.</p>}
          {visibleGroups.map((group) => (
            <WarrantyVehicleGroup key={group.id || 'unassigned'} title={group.title}>
              <div style={{ ...rowGridStyle(editing), padding: '0 0 6px', borderBottom: '1px solid #ccc', fontSize: 13, fontWeight: 600, color: '#555' }}>
                {editing && <span>Vehicle</span>}
                <span>Name</span>
                <span>Installation Date</span>
                <span>Warranty Period (optional)</span>
                <span>Odometer Reading (optional)</span>
                <span>Action</span>
              </div>
              {group.rows.map(({ detail, index }) => (
                <div key={`warranty-${index}`} className={editing ? 'warranty-row' : 'warranty-row warranty-row-view'} style={{ ...rowGridStyle(editing), padding: '10px 0', borderBottom: '1px solid #eee' }}>
                  {editing && (
                    <select
                      aria-label={`Warranty vehicle ${index + 1}`}
                      value={detail.vehicleId}
                      onChange={(event) => updateDetail(index, 'vehicleId', event.target.value)}
                    >
                      <option value="">Select vehicle</option>
                      {vehicleOptions.map((item) => (
                        <option key={item._id} value={String(item._id)}>{item.vehicleNumber}</option>
                      ))}
                    </select>
                  )}
                  <input
                    aria-label={`Warranty name ${index + 1}`}
                    maxLength={50}
                    readOnly={!editing}
                    value={detail.name}
                    onChange={(event) => updateDetail(index, 'name', event.target.value)}
                  />
                  <input
                    aria-label={`Warranty installation date ${index + 1}`}
                    type="date"
                    placeholder="-"
                    readOnly={!editing}
                    value={detail.installationDate}
                    onChange={(event) => updateDetail(index, 'installationDate', event.target.value)}
                  />
                  <input
                    aria-label={`Warranty period ${index + 1}`}
                    maxLength={50}
                    placeholder="-"
                    readOnly={!editing}
                    value={detail.warrantyPeriod}
                    onChange={(event) => updateDetail(index, 'warrantyPeriod', event.target.value)}
                  />
                  <input
                    aria-label={`Warranty odometer reading ${index + 1}`}
                    type="number"
                    min="0"
                    step="1"
                    placeholder="-"
                    readOnly={!editing}
                    value={detail.odometerReading}
                    onChange={(event) => updateDetail(index, 'odometerReading', event.target.value)}
                  />
                  <div className="warranty-row-actions">
                    {!editing && <button className="btn" type="button" onClick={startEditing}>Edit</button>}
                    <button
                      className="btn secondary"
                      type="button"
                      aria-label={`Delete warranty component ${index + 1}`}
                      onClick={() => deleteDetail(index)}
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </WarrantyVehicleGroup>
          ))}
          {editing && (
            <div style={{ display: 'flex', alignItems: 'end', gap: 12, flexWrap: 'wrap', marginTop: 16 }}>
              <button className="btn secondary" type="button" onClick={cancelEditing} disabled={saving}>Cancel</button>
              <button className="btn" type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save'}</button>
            </div>
          )}
        </form>
      )}
      {error && <p className="error-text" role="alert">{error}</p>}
      {message && <p role="status" style={{ color: '#2f855a' }}>{message}</p>}
    </section>
  );
}
