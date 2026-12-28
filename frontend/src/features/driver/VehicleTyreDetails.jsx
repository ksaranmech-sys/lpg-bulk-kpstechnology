import React, { useEffect, useState } from 'react';
import { VEHICLE_TYRE_POSITIONS } from '@kps/shared';
import * as api from '../../api/api';
import { buildMonthlyTripKmRows } from '../dashboard/monthlyTripKm';
import {
  latestOdometerFromTrips,
  notifyVehicleDataChanged,
  VEHICLE_DATA_CHANGED_EVENT,
} from '../../utils/vehicleDataRefresh';
import CumulativeTripKmBox from './CumulativeTripKmBox';

const MAX_MILEAGE_DIGITS = 8;
const MAX_TYRE_NUMBER_LENGTH = 12;

function tyreRows(tyres = []) {
  return Array.from({ length: 9 }, (_, index) => {
    const tyre = tyres.find((entry) => Number(entry.position) === index + 1) || {};
    return {
      position: index + 1,
      tyreNumber: tyre.tyreNumber || '',
      tyreNumber2: tyre.tyreNumber2 || '',
      tyreMakeModel: tyre.tyreMakeModel || '',
      storeName: tyre.storeName || '',
      installedOdometerKm: tyre.installedOdometerKm == null
        ? (tyre.odometerKm == null ? '' : String(tyre.odometerKm))
        : String(tyre.installedOdometerKm),
      startingTripKm: tyre.startingTripKm == null ? '' : String(tyre.startingTripKm),
      manualMileageKm: tyre.manualMileageKm == null ? '' : String(tyre.manualMileageKm),
      manualTripMileageKm: tyre.manualTripMileageKm == null ? '' : String(tyre.manualTripMileageKm),
      mileageKm: tyre.mileageKm == null ? '' : String(tyre.mileageKm),
      expectedMileageKm: tyre.expectedMileageKm == null ? '' : String(tyre.expectedMileageKm),
    };
  });
}

function mileageUntilNow(tyre, currentOdometer) {
  if (tyre.installedOdometerKm === '' || currentOdometer == null) return '';
  const mileage = Number(currentOdometer) - Number(tyre.installedOdometerKm);
  return Number.isFinite(mileage) && mileage >= 0 ? String(mileage) : '';
}

function tripMileageUntilNow(tyre, latestCumulativeTripKm) {
  if (tyre.startingTripKm === '' || latestCumulativeTripKm == null) return '';
  const mileage = Number(latestCumulativeTripKm) - Number(tyre.startingTripKm);
  return Number.isFinite(mileage) && mileage >= 0 ? String(mileage) : '';
}

function mileageInputValue(value) {
  return value.replace(/\D/g, '').slice(0, MAX_MILEAGE_DIGITS);
}

export default function VehicleTyreDetails({ vehicle, onVehicleUpdated, periodControls = null }) {
  const [tyres, setTyres] = useState(() => tyreRows(vehicle?.tyres));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [latestCumulativeTripKm, setLatestCumulativeTripKm] = useState(null);
  const [latestOdometerKm, setLatestOdometerKm] = useState(vehicle?.lastKnownOdometer ?? null);

  useEffect(() => {
    setTyres(tyreRows(vehicle?.tyres));
    setLatestOdometerKm(vehicle?.lastKnownOdometer ?? null);
  }, [vehicle?._id, vehicle?.tyres, vehicle?.lastKnownOdometer]);

  useEffect(() => {
    if (!vehicle?._id) {
      setLatestCumulativeTripKm(null);
      setLatestOdometerKm(null);
      return undefined;
    }
    let cancelled = false;
    Promise.all([
      api.listTripsForVehicle(vehicle._id),
      api.getVehicleIncomeKm(vehicle._id),
    ])
      .then(([tripsResponse, incomeResponse]) => {
        if (cancelled) return;
        const rows = buildMonthlyTripKmRows(incomeResponse.data.months || []);
        setLatestCumulativeTripKm(rows.length ? rows[rows.length - 1].cumulativeKm : 0);
        setLatestOdometerKm(latestOdometerFromTrips(tripsResponse.data.trips || [], vehicle.lastKnownOdometer));
      })
      .catch(() => {
        if (!cancelled) setLatestCumulativeTripKm(null);
      });
    return () => {
      cancelled = true;
    };
  }, [vehicle?._id, vehicle?.lastKnownOdometer]);

  useEffect(() => {
    if (!vehicle?._id) return undefined;
    function refreshTripMileage(event) {
      const changedVehicleId = event.detail?.vehicleId;
      if (!changedVehicleId || String(changedVehicleId) === String(vehicle._id)) {
        let cancelled = false;
        Promise.all([
          api.listTripsForVehicle(vehicle._id),
          api.getVehicle(vehicle._id),
          api.getVehicleIncomeKm(vehicle._id),
        ])
          .then(([tripsResponse, vehicleResponse, incomeResponse]) => {
            if (!cancelled) {
              onVehicleUpdated?.(vehicleResponse.data.vehicle);
              const rows = buildMonthlyTripKmRows(incomeResponse.data.months || []);
              setLatestCumulativeTripKm(rows.length ? rows[rows.length - 1].cumulativeKm : 0);
              setLatestOdometerKm(latestOdometerFromTrips(
                tripsResponse.data.trips || [],
                vehicleResponse.data.vehicle?.lastKnownOdometer
              ));
            }
          })
          .catch(() => {
            if (!cancelled) setLatestCumulativeTripKm(null);
          });
        return () => { cancelled = true; };
      }
      return undefined;
    }
    window.addEventListener(VEHICLE_DATA_CHANGED_EVENT, refreshTripMileage);
    window.addEventListener('focus', refreshTripMileage);
    return () => {
      window.removeEventListener(VEHICLE_DATA_CHANGED_EVENT, refreshTripMileage);
      window.removeEventListener('focus', refreshTripMileage);
    };
  }, [vehicle?._id, vehicle?.lastKnownOdometer, onVehicleUpdated]);

  function updateTyre(position, field, value) {
    setTyres((current) => current.map((tyre) => (
      tyre.position === position ? { ...tyre, [field]: value } : tyre
    )));
  }

  async function saveTyres(event) {
    event.preventDefault();
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const response = await api.updateVehicleTyres(vehicle._id, tyres.map((tyre) => ({
        ...tyre,
        installedOdometerKm: tyre.installedOdometerKm === '' ? null : Number(tyre.installedOdometerKm),
        startingTripKm: tyre.startingTripKm === '' ? null : Number(tyre.startingTripKm),
        manualMileageKm: null,
        manualTripMileageKm: null,
        expectedMileageKm: tyre.expectedMileageKm === '' ? null : Number(tyre.expectedMileageKm),
      })));
      onVehicleUpdated?.(response.data.vehicle);
      notifyVehicleDataChanged(vehicle._id);
      setMessage('Tyre details saved.');
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to save tyre details');
    } finally {
      setSaving(false);
    }
  }

  if (!vehicle) return null;

  return (
    <form className="card" style={{ marginTop: 24 }} onSubmit={saveTyres}>
      <div className="tyre-details-header">
        <h3 className="section-title tyre-details-title">Tyre Details - {vehicle.vehicleNumber}</h3>
        <CumulativeTripKmBox latestCumulativeTripKm={latestCumulativeTripKm} />
        {periodControls && <div className="tyre-details-periods">{periodControls}</div>}
      </div>
      <p style={{ color: '#666', marginTop: -4 }}>
        Enter tyre numbers and ODO readings. Mileage is calculated using the vehicle's latest ODO and can be edited.
      </p>
      <div className="tyre-details-scroll">
        <table className="tyre-details-table">
          <colgroup>
            <col className="tyre-position-column" />
            <col className="tyre-text-column" />
            <col className="tyre-text-column" />
            <col className="tyre-numbers-column" />
            <col className="tyre-mileage-column" />
            <col className="tyre-mileage-column" />
            <col className="tyre-expected-column" />
          </colgroup>
          <thead>
            <tr>
              <th scope="col">Tyre Position</th>
              <th scope="col">Make / Model</th>
              <th scope="col">Store Name</th>
              <th scope="col">Tyre Numbers (1 &amp; 2)</th>
              <th scope="col">Installed ODO (km)/Starting Cumulative Trip KM</th>
              <th scope="col">Mileage upto now (km)/Trip Mileage upto now</th>
              <th scope="col">Expected Mileage (km)</th>
            </tr>
          </thead>
          <tbody>
            {tyres.map((tyre) => (
              <tr key={tyre.position}>
                <th scope="row">{VEHICLE_TYRE_POSITIONS[tyre.position - 1]}</th>
                <td data-label="Make / Model">
                  <input
                    id={`tyre-make-model-${tyre.position}`}
                    className="tyre-details-input"
                    aria-label={`Make / Model for ${VEHICLE_TYRE_POSITIONS[tyre.position - 1]}`}
                    value={tyre.tyreMakeModel}
                    maxLength={100}
                    onChange={(event) => updateTyre(tyre.position, 'tyreMakeModel', event.target.value)}
                  />
                </td>
                <td data-label="Store Name">
                  <input
                    id={`tyre-store-name-${tyre.position}`}
                    className="tyre-details-input"
                    aria-label={`Store Name for ${VEHICLE_TYRE_POSITIONS[tyre.position - 1]}`}
                    value={tyre.storeName}
                    maxLength={100}
                    onChange={(event) => updateTyre(tyre.position, 'storeName', event.target.value)}
                  />
                </td>
                <td data-label="Tyre Numbers">
                  <div className="tyre-number-fields">
                    <label className="tyre-number-field">
                      <input
                        id={`tyre-number-${tyre.position}`}
                        className="tyre-details-input"
                        aria-label={`Tyre Number 1 for ${VEHICLE_TYRE_POSITIONS[tyre.position - 1]}`}
                        value={tyre.tyreNumber}
                        maxLength={MAX_TYRE_NUMBER_LENGTH}
                        onChange={(event) => updateTyre(tyre.position, 'tyreNumber', event.target.value)}
                      />
                    </label>
                    <label className="tyre-number-field">
                      <input
                        id={`tyre-number-2-${tyre.position}`}
                        className="tyre-details-input"
                        aria-label={`Tyre Number 2 for ${VEHICLE_TYRE_POSITIONS[tyre.position - 1]}`}
                        value={tyre.tyreNumber2}
                        maxLength={MAX_TYRE_NUMBER_LENGTH}
                        onChange={(event) => updateTyre(tyre.position, 'tyreNumber2', event.target.value)}
                      />
                    </label>
                  </div>
                </td>
                <td data-label="Installed ODO (km)/Starting Cumulative Trip KM">
                  <div className="tyre-split">
                    <input
                      id={`tyre-installed-odometer-${tyre.position}`}
                      className="tyre-details-input"
                      aria-label={`Installed ODO for ${VEHICLE_TYRE_POSITIONS[tyre.position - 1]} (km)`}
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={MAX_MILEAGE_DIGITS}
                      value={tyre.installedOdometerKm}
                      onChange={(event) => updateTyre(
                        tyre.position,
                        'installedOdometerKm',
                        mileageInputValue(event.target.value)
                      )}
                    />
                    <span aria-hidden="true">/</span>
                    <input
                      id={`tyre-starting-trip-${tyre.position}`}
                      className="tyre-details-input"
                      aria-label={`Starting Cumulative Trip KM for ${VEHICLE_TYRE_POSITIONS[tyre.position - 1]}`}
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={MAX_MILEAGE_DIGITS}
                      value={tyre.startingTripKm}
                      onChange={(event) => updateTyre(
                        tyre.position,
                        'startingTripKm',
                        mileageInputValue(event.target.value)
                      )}
                    />
                  </div>
                </td>
                <td data-label="Mileage upto now (km)/Trip Mileage upto now">
                  <div className="tyre-split">
                    <input
                      id={`tyre-mileage-${tyre.position}`}
                      className="tyre-details-input"
                      aria-label={`Mileage upto now for ${VEHICLE_TYRE_POSITIONS[tyre.position - 1]} (km)`}
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={MAX_MILEAGE_DIGITS}
                      value={mileageUntilNow(tyre, latestOdometerKm)}
                      placeholder="Calculated automatically"
                      readOnly
                    />
                    <span aria-hidden="true">/</span>
                    <input
                      id={`tyre-trip-mileage-${tyre.position}`}
                      className="tyre-details-input"
                      aria-label={`Trip Mileage upto now for ${VEHICLE_TYRE_POSITIONS[tyre.position - 1]} (km)`}
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={MAX_MILEAGE_DIGITS}
                      value={tripMileageUntilNow(tyre, latestCumulativeTripKm)}
                      placeholder="Calculated automatically"
                      readOnly
                    />
                  </div>
                </td>
                <td data-label="Expected Mileage (km)">
                  <input
                    id={`tyre-expected-mileage-${tyre.position}`}
                    className="tyre-details-input"
                    aria-label={`Expected Mileage for ${VEHICLE_TYRE_POSITIONS[tyre.position - 1]} (km)`}
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={MAX_MILEAGE_DIGITS}
                    value={tyre.expectedMileageKm}
                    onChange={(event) => updateTyre(
                      tyre.position,
                      'expectedMileageKm',
                      mileageInputValue(event.target.value)
                    )}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {error && <p className="error-text">{error}</p>}
      {message && <p role="status" style={{ color: '#2f855a' }}>{message}</p>}
      <button className="btn" type="submit" disabled={saving}>
        {saving ? 'Saving...' : 'Save Tyre Details'}
      </button>
    </form>
  );
}
