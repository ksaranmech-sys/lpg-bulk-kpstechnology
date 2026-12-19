import React, { useEffect, useState } from 'react';
import * as api from '../../api/api';
import ComboBoxInput from '../ComboBoxInput';
import { joinCorporation, splitCorporation } from '../../utils/corporationState';

const TN_BASE_CORPORATIONS = ['IOC', 'BPC', 'HPC'];
const STATE_CODES = [
  'AP', 'AR', 'AS', 'BR', 'CG', 'CH', 'DL', 'GA', 'GJ', 'HP', 'HR', 'JH', 'KA', 'KL',
  'JK', 'LA', 'LD', 'MH', 'ML', 'MN', 'MP', 'MZ', 'NL', 'OD', 'PB', 'PY', 'RJ', 'SK', 'TN',
  'TS', 'UK', 'UP', 'WB',
];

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

export default function UnloadingForm({ tripId, meta, trip, routeUnloadingOptions, onSaved }) {
  const [unloadingLocation, setLoc] = useState(trip.unloadingLocation || '');
  const [unloadingWeightTons, setWeightTons] = useState(trip.unloadingWeightTons != null ? String(trip.unloadingWeightTons) : '');
  const [unloadingDate, setDate] = useState(trip.unloadingDate ? new Date(trip.unloadingDate).toISOString().slice(0, 10) : '');
  const [tripKm, setTripKm] = useState(
    (trip.tripKmOverride ?? trip.corpKm)?.toString() || ''
  );
  const [tripKmEdited, setTripKmEdited] = useState(false);
  const [manualKm, setManualKm] = useState(trip.manualKm != null ? String(trip.manualKm) : '');
  const [manualKmDivert, setManualKmDivert] = useState(
    trip.manualKmDivert != null ? String(trip.manualKmDivert * 2) : ''
  );
  const [error, setError] = useState('');
  const [isDiverted, setIsDiverted] = useState(Boolean(trip.isDiverted));
  const [divertUnloadingLocation, setDivertUnloadingLocation] = useState(trip.divertUnloadingLocation || '');
  const [divertDate, setDivertDate] = useState(trip.divertDate ? new Date(trip.divertDate).toISOString().slice(0, 10) : '');
  // Corporations come from the Rate KM table; the built-in list is used only when there is no table.
  const tableCorporations = Array.from(new Set(
    (meta.routeKmTable || []).map((row) => splitCorporation(row.corporation).corporation).filter(Boolean)
  ));
  const corporationOptions = tableCorporations.length ? tableCorporations : TN_BASE_CORPORATIONS;
  const routeCorporationParts = (meta.routeKmTable || []).map((row) => ({
    row,
    ...splitCorporation(row.corporation),
  }));
  const sameText = (a, b) => normalizeLocation(a) === normalizeLocation(b);
  const savedCorporation = String(trip.unloadingCorporation || '').trim();
  const initialCorporation = (() => {
    if (savedCorporation) return savedCorporation;
    const currentLocation = trip.unloadingLocation || unloadingLocation;
    if (!currentLocation) return '';
    const match = findRoute(meta.routeKmTable, trip.loadingLocation, currentLocation)
      || (meta.routeKmTable || []).find((row) => normalizeLocation(row?.unloadingLocation) === normalizeLocation(currentLocation));
    return match?.corporation || '';
  })();
  const [corporationBase, setCorporationBase] = useState(() => splitCorporation(initialCorporation).corporation);
  const [corporationState, setCorporationState] = useState(() => splitCorporation(initialCorporation).state);
  // Saved as one value ("IOC-KA") because the backend routes income by it.
  const selectedCorporation = joinCorporation(corporationBase, corporationState);
  const corporationForRoute = selectedCorporation;

  const selectedCorporationRows = routeCorporationParts.filter(({ corporation }) => (
    !corporationBase || sameText(corporation, corporationBase)
  ));
  const tableStates = Array.from(new Set(selectedCorporationRows.map(({ state }) => state).filter(Boolean)));
  // States come only from the Rate KM table when it has any; a chosen corporation narrows them further.
  // All state codes are offered only when the table has no states.
  const tableStateOptions = Array.from(new Set(routeCorporationParts.map(({ state }) => state).filter(Boolean)));
  const stateOptions = corporationBase && tableStates.length
    ? tableStates
    : tableStateOptions.length ? tableStateOptions : STATE_CODES;

  const filteredUnloadingOptions = (routeUnloadingOptions || []).filter((loc) => {
    if (!corporationBase && !corporationState) return true;
    return routeCorporationParts.some(({ row, corporation, state }) => (
      sameText(row?.unloadingLocation, loc) &&
      (!corporationBase || sameText(corporation, corporationBase)) &&
      (!corporationState || sameText(state, corporationState))
    ));
  });

  const tableTripKm = findRouteKm(meta.routeKmTable, trip.loadingLocation, unloadingLocation, corporationForRoute);
  const defaultDivertTripKm = findRouteKm(
    meta.routeKmTable,
    unloadingLocation,
    divertUnloadingLocation,
    corporationForRoute
  );
  const defaultTripKm = tableTripKm != null
    ? tableTripKm
    : String(unloadingLocation || '').trim() === String(trip.unloadingLocation || '').trim()
      && trip.corpKm != null
      ? Number(trip.corpKm)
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
  const formFieldCount = 5 + Number(manualKmLoadVisible) + Number(tripKmInputVisible);
  const tripKmDivertVisible = isDiverted && Boolean(String(divertUnloadingLocation || '').trim());
  const manualKmDivertRequired = tripKmDivertVisible && defaultDivertTripKm == null;

  function changeUnloadingLocation(nextLocation) {
    setLoc(nextLocation);
    setTripKmEdited(false);
    if (String(nextLocation || '').trim() === String(trip.unloadingLocation || '').trim()) {
      const savedTripKm = trip.tripKmOverride
        ?? findRouteKm(meta.routeKmTable, trip.loadingLocation, nextLocation, corporationForRoute)
        ?? trip.corpKm;
      setTripKm(savedTripKm == null ? '' : String(savedTripKm));
    } else {
      const nextDefaultKm = findRouteKm(meta.routeKmTable, trip.loadingLocation, nextLocation, corporationForRoute);
      setTripKm(nextDefaultKm == null ? '' : String(nextDefaultKm));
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
        setError('Please enter Manual KM Divert between the unloading and divert location (Two Way).');
        return;
      }
    }
    setError('');
    try {
      const numericTripKm = tripKm === '' ? null : Number(tripKm);
      const nextTripKmOverride = tripKmInputVisible
        ? numericTripKm == null || (defaultTripKm != null && numericTripKm === defaultTripKm)
          ? null
          : numericTripKm
        : String(unloadingLocation || '').trim() !== String(trip.unloadingLocation || '').trim()
          ? null
          : undefined;
      await api.setUnloading(tripId, {
        unloadingLocation,
        unloadingCorporation: selectedCorporation.trim() || null,
        unloadingWeightTons: Number(unloadingWeightTons),
        unloadingDate,
        tripKmOverride: nextTripKmOverride,
        manualKm: manualKm === '' ? undefined : Number(manualKm),
        manualKmDivert: manualKmDivertRequired ? Number(manualKmDivert) / 2 : undefined,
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
          <ComboBoxInput
            value={corporationBase}
            onChange={setCorporationBase}
            onSelect={() => {
              setCorporationState('');
              setLoc('');
              setTripKm('');
              setTripKmEdited(false);
            }}
            options={corporationOptions}
            placeholder="Select or enter corporation"
          />
        </div>
        <div className="field" style={{ margin: 0 }}>
          <label>State</label>
          <ComboBoxInput
            value={corporationState}
            onChange={setCorporationState}
            options={stateOptions}
            placeholder="Select or enter state"
          />
        </div>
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
            <label>Trip KM (Two Way)</label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={tripKm}
              onChange={(e) => {
                setTripKm(e.target.value);
                setTripKmEdited(true);
              }}
              title="Two-way (round trip) Trip KM; used for driver salary KM"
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
                  <label>Trip KM Divert (Two Way)</label>
                  <input type="number" value={defaultDivertTripKm} readOnly />
                </>
              ) : (
                <>
                  <label htmlFor="manual-km-divert">Manual KM Divert (Two Way) (Required)</label>
                  <input
                    id="manual-km-divert"
                    type="number"
                    min="0"
                    step="any"
                    value={manualKmDivert}
                    onChange={(e) => setManualKmDivert(e.target.value)}
                    placeholder="Required"
                    title={`Enter KM between ${unloadingLocation || 'unloading location'} and ${divertUnloadingLocation || 'divert location'} (Two Way)`}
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
