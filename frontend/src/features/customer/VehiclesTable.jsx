import React, { useState } from 'react';
import { VEHICLE_CORPORATIONS } from '@kps/shared';
import * as api from '../../api/api';

const EMPTY_VEHICLE_FORM = { vehicleNumber: '', corporation: '' };

function CorporationSelect({ value, onChange, required, ariaLabel }) {
  return (
    <select value={value || ''} onChange={(e) => onChange(e.target.value)} required={required} aria-label={ariaLabel}>
      <option value="">Select corporation...</option>
      {VEHICLE_CORPORATIONS.map((corporation) => (
        <option key={corporation} value={corporation}>{corporation}</option>
      ))}
    </select>
  );
}

export default function VehiclesTable({
  customerId,
  customers = [],
  data,
  setData,
  user,
  vehicleExpenses = [],
  loading = false,
  managementEnabled = true,
}) {
  const [vehicleForm, setVehicleForm] = useState(EMPTY_VEHICLE_FORM);
  const [addVehicleCustomerId, setAddVehicleCustomerId] = useState('');
  const [vehicleError, setVehicleError] = useState('');
  const [vehicleSaving, setVehicleSaving] = useState(false);
  const [vehicleEditError, setVehicleEditError] = useState('');
  const [selectedVehicles, setSelectedVehicles] = useState([]);
  const [vehicleBulkEditMode, setVehicleBulkEditMode] = useState(false);
  const [vehicleDrafts, setVehicleDrafts] = useState({});
  const [vehicleBulkSaving, setVehicleBulkSaving] = useState(false);

  async function addVehicle(e) {
    e.preventDefault();
    setVehicleError('');
    const targetCustomerId = customerId || addVehicleCustomerId;
    if (!targetCustomerId) {
      setVehicleError('Select a customer before adding a vehicle.');
      return;
    }
    setVehicleSaving(true);
    try {
      const res = await api.addVehicleToCustomer(targetCustomerId, { vehicleNumber: vehicleForm.vehicleNumber, corporation: vehicleForm.corporation });
      const customerName = customers.find((customer) => String(customer._id) === String(targetCustomerId))?.companyName;
      const addedVehicle = { ...res.data.vehicle, customerName: res.data.vehicle.customerName || customerName };
      setData((current) => ({ ...current, vehicles: [...current.vehicles, addedVehicle].sort((a, b) => a.vehicleNumber.localeCompare(b.vehicleNumber)) }));
      setVehicleForm(EMPTY_VEHICLE_FORM);
    } catch (err) {
      setVehicleError(err.response?.data?.error || 'Failed to add vehicle');
    } finally {
      setVehicleSaving(false);
    }
  }

  function editSelectedVehicles() {
    if (!selectedVehicles.length) return;
    setVehicleDrafts(Object.fromEntries(
      data.vehicles
        .filter((vehicle) => selectedVehicles.includes(vehicle._id))
        .map((vehicle) => [vehicle._id, {
          vehicleNumber: vehicle.vehicleNumber || '',
          corporation: vehicle.corporation || '',
          engineNumber: vehicle.engineNumber || '',
          chassisNumber: vehicle.chassisNumber || '',
        }])
    ));
    setVehicleBulkEditMode(true);
  }

  async function saveSelectedVehicles() {
    if (!selectedVehicles.length) return;
    const isSuperAdmin = user?.role === 'super_admin';
    const missingCorporation = isSuperAdmin && selectedVehicles.find((vehicleId) => !vehicleDrafts[vehicleId]?.corporation);
    if (missingCorporation) {
      setVehicleEditError('Select a corporation for every selected vehicle.');
      return;
    }
    setVehicleBulkSaving(true);
    setVehicleEditError('');
    try {
      const updatedVehicles = await Promise.all(selectedVehicles.map(async (vehicleId) => {
        const draft = vehicleDrafts[vehicleId];
        // Customer admins may only maintain engine and chassis numbers.
        const payload = isSuperAdmin
          ? { vehicleNumber: draft.vehicleNumber, corporation: draft.corporation, engineNumber: draft.engineNumber, chassisNumber: draft.chassisNumber }
          : { engineNumber: draft.engineNumber, chassisNumber: draft.chassisNumber };
        const res = await api.updateVehicle(vehicleId, payload);
        return res.data.vehicle;
      }));
      const updatedById = Object.fromEntries(updatedVehicles.map((vehicle) => [vehicle._id, vehicle]));
      setData((current) => ({
        ...current,
        vehicles: current.vehicles
          .map((vehicle) => updatedById[vehicle._id] || vehicle)
          .sort((a, b) => a.vehicleNumber.localeCompare(b.vehicleNumber)),
      }));
      setSelectedVehicles([]);
      setVehicleDrafts({});
      setVehicleBulkEditMode(false);
    } catch (err) {
      setVehicleEditError(err.response?.data?.error || 'Failed to save vehicle changes');
    } finally {
      setVehicleBulkSaving(false);
    }
  }

  async function deleteSelectedVehicles() {
    if (!selectedVehicles.length) return;
    if (!window.confirm(`Delete ${selectedVehicles.length} selected vehicle(s) and their trip records?`)) return;
    setVehicleEditError('');
    setVehicleBulkSaving(true);
    try {
      await Promise.all(selectedVehicles.map((vehicleId) => api.deleteVehicle(vehicleId)));
      setData((current) => ({
        ...current,
        vehicles: current.vehicles.filter((vehicle) => !selectedVehicles.includes(vehicle._id)),
      }));
      setSelectedVehicles([]);
      setVehicleDrafts({});
      setVehicleBulkEditMode(false);
    } catch (err) {
      setVehicleEditError(err.response?.data?.error || 'Failed to delete selected vehicles');
    } finally {
      setVehicleBulkSaving(false);
    }
  }

  const currentYear = new Date().getFullYear();
  const yearExpenseByVehicle = vehicleExpenses.reduce((acc, expense) => {
    if (new Date(expense.date).getFullYear() !== currentYear) return acc;
    const vehicleId = String(expense.vehicle?._id || expense.vehicle || '');
    acc[vehicleId] = (acc[vehicleId] || 0) + (Number(expense.amount) || 0);
    return acc;
  }, {});

  return (
    <>
      {managementEnabled && user?.role === 'super_admin' && (
        <div className="card" style={{ marginTop: 24 }}>
          <h3 className="section-title" style={{ marginTop: 0 }}>Add Vehicle</h3>
          <form onSubmit={addVehicle} style={{ display: 'flex', alignItems: 'end', gap: 12, flexWrap: 'wrap' }}>
            {!customerId && (
              <div className="field" style={{ flex: 1, minWidth: 220, marginBottom: 0 }}>
                <label>Customer</label>
                <select
                  aria-label="Customer for new vehicle"
                  value={addVehicleCustomerId}
                  onChange={(e) => setAddVehicleCustomerId(e.target.value)}
                  required
                >
                  <option value="">Select customer...</option>
                  {customers.map((customer) => (
                    <option key={customer._id} value={customer._id}>{customer.companyName}</option>
                  ))}
                </select>
              </div>
            )}
            <div className="field" style={{ flex: 1, minWidth: 220, marginBottom: 0 }}>
              <label>Vehicle Number</label>
              <input
                value={vehicleForm.vehicleNumber}
                onChange={(e) => setVehicleForm({ ...vehicleForm, vehicleNumber: e.target.value.toUpperCase() })}
                pattern="[A-Za-z]{2}.*"
                title="Vehicle number must start with 2 letters"
                required
              />
            </div>
            <div className="field" style={{ flex: 1, minWidth: 180, marginBottom: 0 }}>
              <label>Corporation</label>
              <CorporationSelect
                value={vehicleForm.corporation}
                onChange={(corporation) => setVehicleForm({ ...vehicleForm, corporation })}
                required
                ariaLabel="Corporation"
              />
            </div>
            <button className="btn" disabled={vehicleSaving} style={{ marginBottom: 0 }}>
              {vehicleSaving ? 'Adding...' : 'Add Vehicle'}
            </button>
          </form>
          {vehicleError && <div className="error-text" style={{ marginTop: 12 }}>{vehicleError}</div>}
        </div>
      )}

      <h3 className="section-title" style={{ marginTop: 24 }}>
        Vehicle Number | Corporation{user?.role === 'super_admin' && !customerId ? ' | Customer' : ''} | Driver Name
      </h3>
      {loading && <p>Loading vehicles...</p>}
      {!loading && !data && <p>Loading customer details...</p>}
      {!loading && data?.vehicles.length === 0 && <p>No vehicles found.</p>}
      <div style={{ maxHeight: 300, overflowY: 'auto' }}>
        {!loading && data?.vehicles.map((vehicle) => {
          const vehicleCustomerId = String(vehicle.customer?._id || vehicle.customer || '');
          const customerName = vehicle.customerName
            || vehicle.customer?.companyName
            || customers.find((customer) => String(customer._id) === vehicleCustomerId)?.companyName;
          return (
            <div key={vehicle._id} className="list-item" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
              {managementEnabled && (
                <input
                  type="checkbox"
                  checked={selectedVehicles.includes(vehicle._id)}
                  onChange={() => setSelectedVehicles((current) => (
                    current.includes(vehicle._id)
                      ? current.filter((id) => id !== vehicle._id)
                      : [...current, vehicle._id]
                  ))}
                  aria-label={`Select ${vehicle.vehicleNumber}`}
                  style={{ width: 'auto' }}
                />
              )}
              {vehicleBulkEditMode && selectedVehicles.includes(vehicle._id) ? (
                <div style={{ display: 'flex', flex: 1, gap: 8, flexWrap: 'wrap' }}>
                  {user?.role === 'super_admin' && (
                    <>
                      <input
                        value={vehicleDrafts[vehicle._id]?.vehicleNumber || ''}
                        onChange={(e) => setVehicleDrafts((current) => ({ ...current, [vehicle._id]: { ...current[vehicle._id], vehicleNumber: e.target.value.toUpperCase() } }))}
                        placeholder="Vehicle number"
                        pattern="[A-Za-z]{2}.*"
                        title="Vehicle number must start with 2 letters"
                        required
                        style={{ flex: 2, minWidth: 160 }}
                      />
                      <div style={{ flex: 1, minWidth: 160 }}>
                        <CorporationSelect
                          value={vehicleDrafts[vehicle._id]?.corporation}
                          onChange={(corporation) => setVehicleDrafts((current) => ({ ...current, [vehicle._id]: { ...current[vehicle._id], corporation } }))}
                          ariaLabel={`Corporation for ${vehicle.vehicleNumber}`}
                        />
                      </div>
                    </>
                  )}
                  <input
                    value={vehicleDrafts[vehicle._id]?.engineNumber || ''}
                    onChange={(e) => setVehicleDrafts((current) => ({ ...current, [vehicle._id]: { ...current[vehicle._id], engineNumber: e.target.value.toUpperCase() } }))}
                    placeholder="Engine No. (optional)"
                    maxLength={50}
                    aria-label={`Engine number for ${vehicle.vehicleNumber}`}
                    style={{ flex: 1, minWidth: 160 }}
                  />
                  <input
                    value={vehicleDrafts[vehicle._id]?.chassisNumber || ''}
                    onChange={(e) => setVehicleDrafts((current) => ({ ...current, [vehicle._id]: { ...current[vehicle._id], chassisNumber: e.target.value.toUpperCase() } }))}
                    placeholder="Chassis No. (optional)"
                    maxLength={50}
                    aria-label={`Chassis number for ${vehicle.vehicleNumber}`}
                    style={{ flex: 1, minWidth: 160 }}
                  />
                </div>
              ) : (
                <div style={{ flex: 1, color: 'inherit' }}>
                  <strong>
                    {vehicle.vehicleNumber} | {vehicle.corporation || 'No corporation'}
                    {user?.role === 'super_admin' && ` | ${customerName || 'No customer'}`}
                    {` | ${vehicle.driverName || 'Not assigned'}`}
                  </strong>
                  {managementEnabled && (
                    <div style={{ fontSize: 12, color: '#666' }}>
                      Expenses {currentYear}: Rs {Math.round(yearExpenseByVehicle[String(vehicle._id)] || 0).toLocaleString('en-IN')}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
      {vehicleEditError && <div className="error-text" style={{ marginTop: 12 }}>{vehicleEditError}</div>}
      {managementEnabled && ['super_admin', 'customer_admin'].includes(user?.role) && (
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, flexWrap: 'wrap', marginTop: 14 }}>
          {['super_admin', 'customer_admin'].includes(user?.role) && (
            <button type="button" className="btn secondary" disabled={!selectedVehicles.length} onClick={editSelectedVehicles}>
              Edit selected
            </button>
          )}
          <button type="button" className="btn danger" disabled={!selectedVehicles.length || vehicleBulkSaving} onClick={deleteSelectedVehicles}>
            Delete selected
          </button>
          {['super_admin', 'customer_admin'].includes(user?.role) && (
            <button type="button" className="btn" disabled={!vehicleBulkEditMode || vehicleBulkSaving} onClick={saveSelectedVehicles}>
              {vehicleBulkSaving ? 'Saving...' : 'Save changes'}
            </button>
          )}
        </div>
      )}
    </>
  );
}
