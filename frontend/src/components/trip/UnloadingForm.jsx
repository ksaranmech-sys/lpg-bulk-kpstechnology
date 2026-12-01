import React, { useEffect, useState } from 'react';
import * as api from '../../api/api';
import ComboBoxInput from '../ComboBoxInput';

const MANUAL_CORPORATION_OPTION = '__manual_corporation__';
const TN_BASE_CORPORATIONS = ['IOC', 'BPC', 'HPC'];

function normalizeLocation(value) {
  return String(value || '')
    .trim()
    .replace(/\s*,\s*/g, ', ')
    .replace(/\s+/g, ' ')
    .toLocaleLowerCase();
}

function findRoute(routeKmTable, loadingLocation, unloadingLocation, corporation) {
  const normalizedLoadingLocation = normalizeLocation(loadingLocation);
  const normalizedUnloadingLocation = normalizeLocation(unloadingLocation);
  const routes = (routeKmTable || []).filter((row) => (
    normalizeLocation(row?.loadingLocation) === normalizedLoadingLocation &&
    normalizeLocation(row?.unloadingLocation) === normalizedUnloadingLocation
  ));
  if (!corporation) return routes[0] || null;
  return routes.find((row) => normalizeLocation(row?.corporation) === normalizeLocation(corporation)) || null;
}

function findRouteKm(routeKmTable, loadingLocation, unloadingLocation, corporation) {
  const route = findRoute(routeKmTable, loadingLocation, unloadingLocation, corporation);
  if (route?.km == null || route.km === '') return null;
  const km = Number(route.km);
  return Number.isFinite(km) && km >= 0 ? km : null;
}

function roundTripToOneWayKm(value) {
  if (value == null || value === '') return null;
  const km = Number(value);
  return Number.isFinite(km) && km >= 0 ? km / 2 : null;
}

export default function UnloadingForm({ tripId, meta, trip, routeUnloadingOptions, onSaved }) {
  const [unloadingLocation, setLoc] = useState(trip.unloadingLocation || '');
  const [unloadingWeightTons, setWeightTons] = useState(trip.unloadingWeightTons != null ? String(trip.unloadingWeightTons) : '');
  const [unloadingDate, setDate] = useState(trip.unloadingDate ? new Date(trip.unloadingDate).toISOString().slice(0, 10) : '');
  const [tripKm, setTripKm] = useState(
    roundTripToOneWayKm(trip.tripKmOverride ?? trip.corpKm)?.toString() || ''
  );
  const [tripKmEdited, setTripKmEdited] = useState(false);
  const [manualKm, setManualKm] = useState(trip.manualKm != null ? String(trip.manualKm) : '');
  const [manualKmDivert, setManualKmDivert] = useState(
    trip.manualKmDivert != null ? String(trip.manualKmDivert) : ''
  );
  const [error, setError] = useState('');
  const [isDiverted, setIsDiverted] = useState(Boolean(trip.isDiverted));
  const [divertUnloadingLocation, setDivertUnloadingLocation] = useState(trip.divertUnloadingLocation || '');
  const [divertDate, setDivertDate] = useState(trip.divertDate ? new Date(trip.divertDate).toISOString().slice(0, 10) : '');
  const corporationOptions = Array.from(new Set([
    ...(meta.routeKmTable || []).map((row) => row.corporation).filter(Boolean),
    ...TN_BASE_CORPORATIONS,
  ]));
  const savedCorporation = String(trip.unloadingCorporation || '').trim();
  const [selectedCorporation, setSelectedCorporation] = useState(
    (() => {
      if (savedCorporation) {
        return corporationOptions.includes(savedCorporation) ? savedCorporation : MANUAL_CORPORATION_OPTION;
      }
      const currentLocation = trip.unloadingLocation || unloadingLocation;
      if (!currentLocation) return '';
      const match = findRoute(meta.routeKmTable, trip.loadingLocation, currentLocation)
        || (meta.routeKmTable || []).find((row) => normalizeLocation(row?.unloadingLocation) === normalizeLocation(currentLocation));
      return match?.corporation || '';
    })()
  );
  const [manualCorporation, setManualCorporation] = useState(
    savedCorporation && !corporationOptions.includes(savedCorporation) ? savedCorporation : ''
  );
  const isManualCorporation = selectedCorporation === MANUAL_CORPORATION_OPTION;
  const corporationForRoute = isManualCorporation ? manualCorporation : selectedCorporation;

  const filteredUnloadingOptions = (routeUnloadingOptions || []).filter((loc) => {
    if (!corporationForRoute) return true;
    return (meta.routeKmTable || []).some((row) =>
      String(row?.unloadingLocation || '').trim() === String(loc).trim() &&
      String(row?.corporation || '').trim() === String(corporationForRoute).trim()
    );
  });

  const tableTripKm = findRouteKm(meta.routeKmTable, trip.loadingLocation, unloadingLocation, corporationForRoute);
  const defaultDivertTripKm = findRouteKm(
    meta.routeKmTable,
    unloadingLocation,
    divertUnloadingLocation,
    corporationForRoute
  );
  const defaultTripKm = tableTripKm != null
    ? tableTripKm / 2
    : String(unloadingLocation || '').trim() === String(trip.unloadingLocation || '').trim()
      && roundTripToOneWayKm(trip.corpKm) != null
      ? roundTripToOneWayKm(trip.corpKm)
      : null;
  const tripKmInputVisible = Boolean(String(unloadingLocation || '').trim());

  useEffect(() => {
    if (!tripKmEdited && trip.tripKmOverride == null && defaultTripKm != null) {
      setTripKm(String(defaultTripKm));
    }
  }, [defaultTripKm, trip.tripKmOverride, tripKmEdited]);

  const hasFirstLegInTable = findRouteKm(meta.routeKmTable, trip.loadingLocation, unloadingLocation, corporationForRoute) != null
    || defaultTripKm != null;
  // Manual KM Load is required only when the load route is missing from the KM table.
  const manualKmLoadRequired = trip.manualKm == null && Boolean(String(unloadingLocation || '').trim()) && !hasFirstLegInTable;
  // Once a manual KM value has been saved, keep the field visible so it stays editable.
  const manualKmLoadVisible = manualKmLoadRequired || trip.manualKm != null;
  const formFieldCount = 4 + Number(isManualCorporation) + Number(manualKmLoadVisible) + Number(tripKmInputVisible);
  const tripKmDivertVisible = isDiverted && Boolean(String(divertUnloadingLocation || '').trim());
  const manualKmDivertRequired = tripKmDivertVisible && defaultDivertTripKm == null;

  function changeUnloadingLocation(nextLocation) {
    setLoc(nextLocation);
    setTripKmEdited(false);
    if (String(nextLocation || '').trim() === String(trip.unloadingLocation || '').trim()) {
      const savedTripKm = roundTripToOneWayKm(
        trip.tripKmOverride
          ?? findRouteKm(meta.routeKmTable, trip.loadingLocation, nextLocation, corporationForRoute)
          ?? trip.corpKm
      );
      setTripKm(savedTripKm == null ? '' : String(savedTripKm));
    } else {
      const nextDefaultKm = findRouteKm(meta.routeKmTable, trip.loadingLocation, nextLocation, corporationForRoute);
      setTripKm(nextDefaultKm == null ? '' : String(nextDefaultKm / 2));
    }
  }

  async function submit(e) {
    e.preventDefault();
    if (manualKmLoadRequired && manualKm === '') {
      setError('Please enter Manual KM Load between the loading and unloading location (Round trip).');
      return;
    }
    if (unloadingWeightTons === '' || !Number.isFinite(Number(unloadingWeightTons)) || !(Number(unloadingWeightTons) > 0)) {
      setError('Please enter the unloading weight in tons.');
      return;
    }
    if (tripKmInputVisible && tripKm !== '' && (!Number.isFinite(Number(tripKm)) || Number(tripKm) < 0)) {
      setError('Trip KM must be a non-negative number.');
      return;
    }
    if (manualKmDivertRequired) {
      const manualDivertKm = Number(manualKmDivert);
      if (manualKmDivert.trim() === '' || !Number.isFinite(manualDivertKm) || manualDivertKm < 0) {
        setError('Please enter Manual KM Divert between the unloading and divert location (One Way).');
        return;
      }
    }
    if (isManualCorporation && !manualCorporation.trim()) {
      setError('Please enter the corporation.');
      return;
    }
    setError('');
    try {
      const numericTripKm = tripKm === '' ? null : Number(tripKm);
      const nextTripKmOverride = tripKmInputVisible
        ? numericTripKm == null || (defaultTripKm != null && numericTripKm === defaultTripKm)
          ? null
          : numericTripKm * 2
        : String(unloadingLocation || '').trim() !== String(trip.unloadingLocation || '').trim()
          ? null
          : undefined;
      await api.setUnloading(tripId, {
        unloadingLocation,
        unloadingCorporation: isManualCorporation ? manualCorporation.trim() : selectedCorporation || null,
        unloadingWeightTons: Number(unloadingWeightTons),
        unloadingDate,
        tripKmOverride: nextTripKmOverride,
        manualKm: manualKm === '' ? undefined : Number(manualKm),
        manualKmDivert: manualKmDivertRequired ? Number(manualKmDivert) : undefined,
        isDiverted,
        divertUnloadingLocation: isDiverted ? divertUnloadingLocation : undefined,
        divertDate: isDiverted ? divertDate : undefined,
      });
      onSaved();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to save unloading details.');
    }
  }

  return (
    <form className="card" onSubmit={submit}>
      <h3 className="section-title">Unloading Details</h3>
      {error && <div className="error-text">{error}</div>}
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${formFieldCount}, minmax(0, 1fr)) auto auto`, gap: 14, alignItems: 'end' }}>
        <div className="field" style={{ margin: 0 }}>
          <label>Corporation</label>
          <select
            value={selectedCorporation}
            onChange={(e) => {
              const nextCorporation = e.target.value;
              setSelectedCorporation(nextCorporation);
              setLoc('');
              setTripKm('');
              setTripKmEdited(false);
            }}
          >
            <option value="">Select corporation...</option>
            {corporationOptions.map((corporation) => (
              <option key={corporation} value={corporation}>{corporation}</option>
            ))}
            <option value={MANUAL_CORPORATION_OPTION}>Enter corporation manually...</option>
          </select>
        </div>
        {isManualCorporation && (
          <div className="field" style={{ margin: 0 }}>
            <label>Manual Corporation *</label>
            <input
              type="text"
              maxLength={100}
              value={manualCorporation}
              onChange={(e) => setManualCorporation(e.target.value)}
              placeholder="Enter corporation"
              required
            />
          </div>
        )}
        <div className="field" style={{ margin: 0 }}>
          <label>Unloading Location</label>
          <ComboBoxInput
            value={unloadingLocation}
            onChange={changeUnloadingLocation}
            options={filteredUnloadingOptions}
            placeholder="Select or enter unloading location"
          />
        </div>
        <div className="field" style={{ margin: 0 }}>
          <label>Unloading weight *</label>
          <input
            type="number"
            min="0.01"
            step="0.01"
            value={unloadingWeightTons}
            onChange={(e) => setWeightTons(e.target.value)}
            placeholder="e.g. 17.8"
            required
          />
        </div>
        {manualKmLoadVisible && (
          <div className="field" style={{ margin: 0 }}>
            <label>Manual KM Load{manualKmLoadRequired ? ' (required)' : ''}</label>
            <input
              type="number"
              min="0"
              value={manualKm}
              onChange={(e) => setManualKm(e.target.value)}
              placeholder={manualKmLoadRequired ? 'Required' : 'Optional'}
              title={`Enter KM between ${trip.loadingLocation || 'loading location'} and ${unloadingLocation || 'unloading location'} (One Way)`}
              required={manualKmLoadRequired}
            />
          </div>
        )}
        {tripKmInputVisible && (
          <div className="field" style={{ margin: 0 }}>
            <label>Trip KM (One Way)</label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={tripKm}
              onChange={(e) => {
                setTripKm(e.target.value);
                setTripKmEdited(true);
              }}
              title="One-way Trip KM; saved as a round-trip value for driver salary KM"
            />
            {defaultTripKm == null && <small>No matching route KM default</small>}
          </div>
        )}
        <div className="field" style={{ margin: 0 }}>
          <label>Date</label>
          <input
            type="date"
            value={unloadingDate}
            onChange={(e) => setDate(e.target.value)}
            min={trip.unTurnDate ? new Date(trip.unTurnDate).toISOString().slice(0, 10) : undefined}
            required
          />
        </div>
        <div className="field" style={{ margin: 0 }}>
          <label>Divert</label>
          <div style={{ display: 'flex', alignItems: 'center', height: 42, padding: '0 12px', border: '1px solid var(--border)', borderRadius: 8, background: 'var(--surface)' }}>
            <input
              type="checkbox"
              style={{ width: 20, height: 20, margin: 0, accentColor: 'var(--green-500)', cursor: 'pointer' }}
              checked={isDiverted}
              onChange={(e) => {
                const checked = e.target.checked;
                setIsDiverted(checked);
                if (!checked) {
                  setDivertUnloadingLocation('');
                  setDivertDate('');
                }
              }}
            />
          </div>
        </div>
        <button
          className="btn"
          style={{ marginBottom: 1, whiteSpace: 'nowrap' }}
          disabled={(manualKmLoadRequired && manualKm === '') || (manualKmDivertRequired && manualKmDivert === '')}
        >
          Save
        </button>
      </div>
      {isDiverted && (
        <div className="divert-fields" style={{ marginTop: 12 }}>
          <div className="field">
            <label>Divert Location</label>
            <ComboBoxInput
              value={divertUnloadingLocation}
              onChange={setDivertUnloadingLocation}
              options={(routeUnloadingOptions || []).filter(Boolean)}
              placeholder="Select or enter divert location"
              required
            />
          </div>
          {tripKmDivertVisible && (
            <div className="field">
              {defaultDivertTripKm != null ? (
                <>
                  <label>Trip KM Divert (One Way)</label>
                  <input type="number" value={defaultDivertTripKm / 2} readOnly />
                </>
              ) : (
                <>
                  <label htmlFor="manual-km-divert">Manual KM Divert (One Way) (Required)</label>
                  <input
                    id="manual-km-divert"
                    type="number"
                    min="0"
                    step="any"
                    value={manualKmDivert}
                    onChange={(e) => setManualKmDivert(e.target.value)}
                    placeholder="Required"
                    title={`Enter KM between ${unloadingLocation || 'unloading location'} and ${divertUnloadingLocation || 'divert location'} (One Way)`}
                    required
                  />
                </>
              )}
            </div>
          )}
          <div className="field">
            <label>Divert Unloading Date</label>
            <input
              type="date"
              value={divertDate}
              onChange={(e) => setDivertDate(e.target.value)}
              min={unloadingDate || undefined}
              required
            />
          </div>
        </div>
      )}
    </form>
  );
}
