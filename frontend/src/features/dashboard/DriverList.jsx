import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { currentMonth, EMPTY_DRIVER_FORM } from '@kps/shared';
import * as api from '../../api/api';
import SearchableVehicleSelect from '../../components/SearchableVehicleSelect';
import AddDriverForm from './AddDriverForm';
import DriverEditForm from './DriverEditForm';
import DashboardDisclosure from './DashboardDisclosure';
import MaintenanceManagerSection from './MaintenanceManagerSection';

export default function DriverList({ user, vehicles, setVehicles, customerData, setCustomerData, driverUsers, embedded = false, activeMonth: activeMonthProp, setActiveMonth: setActiveMonthProp, footer = null }) {
  const [driverForm, setDriverForm] = useState(EMPTY_DRIVER_FORM);
  const [driverError, setDriverError] = useState('');
  const [driverSaving, setDriverSaving] = useState(false);
  const [driverEditId, setDriverEditId] = useState('');
  const [driverEditForm, setDriverEditForm] = useState(EMPTY_DRIVER_FORM);
  const [driverEditError, setDriverEditError] = useState('');
  const [driverEditSaving, setDriverEditSaving] = useState(false);
  const [selectedDrivers, setSelectedDrivers] = useState([]);
  const [showAddDriverForm, setShowAddDriverForm] = useState(false);
  const [showMaintenanceManagerForm, setShowMaintenanceManagerForm] = useState(false);
  const [reactivatingId, setReactivatingId] = useState('');
  const [localActiveMonth, setLocalActiveMonth] = useState(currentMonth);
  const activeMonth = activeMonthProp ?? localActiveMonth;
  const setActiveMonth = setActiveMonthProp ?? setLocalActiveMonth;
  const [selectedVehicleId, setSelectedVehicleId] = useState('');

  async function addDriver(e) {
    e.preventDefault();
    if (!user?.customer) return;

    setDriverError('');
    setDriverSaving(true);
    try {
      const { temporaryDriverRequired, temporaryDriverName, temporaryDriverJoiningDate, temporaryDriverReturningDate, ...rest } = driverForm;
      const res = await api.createVehicleUser(user.customer, {
        ...rest,
        temporaryDriver: {
          required: temporaryDriverRequired,
          name: temporaryDriverName,
          joiningDate: temporaryDriverJoiningDate || undefined,
          returningDate: temporaryDriverReturningDate || undefined,
        },
      });
      setVehicles((current) => current.map((vehicle) => (
        String(vehicle._id) === String(res.data.user.vehicle)
          ? { ...vehicle, driverName: res.data.user.name, driverMobile: res.data.user.mobileNumber }
          : vehicle
      )));
      setCustomerData((current) => {
        if (!current) return current;
        return {
          ...current,
          users: [...current.users, res.data.user].sort((a, b) => (a.username || '').localeCompare(b.username || '')),
          vehicles: current.vehicles.map((vehicle) => (
            String(vehicle._id) === String(res.data.user.vehicle)
              ? { ...vehicle, driverName: res.data.user.displayName || res.data.user.name, driverMobile: res.data.user.mobileNumber }
              : vehicle
          )),
        };
      });
      setDriverForm({ name: '', mobileNumber: '', joiningDate: '', resigningDate: '', username: '', password: '', vehicleId: '', basicSalary: '', kmCharges: '', minKmCharges: '', temporaryDriverRequired: false, temporaryDriverName: '', temporaryDriverJoiningDate: '', temporaryDriverReturningDate: '' });
      setShowAddDriverForm(false);
    } catch (err) {
      setDriverError(err.response?.data?.error || 'Failed to add driver');
    } finally {
      setDriverSaving(false);
    }
  }

  async function saveDriverEdit(event) {
    event?.preventDefault();
    if (!user?.customer || !driverEditId) return;

    setDriverEditError('');
    setDriverEditSaving(true);
    try {
      const { temporaryDriverRequired, temporaryDriverName, temporaryDriverJoiningDate, temporaryDriverReturningDate } = driverEditForm;
      const res = await api.updateVehicleUser(user.customer, driverEditId, {
        name: driverEditForm.name,
        mobileNumber: driverEditForm.mobileNumber,
        joiningDate: driverEditForm.joiningDate || null,
        resigningDate: driverEditForm.resigningDate || null,
        username: driverEditForm.username,
        password: driverEditForm.password || undefined,
        vehicleId: driverEditForm.vehicleId || '',
        basicSalary: Number(driverEditForm.basicSalary || 0),
        kmCharges: Number(driverEditForm.kmCharges || 0),
        minKmCharges: Number(driverEditForm.minKmCharges || 0),
        engineNumber: driverEditForm.engineNumber || '',
        chassisNumber: driverEditForm.chassisNumber || '',
        temporaryDriver: {
          required: temporaryDriverRequired,
          name: temporaryDriverName,
          joiningDate: temporaryDriverJoiningDate || undefined,
          returningDate: temporaryDriverReturningDate || undefined,
        },
      });

      setVehicleIdAndDriverState(res.data.user);
      setCustomerData((current) => {
        if (!current) return current;
        return {
          ...current,
          users: current.users.map((userEntry) => (
            String(userEntry._id) === String(res.data.user.id || res.data.user._id) ? res.data.user : userEntry
          )),
          vehicles: current.vehicles.map((vehicle) => {
            if (String(vehicle._id) === String(res.data.user.vehicle)) {
              return { ...vehicle, driverName: res.data.user.displayName || res.data.user.name, driverMobile: res.data.user.mobileNumber };
            }
            if (String(vehicle.driverName || '') === String(res.data.user.name) && String(vehicle.driverMobile || '') === String(res.data.user.mobileNumber)) {
              return { ...vehicle, driverName: res.data.user.displayName || res.data.user.name, driverMobile: res.data.user.mobileNumber };
            }
            return vehicle;
          }),
        };
      });
      setDriverEditId('');
      setSelectedDrivers([]);
      setDriverEditForm({ name: '', mobileNumber: '', joiningDate: '', resigningDate: '', username: '', password: '', vehicleId: '', basicSalary: '', kmCharges: '', minKmCharges: '', temporaryDriverRequired: false, temporaryDriverName: '', temporaryDriverJoiningDate: '', temporaryDriverReturningDate: '' });
    } catch (err) {
      setDriverEditError(err.response?.data?.error || 'Failed to update driver');
    } finally {
      setDriverEditSaving(false);
    }
  }

  function setVehicleIdAndDriverState(updatedUser) {
    setVehicles((current) => current.map((vehicle) => {
      if (String(vehicle._id) === String(updatedUser.vehicle)) {
        return { ...vehicle, driverName: updatedUser.displayName || updatedUser.name, driverMobile: updatedUser.mobileNumber };
      }
      if (String(vehicle.driverName || '') === String(updatedUser.name) && String(vehicle.driverMobile || '') === String(updatedUser.mobileNumber)) {
        return { ...vehicle, driverName: updatedUser.displayName || updatedUser.name, driverMobile: updatedUser.mobileNumber };
      }
      return vehicle;
    }));
  }

  function editSelectedDriver() {
    if (selectedDrivers.length !== 1) return;
    const driver = driverUsers.find((entry) => String(entry.id || entry._id) === selectedDrivers[0]);
    if (!driver) return;

    setDriverEditId(driver.id || driver._id);
    setDriverEditForm({
      name: driver.name || '',
      mobileNumber: driver.mobileNumber || '',
      joiningDate: driver.joiningDate ? new Date(driver.joiningDate).toISOString().slice(0, 10) : '',
      resigningDate: driver.resigningDate ? new Date(driver.resigningDate).toISOString().slice(0, 10) : '',
      username: driver.username || '',
      password: '',
      vehicleId: String(driver.vehicle || ''),
      engineNumber: driver.engineNumber || '',
      chassisNumber: driver.chassisNumber || '',
      basicSalary: String(driver.basicSalary ?? 0),
      kmCharges: String(driver.kmCharges ?? 0),
      minKmCharges: String(driver.minKmCharges ?? 0),
      temporaryDriverRequired: Boolean(driver.temporaryDriver?.required),
      temporaryDriverName: driver.temporaryDriver?.name || '',
      temporaryDriverJoiningDate: driver.temporaryDriver?.joiningDate ? new Date(driver.temporaryDriver.joiningDate).toISOString().slice(0, 10) : '',
      temporaryDriverReturningDate: driver.temporaryDriver?.returningDate ? new Date(driver.temporaryDriver.returningDate).toISOString().slice(0, 10) : '',
    });
    setDriverEditError('');
  }

  async function deleteSelectedDriver() {
    if (selectedDrivers.length !== 1) return;
    const driver = driverUsers.find((entry) => String(entry.id || entry._id) === selectedDrivers[0]);
    if (!driver) return;
    await removeDriver(driver);
    setSelectedDrivers([]);
  }

  async function removeDriver(driver) {
    if (!user?.customer || !window.confirm(`Delete driver ${driver.name || driver.username}?`)) return;

    setDriverEditError('');
    try {
      await api.deleteVehicleUser(user.customer, driver.id || driver._id);
      setVehicles((current) => current.map((vehicle) => (
        String(vehicle._id) === String(driver.vehicle)
          ? { ...vehicle, driverName: null, driverMobile: null }
          : vehicle
      )));
      setCustomerData((current) => {
        if (!current) return current;
        return {
          ...current,
          users: current.users.filter((item) => String(item.id || item._id) !== String(driver.id || driver._id)),
          vehicles: current.vehicles.map((vehicle) => (
            String(vehicle._id) === String(driver.vehicle)
              ? { ...vehicle, driverName: null, driverMobile: null }
              : vehicle
          )),
        };
      });
    } catch (err) {
      setDriverEditError(err.response?.data?.error || 'Failed to delete driver');
    }
  }

  async function reactivateDriver(driver) {
    if (!user?.customer) return;
    setDriverEditError('');
    setReactivatingId(String(driver.id || driver._id));
    try {
      const res = await api.updateVehicleUser(user.customer, driver.id || driver._id, { isActive: true });
      setVehicleIdAndDriverState(res.data.user);
      setCustomerData((current) => {
        if (!current) return current;
        return {
          ...current,
          users: current.users.map((userEntry) => (
            String(userEntry._id || userEntry.id) === String(res.data.user.id || res.data.user._id) ? res.data.user : userEntry
          )),
        };
      });
    } catch (err) {
      setDriverEditError(err.response?.data?.error || 'Failed to reactivate driver');
    } finally {
      setReactivatingId('');
    }
  }

  const customerVehicles = customerData?.vehicles || vehicles;
  const visibleCustomerVehicles = selectedVehicleId
    ? customerVehicles.filter((vehicle) => String(vehicle._id) === selectedVehicleId)
    : customerVehicles;
  const monthStart = new Date(`${activeMonth}-01T00:00:00.000Z`);
  const monthEnd = new Date(Date.UTC(monthStart.getUTCFullYear(), monthStart.getUTCMonth() + 1, 0, 23, 59, 59, 999));
  const activeMonthDrivers = driverUsers.filter((driver) => {
    const joiningDate = driver.joiningDate ? new Date(driver.joiningDate) : null;
    const resigningDate = driver.resigningDate ? new Date(driver.resigningDate) : null;
    if (
      (joiningDate && Number.isNaN(joiningDate.getTime())) ||
      (resigningDate && Number.isNaN(resigningDate.getTime()))
    ) return false;

    return (!joiningDate || joiningDate <= monthEnd) && (!resigningDate || resigningDate >= monthStart);
  });
  // One row per driver: vehicles can carry several drivers (one per date range) and drivers
  // can exist without a vehicle, so every driver is listed either under a vehicle or at the end.
  const vehicleIds = new Set(customerVehicles.map((vehicle) => String(vehicle._id)));
  const driversForVehicle = (vehicleId) => activeMonthDrivers
    .filter((entry) => String(entry.vehicle) === String(vehicleId))
    .sort((a, b) => new Date(a.joiningDate || 0) - new Date(b.joiningDate || 0));
  const unassignedDrivers = activeMonthDrivers.filter((entry) => !entry.vehicle || !vehicleIds.has(String(entry.vehicle)));
  const formatJoiningDate = (driver) => (
    driver.joiningDate ? new Date(driver.joiningDate).toLocaleDateString('en-IN') : 'Joining date not set'
  );
  const toggleDriver = (driver) => {
    const driverId = String(driver.id || driver._id);
    setSelectedDrivers((current) => (
      current.includes(driverId) ? current.filter((id) => id !== driverId) : [...current, driverId]
    ));
  };
  const renderDriverCell = (driver) => (
    <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 8, whiteSpace: 'nowrap' }}>
      <Link to={`/drivers/${user.customer}/${driver.id || driver._id}`} style={{ color: 'var(--green-900)', fontSize: 14, fontWeight: 700 }}>
        {driver.displayName || driver.name || 'Unnamed driver'}
      </Link>
      {driver.isActive === false ? (
        <>
          <span style={{ marginLeft: 6, fontSize: 11, color: '#a33' }}>(inactive)</span>
          <button
            type="button"
            className="salary-archive-link"
            style={{ marginLeft: 8, fontSize: 11 }}
            disabled={reactivatingId === String(driver.id || driver._id)}
            onClick={() => reactivateDriver(driver)}
          >
            {reactivatingId === String(driver.id || driver._id) ? 'Reactivating...' : 'Reactivate'}
          </button>
        </>
      ) : null}
      <span className="driver-list-driver-details" style={{ fontSize: 12, color: '#666' }}>
        {driver.mobileNumber || 'No phone'} (Joining Date: {formatJoiningDate(driver)})
      </span>
    </div>
  );

  return (
    <DashboardDisclosure
      title="Vehicle & Driver List"
      iconSrc="/dashboard-icons/vehicle_driver_list.png"
      className={embedded ? '' : 'card customer-admin-driver-list'}
      style={embedded ? undefined : { marginTop: 24 }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'end', gap: 12, flexWrap: 'wrap', marginBottom: 12 }}>
        {customerVehicles.length > 0 && (
          <div className="field" style={{ width: 'min(100%, 320px)', marginBottom: 0 }}>
            <label htmlFor="driver-list-vehicle-filter">Select Vehicle</label>
            <SearchableVehicleSelect
              id="driver-list-vehicle-filter"
              vehicles={customerVehicles}
              value={selectedVehicleId}
              onChange={(vehicleId) => {
                setSelectedVehicleId(vehicleId);
                setSelectedDrivers([]);
                setDriverEditId('');
              }}
              allOptionLabel="All vehicles"
            />
          </div>
        )}
        <input
          aria-label="Active drivers month"
          type="month"
          value={activeMonth}
          max={currentMonth()}
          onChange={(event) => {
            if (!event.target.value) return;
            setActiveMonth(event.target.value);
            setSelectedDrivers([]);
            setDriverEditId('');
          }}
          style={{ maxWidth: 170 }}
        />
      </div>
      <div style={{ display: 'grid', gap: 10, marginBottom: 20 }}>
        {customerVehicles.length === 0 && unassignedDrivers.length === 0 ? (
          <p>No vehicles or drivers found.</p>
        ) : (
          <>
          {visibleCustomerVehicles.map((vehicle) => {
            const drivers = driversForVehicle(vehicle._id);
            const rows = drivers.length ? drivers : [null];
            return rows.map((driver, index) => (
            <div key={`${vehicle._id}-${driver ? (driver.id || driver._id) : 'none'}`} className="list-item" style={{ display: 'grid', gridTemplateColumns: 'auto minmax(0, 1fr) minmax(0, 1fr)', alignItems: 'center', gap: 16 }}>
              <input
                type="checkbox"
                checked={driver ? selectedDrivers.includes(String(driver.id || driver._id)) : false}
                onChange={() => { if (driver) toggleDriver(driver); }}
                disabled={!driver}
                aria-label={driver ? `Select ${driver.name || driver.username}` : 'Unassigned vehicle'}
                style={{ width: 'auto' }}
              />
              <div>
                <strong style={{ fontSize: 14 }}>
                  {vehicle.vehicleNumber}, {vehicle.corporation || 'No corporation'}
                  {(driver?.engineNumber || vehicle.engineNumber || driver?.chassisNumber || vehicle.chassisNumber) ? ` (Engine: ${driver?.engineNumber || vehicle.engineNumber || '-'}, Chassis: ${driver?.chassisNumber || vehicle.chassisNumber || '-'})` : ''}
                </strong>
              </div>
              <div style={{ textAlign: 'right' }}>
                {driver ? renderDriverCell(driver) : <span style={{ color: '#666' }}>Unassigned vehicle</span>}
              </div>
            </div>
            ));
          })}
          {!selectedVehicleId && unassignedDrivers.map((driver) => (
            <div key={`unassigned-${driver.id || driver._id}`} className="list-item" style={{ display: 'grid', gridTemplateColumns: 'auto minmax(0, 1fr) minmax(0, 1fr)', alignItems: 'center', gap: 16 }}>
              <input
                type="checkbox"
                checked={selectedDrivers.includes(String(driver.id || driver._id))}
                onChange={() => toggleDriver(driver)}
                aria-label={`Select ${driver.name || driver.username}`}
                style={{ width: 'auto' }}
              />
              <div>
                <strong style={{ color: '#666' }}>No vehicle</strong>
              </div>
              <div style={{ textAlign: 'right' }}>
                {renderDriverCell(driver)}
              </div>
            </div>
          ))}
          </>
        )}
      </div>

      {driverEditError && !driverEditId && <div className="error-text" style={{ marginBottom: 12 }}>{driverEditError}</div>}

      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginBottom: 16 }}>
        <button type="button" className="btn" onClick={() => setShowAddDriverForm(true)}>
          Add Driver
        </button>
        <button type="button" className="btn secondary" disabled={selectedDrivers.length !== 1} onClick={editSelectedDriver}>
          Edit
        </button>
        <button type="button" className="btn danger" disabled={selectedDrivers.length !== 1} onClick={deleteSelectedDriver}>
          Delete
        </button>
        <button type="button" className="btn" disabled={!driverEditId || driverEditSaving} onClick={() => saveDriverEdit()}>
          {driverEditSaving ? 'Saving...' : 'Save'}
        </button>
      </div>
      {driverEditId && (
        <DriverEditForm
          driverEditForm={driverEditForm}
          setDriverEditForm={setDriverEditForm}
          vehicles={vehicles}
          driverEditError={driverEditError}
          driverEditSaving={driverEditSaving}
          onSubmit={saveDriverEdit}
          onCancel={() => {
            setDriverEditId('');
            setDriverEditForm({ name: '', mobileNumber: '', joiningDate: '', resigningDate: '', username: '', password: '', vehicleId: '', basicSalary: '', kmCharges: '', minKmCharges: '', temporaryDriverRequired: false, temporaryDriverName: '', temporaryDriverJoiningDate: '', temporaryDriverReturningDate: '' });
            setDriverEditError('');
          }}
        />
      )}

      {showAddDriverForm && (
        <AddDriverForm
          driverForm={driverForm}
          setDriverForm={setDriverForm}
          vehicles={vehicles}
          driverError={driverError}
          driverSaving={driverSaving}
          onSubmit={addDriver}
        />
      )}
      {footer}
      <div style={{ marginTop: 20, paddingTop: 20, borderTop: '1px solid var(--border)' }}>
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 14 }}>
          <button type="button" className="btn secondary" onClick={() => setShowMaintenanceManagerForm((current) => !current)}>
            Maintenance Manager
          </button>
        </div>
        <MaintenanceManagerSection
          customerId={user?.customer}
          users={customerData?.users}
          vehicles={customerData?.vehicles}
          setUsers={(update) => setCustomerData((current) => (current ? { ...current, users: update(current.users || []) } : current))}
          showForm={showMaintenanceManagerForm}
          onCloseForm={() => setShowMaintenanceManagerForm(false)}
        />
      </div>
    </DashboardDisclosure>
  );
}
