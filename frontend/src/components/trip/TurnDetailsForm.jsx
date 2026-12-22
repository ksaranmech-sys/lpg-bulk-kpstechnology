import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toDateInputValue, toTimeInputValue } from '@kps/shared';
import * as api from '../../api/api';
import ComboBoxInput from '../ComboBoxInput';
import { getTurnReturnKmOneWay } from './tripKm';
import { notifyVehicleDataChanged } from '../../utils/vehicleDataRefresh';

export default function TurnDetailsForm({ tripId, trip, meta, onSaved }) {
  const navigate = useNavigate();
  const [turnNumber, setTurnNumber] = useState(trip.turnNumber != null ? String(trip.turnNumber) : '');
  const [turnDay, setTurnDay] = useState(toDateInputValue(trip.turnDate) || '');
  const [turnTime, setTurnTime] = useState(toTimeInputValue(trip.turnDate));
  // Defaults to the loading location, which is the usual filling order location.
  const [fillingOrderLocation, setFillingOrderLocation] = useState(trip.fillingOrderLocation || trip.loadingLocation || '');
  const [manualKmReturn, setManualKmReturn] = useState(
    trip.manualKmReturn != null ? String(trip.manualKmReturn) : ''
  );
  const [error, setError] = useState('');
  const missingCloseFields = [
    !String(fillingOrderLocation || '').trim() && 'filling order location',
    !String(trip.loadingLocation || '').trim() && 'loading location',
    !trip.loadingDate && 'loading date',
    !String(trip.unloadingLocation || '').trim() && 'unloading location',
    !trip.unloadingDate && 'unloading date',
  ].filter(Boolean);
  const loadingLocations = Array.from(new Set((meta.routeKmTable || []).map((row) => row.loadingLocation).filter(Boolean)));
  const isDivertedReturn = Boolean(trip.isDiverted && trip.divertUnloadingLocation);
  const returnTargetLocation = trip.unloadingLocation;
  const turnDateFloor = isDivertedReturn ? trip.divertDate : trip.unloadingDate;
  const defaultReturnKm = getTurnReturnKmOneWay(trip, meta.routeKmTable, fillingOrderLocation);
  const returnTargetLabel = 'unloading location';
  const returnKmVisible = Boolean(String(fillingOrderLocation || '').trim())
    && Boolean(String(returnTargetLocation || '').trim());

  async function submit(e) {
    e.preventDefault();
    if (missingCloseFields.length > 0) {
      setError(`Add ${missingCloseFields.join(', ')} before closing this trip.`);
      return;
    }
    if (returnKmVisible && defaultReturnKm == null) {
      const manualKm = Number(manualKmReturn);
      if (manualKmReturn.trim() === '' || !Number.isFinite(manualKm) || manualKm < 0) {
        setError(`Enter the required manual return KM for the route to the ${returnTargetLabel}.`);
        return;
      }
    }
    const turnDateTime = new Date(`${turnDay}T${turnTime}`);
    if (Number.isNaN(turnDateTime.getTime())) {
      setError('Enter a valid Turn date and 24-hour time.');
      return;
    }
    setError('');
    try {
      await api.setTurnDetails(tripId, {
        turnNumber: Number(turnNumber),
        turnDate: turnDateTime.toISOString(),
        fillingOrderLocation: fillingOrderLocation || undefined,
        ...(returnKmVisible && defaultReturnKm == null
          ? { manualKmReturn: Number(manualKmReturn) }
          : {}),
      });
      notifyVehicleDataChanged(trip.vehicle);
      // Saving the Load Turn closes the trip on the server.
      navigate('/');
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to save Turn details or close trip');
    }
  }

  return (
    <form className="card" onSubmit={submit}>
      <h3 className="section-title">Load Turn</h3>
      {error && <div className="error-text">{error}</div>}
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${returnKmVisible ? 5 : 4}, minmax(0, 1fr)) auto`, gap: 14, alignItems: 'end' }}>
        <div className="field" style={{ margin: 0 }}>
          <label>Filling Order Location</label>
          <ComboBoxInput
            value={fillingOrderLocation}
            onChange={setFillingOrderLocation}
            options={loadingLocations}
            placeholder="Select or enter filling order location"
          />
        </div>
        {returnKmVisible && (
          <div className="field" style={{ margin: 0 }}>
            {defaultReturnKm != null ? (
              <>
                <label>Trip KM Return (Two Way)</label>
                <input type="number" value={defaultReturnKm * 2} readOnly />
              </>
            ) : (
              <>
                <label htmlFor="manual-km-return">
                  Manual KM Return (One Way) (Required)
                </label>
                <input
                  id="manual-km-return"
                  type="number"
                  min="0"
                  step="any"
                  value={manualKmReturn}
                  onChange={(e) => setManualKmReturn(e.target.value)}
                  placeholder="Required"
                  required
                />
              </>
            )}
          </div>
        )}
        <div className="field" style={{ margin: 0 }}>
          <label>Turn Number</label>
          <input type="number" min="0" step="1" value={turnNumber} onChange={(e) => setTurnNumber(e.target.value)} required />
        </div>
        <div className="field" style={{ margin: 0 }}>
          <label htmlFor="turn-date">Turn Date</label>
          <input
            id="turn-date"
            type="date"
            value={turnDay}
            onChange={(e) => setTurnDay(e.target.value)}
            min={turnDateFloor ? toDateInputValue(turnDateFloor) : undefined}
            required
          />
        </div>
        <div className="field" style={{ margin: 0 }}>
          <label htmlFor="turn-time">Turn Time (24 hr)</label>
          <input
            id="turn-time"
            type="time"
            step="60"
            value={turnTime}
            onChange={(e) => setTurnTime(e.target.value)}
            required
          />
        </div>
        <button className="btn" style={{ marginBottom: 1, whiteSpace: 'nowrap' }} disabled={missingCloseFields.length > 0}>Trip close</button>
      </div>
      {missingCloseFields.length > 0 && (
        <p className="error-text" style={{ marginTop: 12 }}>
          Add {missingCloseFields.join(', ')} before closing this trip.
        </p>
      )}
    </form>
  );
}
