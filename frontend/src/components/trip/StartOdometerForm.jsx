import React, { useEffect, useState } from 'react';
import * as api from '../../api/api';

// Start odometer is recorded at trip start; this lets it be corrected afterwards so the
// reminders, maintenance and trip comparison use the right reading.
export default function StartOdometerForm({ tripId, trip, onSaved }) {
  const current = trip.startOdometerKm != null ? String(trip.startOdometerKm) : '';
  const [value, setValue] = useState(current);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => { setValue(current); }, [current]);

  async function submit(e) {
    e.preventDefault();
    setError('');
    const number = Number(value);
    if (value === '' || !Number.isFinite(number) || number < 0) {
      setError('Start odometer must be a non-negative number.');
      return;
    }
    setSaving(true);
    try {
      await api.setStartOdometer(tripId, number);
      onSaved();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to save start odometer.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} style={{ display: 'flex', gap: 10, alignItems: 'flex-end', flexWrap: 'wrap', marginBottom: 14 }}>
      {error && <div className="error-text" style={{ width: '100%' }}>{error}</div>}
      <div className="field" style={{ margin: 0 }}>
        <label>Start Odometer (km)</label>
        <input
          type="number"
          min="0"
          step="1"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="e.g. 166575"
        />
      </div>
      <button type="submit" className="btn" disabled={saving}>
        {saving ? 'Saving...' : 'Save Start Odometer'}
      </button>
    </form>
  );
}
