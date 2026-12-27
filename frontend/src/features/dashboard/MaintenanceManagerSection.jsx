import React, { useEffect, useState } from 'react';
import { driverNameInput } from '@kps/shared';
import * as api from '../../api/api';

const EMPTY_MANAGER_FORM = { name: '', password: '', vehicleIds: [] };

export default function MaintenanceManagerSection({ customerId, users, vehicles, setUsers, showForm, onCloseForm }) {
  const [form, setForm] = useState(EMPTY_MANAGER_FORM);
  const [editingId, setEditingId] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  // Opening the add form from the button always starts blank, even after an edit was cancelled mid-way.
  useEffect(() => {
    if (showForm) {
      setEditingId('');
      setForm(EMPTY_MANAGER_FORM);
      setError('');
    }
  }, [showForm]);

  const managers = (users || []).filter((item) => item.role === 'maintenance_manager');
  const vehiclesWithManager = new Set(
    managers
      .filter((manager) => String(manager.id || manager._id) !== editingId)
      .flatMap((manager) => (manager.assignedVehicles || []).map(String))
  );
  const formOpen = showForm || Boolean(editingId);

  function toggleVehicle(vehicleId) {
    setForm((current) => ({
      ...current,
      vehicleIds: current.vehicleIds.includes(vehicleId)
        ? current.vehicleIds.filter((id) => id !== vehicleId)
        : [...current.vehicleIds, vehicleId],
    }));
  }

  function closeForm() {
    setEditingId('');
    setForm(EMPTY_MANAGER_FORM);
    setError('');
    onCloseForm();
  }

  function startEdit(manager) {
    setEditingId(String(manager.id || manager._id));
    setForm({
      name: manager.name,
      password: '',
      vehicleIds: (manager.assignedVehicles || []).map(String),
    });
    setError('');
  }

  async function saveManager(e) {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      if (editingId) {
        const res = await api.updateMaintenanceManager(customerId, editingId, {
          vehicleIds: form.vehicleIds,
          ...(form.password ? { password: form.password } : {}),
        });
        setUsers((current) => current.map((entry) => (
          String(entry.id || entry._id) === editingId ? res.data.user : entry
        )));
      } else {
        const res = await api.createMaintenanceManager(customerId, form);
        setUsers((current) => [...current, res.data.user].sort((a, b) => a.username.localeCompare(b.username)));
      }
      closeForm();
    } catch (err) {
      setError(err.response?.data?.error || (editingId ? 'Failed to update maintenance manager' : 'Failed to add maintenance manager'));
    } finally {
      setSaving(false);
    }
  }

  async function removeManager(manager) {
    if (!window.confirm(`Remove maintenance manager ${manager.name}?`)) return;
    const managerId = String(manager.id || manager._id);
    setError('');
    try {
      await api.deleteMaintenanceManager(customerId, managerId);
      setUsers((current) => current.filter((entry) => String(entry.id || entry._id) !== managerId));
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to remove maintenance manager');
    }
  }

  return (
    <>
      {managers.length > 0 && (
        <div style={{ margin: '0 0 14px' }}>
          <div style={{ fontWeight: 700, marginBottom: 6 }}>Maintenance Managers</div>
          {managers.map((manager) => (
            <div key={manager.id || manager._id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, padding: '4px 0' }}>
              <span>
                {manager.name} ({(manager.assignedVehicles || []).length} vehicle{(manager.assignedVehicles || []).length === 1 ? '' : 's'})
              </span>
              <span style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="btn secondary" onClick={() => startEdit(manager)}>Edit</button>
                <button type="button" className="btn danger" onClick={() => removeManager(manager)}>Remove</button>
              </span>
            </div>
          ))}
        </div>
      )}
      {error && !formOpen && <div className="error-text">{error}</div>}
      {formOpen && (
        <form onSubmit={saveManager} autoComplete="off" className="list-item" style={{ display: 'grid', gap: 10, margin: '0 0 14px' }}>
          <div className="grid-2">
            <input
              value={form.name}
              onChange={(event) => setForm((current) => ({ ...current, name: driverNameInput(event.target.value) }))}
              placeholder="Name"
              aria-label="Maintenance manager name"
              autoComplete="off"
              disabled={Boolean(editingId)}
              required
            />
            <input
              type="password"
              value={form.password}
              onChange={(event) => setForm((current) => ({ ...current, password: event.target.value }))}
              placeholder={editingId ? 'New password (leave blank to keep)' : 'Password'}
              aria-label="Maintenance manager password"
              autoComplete="new-password"
              minLength={6}
              required={!editingId}
            />
          </div>
          <div>
            <div style={{ fontWeight: 600, marginBottom: 6 }}>Assign vehicles</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
              {(vehicles || []).map((vehicle) => {
                const vehicleId = String(vehicle._id);
                const taken = vehiclesWithManager.has(vehicleId);
                return (
                  <label key={vehicleId} style={{ display: 'flex', alignItems: 'center', gap: 4, opacity: taken ? 0.5 : 1 }}>
                    <input
                      type="checkbox"
                      style={{ width: 'auto' }}
                      checked={form.vehicleIds.includes(vehicleId)}
                      disabled={taken}
                      onChange={() => toggleVehicle(vehicleId)}
                    />
                    {vehicle.vehicleNumber}{taken ? ' (assigned)' : ''}
                  </label>
                );
              })}
            </div>
          </div>
          {error && <div className="error-text">{error}</div>}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="btn secondary" onClick={closeForm}>Cancel</button>
            <button type="submit" className="btn" disabled={saving || form.vehicleIds.length === 0}>
              {saving ? 'Saving...' : editingId ? 'Update manager' : 'Save manager'}
            </button>
          </div>
        </form>
      )}
    </>
  );
}
