import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as api from '../../api/api';
import SearchableVehicleSelect from '../../components/SearchableVehicleSelect';
import { previousMonth } from '@kps/shared';
import {
  buildDieselVerificationRows,
  formatVerificationAmount,
  formatVerificationDate,
  formatVerificationKilometres,
  formatVerificationLitres,
  formatVerificationMileage,
} from './dieselVerificationData';
import { getUploadsKey, readCalculationState, saveUploadCalculationState } from './verificationStorage';

const cellStyle = { padding: '8px 10px', textAlign: 'left', borderBottom: '1px solid var(--border)' };
const REFRESH_INTERVAL_MS = 30_000;
const DIESEL_SAMPLE_TYPE = 'Diesel Statement Sample';

function currentMonth() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function previousMonthKey(key) {
  const [year, monthNumber] = key.split('-').map(Number);
  return previousMonth(new Date(year, monthNumber - 1, 1));
}

function errorMessage(error, fallback) {
  return error.response?.data?.error || fallback;
}

export default function DieselVerificationSection({
  vehicles,
  loading: vehiclesLoading,
  selectedVehicleId: controlledVehicleId,
  month: controlledMonth,
  onSelectedVehicleId,
  onMonth,
  hideVehicleSelector = false,
  hideMonthSelector = false,
  hideHeading = false,
}) {
  const [internalVehicleId, setInternalVehicleId] = useState('');
  const [internalMonth, setInternalMonth] = useState(currentMonth);
  const selectedVehicleId = controlledVehicleId ?? internalVehicleId;
  const month = controlledMonth ?? internalMonth;
  const [file, setFile] = useState(null);
  const [uploads, setUploads] = useState([]);
  const [previousMonthUploads, setPreviousMonthUploads] = useState([]);
  const [selectedUploadId, setSelectedUploadId] = useState('');
  const [calculatedUploadId, setCalculatedUploadId] = useState('');
  const [trips, setTrips] = useState([]);
  const [dataLoading, setDataLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [downloadingId, setDownloadingId] = useState('');
  const [deletingId, setDeletingId] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [dieselSample, setDieselSample] = useState(null);
  const [downloadingSample, setDownloadingSample] = useState(false);
  const fileInputRef = useRef(null);

  useEffect(() => {
    let active = true;
    api.getMeta()
      .then((response) => {
        const samples = (response.data.verificationSamples || [])
          .filter((sample) => sample.sampleType === DIESEL_SAMPLE_TYPE);
        if (active) setDieselSample(samples[samples.length - 1] || null);
      })
      .catch(() => { if (active) setDieselSample(null); });
    return () => { active = false; };
  }, []);

  async function downloadDieselSample() {
    setDownloadingSample(true);
    setError('');
    try {
      const response = await api.downloadVerificationSample(dieselSample.id);
      const url = URL.createObjectURL(response.data);
      const link = document.createElement('a');
      link.href = url;
      link.download = dieselSample.originalName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (downloadError) {
      setError(errorMessage(downloadError, 'Failed to download the diesel statement sample'));
    } finally {
      setDownloadingSample(false);
    }
  }

  function clearSelectedFile() {
    setFile(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  const vehicleId = selectedVehicleId && vehicles.some((vehicle) => String(vehicle._id) === selectedVehicleId)
    ? selectedVehicleId
    : String(vehicles[0]?._id || '');
  const selectedVehicle = vehicles.find((vehicle) => String(vehicle._id) === vehicleId);

  useEffect(() => {
    const validId = vehicles.some((vehicle) => String(vehicle._id) === String(selectedVehicleId))
      ? selectedVehicleId
      : String(vehicles[0]?._id || '');
    if (onSelectedVehicleId) onSelectedVehicleId(validId);
    else setInternalVehicleId(validId);
  }, [vehicles, selectedVehicleId, onSelectedVehicleId]);

  function setVehicleId(nextId) {
    if (onSelectedVehicleId) onSelectedVehicleId(nextId);
    else setInternalVehicleId(nextId);
  }

  function setReportMonth(nextMonth) {
    if (onMonth) onMonth(nextMonth);
    else setInternalMonth(nextMonth);
  }

  useEffect(() => {
    if (!vehicleId || !month) {
      setUploads([]);
      setPreviousMonthUploads([]);
      setSelectedUploadId('');
      setCalculatedUploadId('');
      setTrips([]);
      return undefined;
    }

    let active = true;
    let requestInFlight = false;
    setUploads([]);
    setPreviousMonthUploads([]);
    setSelectedUploadId('');
    setCalculatedUploadId('');
    setTrips([]);

    async function refreshData(initialLoad = false) {
      if (!active || requestInFlight || document.visibilityState === 'hidden') return;
      requestInFlight = true;
      if (initialLoad) {
        setDataLoading(true);
        setError('');
      }

      try {
        const [uploadResponse, previousUploadResponse, tripResponse] = await Promise.all([
          api.listDieselVerifications({ vehicleId, month }),
          api.listDieselVerifications({ vehicleId, month: previousMonthKey(month) }),
          api.listTripsForVehicle(vehicleId),
        ]);
        const monthUploads = uploadResponse.data.uploads || [];
        const lastMonthUploads = previousUploadResponse.data.uploads || [];
        if (active) {
          setUploads(monthUploads);
          setPreviousMonthUploads(lastMonthUploads);
          if (initialLoad) {
            const savedState = readCalculationState('diesel', vehicleId, month);
            const savedUploadExists = monthUploads.some(
              (upload) => String(upload._id) === savedState.selectedUploadId
            );
            const nextUploadId = savedUploadExists
              ? savedState.selectedUploadId
              : String(monthUploads[0]?._id || '');
            const nextUploadsKey = getUploadsKey([...lastMonthUploads, ...monthUploads]);
            const nextCalculatedKey = savedState.calculatedUploadId === nextUploadsKey ? nextUploadsKey : '';
            setSelectedUploadId(nextUploadId);
            setCalculatedUploadId(nextCalculatedKey);
            saveUploadCalculationState('diesel', vehicleId, month, nextUploadId, nextCalculatedKey);
          } else {
            setSelectedUploadId((current) => (
              monthUploads.some((upload) => String(upload._id) === String(current))
                ? current
                : String(monthUploads[0]?._id || '')
            ));
          }
          setTrips(tripResponse.data.trips || []);
          setError('');
        }
      } catch (requestError) {
        if (active) setError(errorMessage(requestError, 'Failed to load diesel verification data'));
      } finally {
        requestInFlight = false;
        if (active) setDataLoading(false);
      }
    }

    function refreshOnFocus() {
      refreshData();
    }

    refreshData(true);
    const intervalId = window.setInterval(() => refreshData(), REFRESH_INTERVAL_MS);
    window.addEventListener('focus', refreshOnFocus);

    return () => {
      active = false;
      window.clearInterval(intervalId);
      window.removeEventListener('focus', refreshOnFocus);
    };
  }, [vehicleId, month]);

  const selectedUpload = uploads.find((upload) => String(upload._id) === String(selectedUploadId));
  const calculationUploads = useMemo(
    () => [...previousMonthUploads, ...uploads],
    [previousMonthUploads, uploads]
  );
  const uploadsKey = getUploadsKey(calculationUploads);
  const calculationReady = uploads.length > 0 && String(calculatedUploadId) === uploadsKey;
  const rows = useMemo(
    () => calculationReady
      ? buildDieselVerificationRows(trips, month, calculationUploads, selectedVehicle?.vehicleNumber)
      : [],
    [trips, month, calculationReady, calculationUploads, selectedVehicle?.vehicleNumber]
  );
  const totals = useMemo(() => {
    const sumOf = (key) => {
      const values = rows.map((row) => row[key]).filter((value) => value != null);
      return values.length ? values.reduce((sum, value) => sum + Number(value), 0) : null;
    };
    return {
      dieselForTrip: sumOf('dieselForTrip'),
      tripDiesel: sumOf('tripDiesel'),
      dieselFromDocument: sumOf('dieselFromDocument'),
      defAmountFromDocument: sumOf('defAmountFromDocument'),
    };
  }, [rows]);

  async function handleUpload(event) {
    event.preventDefault();
    if (!file || !vehicleId) return;

    setSaving(true);
    setError('');
    setMessage('');
    try {
      const response = await api.createDieselVerification({ vehicleId, month }, file);
      const createdUpload = response.data.upload;
      clearSelectedFile();
      if (createdUpload) {
        setUploads((current) => [
          createdUpload,
          ...current.filter((upload) => String(upload._id) !== String(createdUpload._id)),
        ]);
        setSelectedUploadId(String(createdUpload._id));
        saveUploadCalculationState('diesel', vehicleId, month, String(createdUpload._id));
      }
      setCalculatedUploadId('');
      setMessage('Monthly fuel statement uploaded.');
      try {
        const uploadResponse = await api.listDieselVerifications({ vehicleId, month });
        const monthUploads = uploadResponse.data.uploads || [];
        const refreshedUploads = createdUpload
          && !monthUploads.some((upload) => String(upload._id) === String(createdUpload._id))
          ? [createdUpload, ...monthUploads]
          : monthUploads;
        setUploads(refreshedUploads);
        setSelectedUploadId(String(createdUpload?._id || refreshedUploads[0]?._id || ''));
      } catch (refreshError) {
        setError(`The statement was uploaded, but its list could not be refreshed: ${errorMessage(refreshError, 'Request failed')}`);
      }
    } catch (uploadError) {
      setError(errorMessage(uploadError, 'Failed to upload diesel statement'));
    } finally {
      setSaving(false);
    }
  }

  function calculateAllUploads() {
    if (!uploads.length) return;
    if (calculationUploads.some((upload) => !Array.isArray(upload.dieselRecords) || !Array.isArray(upload.defRecords))) {
      setError('One or more diesel statements do not contain transaction records.');
      return;
    }
    setError('');
    setMessage('');
    setCalculatedUploadId(uploadsKey);
    saveUploadCalculationState('diesel', vehicleId, month, String(selectedUploadId), uploadsKey);
  }

  async function downloadUpload(upload) {
    setDownloadingId(upload._id);
    setError('');
    try {
      const response = await api.downloadDieselVerificationFile(upload._id);
      const url = URL.createObjectURL(response.data);
      const link = document.createElement('a');
      link.href = url;
      link.download = upload.originalName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (downloadError) {
      setError(errorMessage(downloadError, 'Failed to download diesel statement'));
    } finally {
      setDownloadingId('');
    }
  }

  async function deleteUpload(upload) {
    if (!window.confirm(`Delete "${upload.originalName}"? This cannot be undone.`)) return;

    setDeletingId(upload._id);
    setError('');
    setMessage('');
    try {
      await api.deleteDieselVerification(upload._id);
      const remainingUploads = uploads.filter((entry) => String(entry._id) !== String(upload._id));
      setUploads(remainingUploads);
      const nextUploadId = String(selectedUploadId) === String(upload._id)
        ? String(remainingUploads[0]?._id || '')
        : String(selectedUploadId);
      setSelectedUploadId(nextUploadId);
      setCalculatedUploadId('');
      saveUploadCalculationState('diesel', vehicleId, month, nextUploadId);
      setMessage('Diesel statement deleted.');
    } catch (deleteError) {
      setError(errorMessage(deleteError, 'Failed to delete diesel statement'));
    } finally {
      setDeletingId('');
    }
  }

  return (
    <section className={hideHeading ? '' : 'card'} aria-labelledby={hideHeading ? undefined : 'diesel-verification-title'} style={hideHeading ? undefined : { order: 9999 }}>
      {!hideHeading && (
        <h3 id="diesel-verification-title" className="section-title" style={{ marginTop: 0 }}>
          Diesel Verification &amp; DEF
        </h3>
      )}
      {vehiclesLoading ? <p>Loading vehicles...</p> : vehicles.length === 0 ? (
        <p style={{ margin: 0, color: '#666' }}>No vehicles available for diesel verification.</p>
      ) : (
        <>
          {!hideVehicleSelector && !hideMonthSelector && (
            <div style={{ display: 'flex', alignItems: 'end', gap: 14, flexWrap: 'wrap' }}>
              <div className="field" style={{ minWidth: 220 }}>
                <label htmlFor="diesel-verification-vehicle">Select Vehicle</label>
                <SearchableVehicleSelect
                  id="diesel-verification-vehicle"
                  vehicles={vehicles}
                  value={vehicleId}
                  onChange={(nextVehicleId) => {
                    setVehicleId(nextVehicleId);
                    clearSelectedFile();
                    setMessage('');
                    setError('');
                  }}
                  getOptionLabel={(vehicle) => (
                    `${vehicle.vehicleNumber}${vehicle.driverName ? ` | ${vehicle.driverName}` : ''}`
                  )}
                />
              </div>
              <div className="field">
                <label htmlFor="diesel-verification-month">Report Month</label>
                <input
                  id="diesel-verification-month"
                  type="month"
                  required
                  value={month}
                  onChange={(event) => {
                    setReportMonth(event.target.value);
                    clearSelectedFile();
                    setMessage('');
                    setError('');
                  }}
                />
              </div>
            </div>
          )}

          <div className="verification-card" style={{ minHeight: 'auto' }}>
          <h5 className="section-title" style={{ margin: 0 }}>
            Saved diesel statements — {month}
          </h5>
          {dieselSample && (
            <div className="toll-saved-item toll-saved-item--end">
              <span className="toll-saved-name">
                Sample: <strong>{dieselSample.originalName}</strong>
              </span>
              <span className="toll-saved-actions">
                <button type="button" className="btn btn-primary" onClick={downloadDieselSample} disabled={downloadingSample}>
                  {downloadingSample ? 'Downloading...' : 'Download ↓'}
                </button>
              </span>
            </div>
          )}
          {dataLoading ? <p>Loading saved statements...</p> : uploads.length === 0 ? (
            <p style={{ color: '#666', margin: '8px 0 0' }}>No statements uploaded for {selectedVehicle?.vehicleNumber} in this month.</p>
          ) : (
            <ul className="toll-saved-list">
              {uploads.map((upload) => (
                <li key={upload._id} className="toll-saved-item">
                  <span className="toll-saved-name">{upload.originalName}</span>
                  <span className="toll-saved-actions">
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => downloadUpload(upload)}
                      disabled={Boolean(downloadingId) || Boolean(deletingId)}
                    >
                      {downloadingId === upload._id ? 'Downloading...' : 'Download'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => deleteUpload(upload)}
                      disabled={Boolean(deletingId) || Boolean(downloadingId)}
                    >
                      {deletingId === upload._id ? 'Deleting...' : 'Delete'}
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          )}
          <form onSubmit={handleUpload} className="toll-upload-form" style={{ paddingTop: 16, borderTop: '1px solid #e3ecee' }}>
            <label htmlFor="diesel-verification-file">Monthly Diesel / DEF statement (PDF, Excel .xls/.xlsx, or CSV)</label>
            <div className="toll-upload-row">
              <input
                id="diesel-verification-file"
                ref={fileInputRef}
                type="file"
                accept=".pdf,.xls,.xlsx,.csv,application/pdf,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
                required
                onChange={(event) => setFile(event.target.files?.[0] || null)}
              />
              {file && (
                <button type="button" className="btn btn-secondary" onClick={clearSelectedFile} disabled={saving}>
                  Remove selected file
                </button>
              )}
              <button type="submit" className="btn btn-primary" disabled={!file || saving}>
                {saving ? 'Uploading...' : 'Upload Statement'}
              </button>
            </div>
          </form>

          {error && <p className="error-text" role="alert">{error}</p>}
          {message && <p role="status" style={{ color: '#257044' }}>{message}</p>}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, margin: '18px 0 8px' }}>
            <h5 className="section-title" style={{ margin: 0 }}>
              Trip comparison — {selectedVehicle?.vehicleNumber}
            </h5>
            <button
              type="button"
              className="btn btn-primary"
              style={{ flex: 'none' }}
              onClick={calculateAllUploads}
              disabled={!uploads.length || dataLoading || Boolean(downloadingId) || Boolean(deletingId)}
            >
              Calculate Diesel Verification
            </button>
          </div>
            {dataLoading ? <p>Loading trips and statements...</p> : !selectedUpload ? (
              <p style={{ color: '#666' }}>Upload or select a diesel statement to calculate this comparison.</p>
            ) : !calculationReady ? null : rows.length === 0 ? (
              <p style={{ color: '#666' }}>No trips found for this vehicle in {month}.</p>
            ) : (
              <div className="verification-comparison-scroll">
                <table className="verification-comparison-table diesel-comparison-table">
                <thead>
                  <tr>
                    <th style={cellStyle}>S.No</th>
                    <th style={cellStyle}>Load Turn</th>
                    <th style={cellStyle}>Loading</th>
                    <th style={cellStyle}>Unloading Location</th>
                    <th style={cellStyle}>Unloading</th>
                    <th style={cellStyle}>Odometer KM</th>
                    <th style={cellStyle}>Mileage</th>
                    <th style={cellStyle}>Diesel(Trip)</th>
                    <th style={cellStyle}>Diesel(Filled)</th>
                    <th style={cellStyle}>Diesel(Document)</th>
                    <th style={cellStyle}>DEF(Document)</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, index) => (
                    <tr key={row.id}>
                      <td data-label="S.No" style={cellStyle}>{index + 1}</td>
                      <td data-label="Load Turn" style={cellStyle}>{formatVerificationDate(row.previousLoadTurnDate)}</td>
                      <td data-label="Loading" style={cellStyle}>{row.loading || '—'}</td>
                      <td data-label="Unloading Location" style={cellStyle}>{row.unloading || '—'}</td>
                      <td data-label="Unloading" style={cellStyle}>{formatVerificationDate(row.unloadingDate)}</td>
                      <td data-label="Odometer KM" style={cellStyle}>{formatVerificationKilometres(row.tripKm)}</td>
                      <td data-label="Mileage" style={cellStyle}>{formatVerificationMileage(row.mileageKmPerLitre)}</td>
                      <td data-label="Diesel(Trip)" style={cellStyle}>{formatVerificationLitres(row.dieselForTrip)}</td>
                      <td data-label="Diesel(Filled)" style={cellStyle}>{formatVerificationLitres(row.tripDiesel)}</td>
                      <td data-label="Diesel(Document)" style={cellStyle}>{formatVerificationLitres(row.dieselFromDocument)}</td>
                      <td data-label="DEF(Document)" style={cellStyle}>{formatVerificationAmount(row.defAmountFromDocument)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr style={{ fontWeight: 700 }}>
                    <td colSpan={7} style={cellStyle}>Total</td>
                    <td data-label="Diesel(Trip)" style={cellStyle}>{formatVerificationLitres(totals.dieselForTrip)}</td>
                    <td data-label="Diesel(Filled)" style={cellStyle}>{formatVerificationLitres(totals.tripDiesel)}</td>
                    <td data-label="Diesel(Document)" style={cellStyle}>{formatVerificationLitres(totals.dieselFromDocument)}</td>
                    <td data-label="DEF(Document)" style={cellStyle}>{formatVerificationAmount(totals.defAmountFromDocument)}</td>
                  </tr>
                </tfoot>
                </table>
              </div>
            )}
        </>
      )}
    </section>
  );
}
