import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as api from '../../api/api';
import { buildTollVerificationRows } from '@kps/shared';
import { formatVerificationDate } from './dieselVerificationData';

const tollAmountFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function errorMessage(error, fallback = 'Failed to calculate toll charges from this document.') {
  return error.response?.data?.error
    || (error.name !== 'AxiosError' && error.message)
    || fallback;
}

export default function TollChargeCalculationSection({ vehicles, selectedVehicleId, month }) {
  const [file, setFile] = useState(null);
  const [documentRecords, setDocumentRecords] = useState(null);
  const [trips, setTrips] = useState([]);
  const [tripsLoading, setTripsLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [tripError, setTripError] = useState('');
  const fileInputRef = useRef(null);

  const vehicleId = selectedVehicleId
    && vehicles.some((vehicle) => String(vehicle._id) === String(selectedVehicleId))
    ? selectedVehicleId
    : String(vehicles[0]?._id || '');
  const selectedVehicle = vehicles.find((vehicle) => String(vehicle._id) === String(vehicleId));

  useEffect(() => {
    let active = true;
    if (!vehicleId) {
      setTrips([]);
      setTripsLoading(false);
      setTripError('');
      return () => {
        active = false;
      };
    }

    setTrips([]);
    setTripsLoading(true);
    setTripError('');
    api.listTripsForVehicle(vehicleId)
      .then((response) => {
        if (active) setTrips(response.data.trips || []);
      })
      .catch((requestError) => {
        if (active) setTripError(errorMessage(requestError, 'Failed to load trips for toll calculation.'));
      })
      .finally(() => {
        if (active) setTripsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [vehicleId]);

  const rows = useMemo(() => (
    documentRecords
      ? buildTollVerificationRows(trips, month, documentRecords, selectedVehicle?.vehicleNumber)
      : []
  ), [trips, month, documentRecords, selectedVehicle?.vehicleNumber]);

  function clearFile() {
    setFile(null);
    setDocumentRecords(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (!file) return;

    setBusy(true);
    setError('');
    setDocumentRecords(null);
    try {
      const response = await api.calculateTollCharges(file);
      if (!Array.isArray(response.data.records)) {
        throw new Error('The toll statement response did not contain transaction records.');
      }
      setDocumentRecords(response.data.records);
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card toll-charge-calculation" aria-labelledby="toll-charge-calculation-title">
      <h4 id="toll-charge-calculation-title" className="section-title" style={{ marginTop: 0 }}>
        Toll Charge Calculation
      </h4>
      <p>
        Upload a toll statement to compare its charges with {selectedVehicle?.vehicleNumber || 'the selected vehicle'}&apos;s trips
        for {month}. The document is processed for this calculation only; no driver or trip records are changed.
      </p>
      <form onSubmit={handleSubmit} style={{ display: 'flex', alignItems: 'end', gap: 12, flexWrap: 'wrap' }}>
        <div className="field" style={{ minWidth: 260 }}>
          <label htmlFor="toll-charge-file">Toll statement (PDF, Excel .xls/.xlsx, or CSV)</label>
          <input
            id="toll-charge-file"
            ref={fileInputRef}
            type="file"
            accept=".pdf,.xls,.xlsx,.csv,application/pdf,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
            required
            onChange={(event) => {
              setFile(event.target.files?.[0] || null);
              setDocumentRecords(null);
              setError('');
            }}
          />
          <small>
            Include a transaction date or Txn time and an Amount, Debit, or Toll Amount/Charge column.
            Vehicle Number is optional. PDFs must contain selectable text.
          </small>
        </div>
        {file && (
          <button type="button" className="btn btn-secondary" onClick={clearFile} disabled={busy}>
            Remove selected file
          </button>
        )}
        <button type="submit" className="btn btn-primary" disabled={!file || busy}>
          {busy ? 'Calculating...' : 'Calculate Toll Charges'}
        </button>
      </form>

      {error && <p className="error-text" role="alert">{error}</p>}
      {tripError && <p className="error-text" role="alert">{tripError}</p>}
      {documentRecords && (
        <div className="toll-calculation-results" role="status" aria-live="polite">
          <h5>Trip comparison — {selectedVehicle?.vehicleNumber}</h5>
          <small className="verification-comparison-note">
            Document charges are summed from the previous trip&apos;s Load Turn date (inclusive) through the day before
            the current trip&apos;s Load Turn date. A vehicle&apos;s first recorded trip starts from the earliest dated toll record.
          </small>
          {tripsLoading ? <p>Loading trips...</p> : tripError ? null : rows.length === 0 ? (
            <p>No trips found for this vehicle in {month}.</p>
          ) : (
            <div className="verification-comparison-scroll">
              <table className="verification-comparison-table toll-calculation-table">
                <thead>
                  <tr>
                    <th>S.No</th>
                    <th>Loading</th>
                    <th>Unloading</th>
                    <th>Unloading Date</th>
                    <th>Toll Calculation (Document)</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, index) => (
                    <tr key={row.id}>
                      <td data-label="S.No">{index + 1}</td>
                      <td data-label="Loading">{row.loading || '—'}</td>
                      <td data-label="Unloading">{row.unloading || '—'}</td>
                      <td data-label="Unloading Date">{formatVerificationDate(row.unloadingDate)}</td>
                      <td data-label="Toll Calculation (Document)">
                        {row.tollFromDocument == null ? '—' : tollAmountFormatter.format(row.tollFromDocument)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
