import React, { useEffect, useState } from 'react';
import { expiresWithin30Days, isExpired, reminderStatusText } from '@kps/shared';
import * as api from '../../api/api';
import { ReminderSummary } from '../../components/ReminderSummary';

export default function VehicleReminderEditor({
  vehicles,
  setVehicles,
  selectedVehicleId: controlledVehicleId,
  onSelectedVehicleId,
  hideVehicleSelector = false,
  hideHeading = false,
  periodControls = null,
}) {
  const [internalVehicleId, setInternalVehicleId] = useState('');
  const selectedVehicleId = controlledVehicleId ?? internalVehicleId;
  const [reminderDates, setReminderDates] = useState({});
  const [reminderDays, setReminderDays] = useState('');
  const [reminderDaysSaving, setReminderDaysSaving] = useState(false);
  const [reminderDaysMessage, setReminderDaysMessage] = useState('');
  const [reminderDirty, setReminderDirty] = useState(false);
  const [reminderSaving, setReminderSaving] = useState(false);
  const [reminderMessage, setReminderMessage] = useState('');

  const reminderVehicle = vehicles.find((vehicle) => String(vehicle._id) === String(selectedVehicleId));

  useEffect(() => {
    const validId = vehicles.some((vehicle) => String(vehicle._id) === String(selectedVehicleId))
      ? selectedVehicleId
      : vehicles[0]?._id || '';
    if (onSelectedVehicleId) onSelectedVehicleId(validId);
    else setInternalVehicleId(validId);
  }, [vehicles, selectedVehicleId, onSelectedVehicleId]);

  useEffect(() => {
    if (!reminderVehicle) {
      setReminderDates({});
      setReminderDays('');
      setReminderDirty(false);
      setReminderMessage('');
      return;
    }
    const customer = reminderVehicle.customer;
    setReminderDays(String(
      Number.isInteger(customer?.reminderDays) ? customer.reminderDays
        : (Number.isInteger(reminderVehicle.customerReminderDays)
          ? reminderVehicle.customerReminderDays
          : (Number.isInteger(reminderVehicle.reminderDays) ? reminderVehicle.reminderDays : 30))
    ));
    setReminderDaysMessage('');
    setReminderDates(Object.fromEntries(
      Object.entries(reminderVehicle.documentReminders || {}).map(([key, reminder]) => [
        key,
        reminder.expiryDate ? new Date(reminder.expiryDate).toISOString().slice(0, 10) : '',
      ])
    ));
    setReminderDirty(false);
    setReminderMessage('');
  }, [reminderVehicle]);

  async function saveReminderDates(e) {
    e.preventDefault();
    if (!reminderVehicle) return;
    setReminderSaving(true);
    setReminderMessage('');
    try {
      const res = await api.updateVehicleReminderDates(reminderVehicle._id, {
        documentReminders: Object.fromEntries(
          Object.entries(reminderDates).map(([key, value]) => [key, { expiryDate: value || null }])
        ),
      });
      setVehicles((current) => current.map((v) => (String(v._id) === String(reminderVehicle._id) ? res.data.vehicle : v)));
      setReminderDirty(false);
      setReminderMessage('Reminder dates saved.');
    } catch (err) {
      setReminderMessage(err.response?.data?.error || 'Failed to save reminder dates');
    } finally {
      setReminderSaving(false);
    }
  }

  async function saveReminderDays(event) {
    event.preventDefault();
    if (!reminderVehicle) return;
    const customer = reminderVehicle.customer;
    const customerId = customer?._id || customer;
    if (!customerId) {
      setReminderDaysMessage('Customer information is unavailable.');
      return;
    }
    const days = Number.parseInt(reminderDays, 10);
    if (!Number.isInteger(days) || days < 0 || days > 365) {
      setReminderDaysMessage('Enter a whole number from 0 to 365.');
      return;
    }
    setReminderDaysSaving(true);
    setReminderDaysMessage('');
    try {
      await api.updateCustomerReminderDays(customerId, days);
      setVehicles((current) => current.map((vehicle) => {
        const vehicleCustomer = vehicle.customer;
        const vehicleCustomerId = vehicleCustomer?._id || vehicleCustomer;
        if (String(vehicleCustomerId) !== String(customerId)) return vehicle;
        return {
          ...vehicle,
          customerReminderDays: days,
          customer: {
            ...(typeof vehicleCustomer === 'object' ? vehicleCustomer : {}),
            _id: vehicleCustomerId,
            reminderDays: days,
          },
        };
      }));
      setReminderDaysMessage('Reminder days saved.');
    } catch (error) {
      setReminderDaysMessage(error.response?.data?.error || 'Failed to save reminder days.');
    } finally {
      setReminderDaysSaving(false);
    }
  }

  if (vehicles.length === 0) return null;

  return (
    <div className={!hideHeading ? 'card' : undefined} style={!hideHeading ? { marginTop: 24, order: 9999 } : undefined}>
      {(periodControls || !hideHeading) && (
        <div className="section-detail-header">
          <h3 className="section-title section-detail-title">
            {!hideHeading ? 'Reminder / Expiry Dates' : `Reminder / Expiry Dates - ${reminderVehicle?.vehicleNumber || ''}`}
          </h3>
          <form className="reminder-days-setting" onSubmit={saveReminderDays}>
            <label htmlFor="customer-reminder-days">Reminder days</label>
            <input
              id="customer-reminder-days"
              type="number"
              min="0"
              max="365"
              value={reminderDays}
              onChange={(event) => {
                setReminderDays(event.target.value);
                setReminderDaysMessage('');
              }}
            />
            <button className="btn" type="submit" disabled={!reminderVehicle || reminderDaysSaving}>
              {reminderDaysSaving ? 'Saving...' : 'Save'}
            </button>
            {reminderDaysMessage && (
              <span className={`reminder-days-message${reminderDaysMessage.includes('saved') ? ' success' : ''}`}>
                {reminderDaysMessage}
              </span>
            )}
          </form>
          {periodControls && <div className="section-detail-periods">{periodControls}</div>}
        </div>
      )}
      {!hideVehicleSelector && (
        <div className="field" style={{ maxWidth: 420 }}>
          <label htmlFor="document-reminder-vehicle">Select Vehicle</label>
          <select
            id="document-reminder-vehicle"
            value={selectedVehicleId}
            onChange={(event) => {
              if (onSelectedVehicleId) onSelectedVehicleId(event.target.value);
              else setInternalVehicleId(event.target.value);
              setReminderDirty(false);
              setReminderMessage('');
            }}
          >
            {vehicles.map((vehicle) => (
              <option key={vehicle._id} value={vehicle._id}>
                {vehicle.vehicleNumber}{vehicle.driverName ? ` | ${vehicle.driverName}` : ''}
              </option>
            ))}
          </select>
        </div>
      )}
      {reminderVehicle && (
        <>
          <ReminderSummary reminders={reminderVehicle.documentReminders} />
          <form className="reminder-form" onSubmit={saveReminderDates}>
            <div style={{ display: 'grid', gap: 8 }}>
              {Object.entries(reminderVehicle.documentReminders || {}).map(([key, reminder]) => (
                <div key={key} className="list-item" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12, marginBottom: 0, alignItems: 'center', background: isExpired(reminder.expiryDate) ? '#ffe5e5' : expiresWithin30Days(reminder.expiryDate) ? '#fff4bf' : undefined }}>
                  <strong>{reminder.label || key}</strong>
                  <input
                    type="date"
                    value={reminderDates[key] || ''}
                    onChange={(event) => {
                      setReminderDates((current) => ({ ...current, [key]: event.target.value }));
                      setReminderDirty(true);
                      setReminderMessage('');
                    }}
                  />
                  <span style={{ color: isExpired(reminder.expiryDate) ? '#b42318' : '#4a5f52' }}>
                    {reminderStatusText(reminder.expiryDate)}
                  </span>
                </div>
              ))}
            </div>
            {reminderMessage && <p style={{ margin: '10px 0 0', color: reminderMessage.includes('saved') ? '#1a7f4b' : '#b42318', fontSize: 13 }}>{reminderMessage}</p>}
            {reminderDirty && (
              <button className="btn" type="submit" disabled={reminderSaving} style={{ marginTop: 12 }}>
                {reminderSaving ? 'Saving...' : 'Save Reminder Dates'}
              </button>
            )}
          </form>
        </>
      )}
    </div>
  );
}
