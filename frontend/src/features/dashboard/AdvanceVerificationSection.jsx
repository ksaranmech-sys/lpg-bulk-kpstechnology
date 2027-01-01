import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as api from '../../api/api';
import { previousMonth } from '@kps/shared';
import {
  buildAdvanceVerificationRows,
  formatVerificationAmount,
} from './advanceVerificationData';
import { formatVerificationDate } from './dieselVerificationData';
import { getUploadsKey, readCalculationState, saveUploadCalculationState } from './verificationStorage';

const cellStyle = { padding: '8px 10px', textAlign: 'left', borderBottom: '1px solid var(--border)' };
const REFRESH_INTERVAL_MS = 30_000;
const ADVANCE_SAMPLE_TYPE = 'Advance statement sample';

function currentMonth() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function previousMonthKey(key) {
  const [year, monthNumber] = key.split('-').map(Number);
  return previousMonth(new Date(year, monthNumber - 1, 1));
}

function nextMonthKey(key) {
  const [year, monthNumber] = key.split('-').map(Number);
  const date = new Date(Date.UTC(year, monthNumber, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

// A trip's advances can be filed in the previous or next month's statement, so all three are loaded.
function loadStatementsAround(vehicleId, month) {
  return Promise.all([
    api.listAdvanceVerifications({ vehicleId, month }),
    api.listAdvanceVerifications({ vehicleId, month: previousMonthKey(month) }),
    api.listAdvanceVerifications({ vehicleId, month: nextMonthKey(month) }),
  ]).then(([current, previous, next]) => ({
    monthUploads: current.data.uploads || [],
    previousUploads: previous.data.uploads || [],
    nextUploads: next.data.uploads || [],
  }));
}

function errorMessage(error, fallback) {
  return error.response?.data?.error || fallback;
}

export default function AdvanceVerificationSection({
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
  const [nextMonthUploads, setNextMonthUploads] = useState([]);
  const [selectedUploadId, setSelectedUploadId] = useState('');
  const [calculatedUploadId, setCalculatedUploadId] = useState('');
  const [trips, setTrips] = useState([]);
  const [dataLoading, setDataLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [downloadingId, setDownloadingId] = useState('');
  const [deletingId, setDeletingId] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [advanceSample, setAdvanceSample] = useState(null);
  const [downloadingSample, setDownloadingSample] = useState(false);
  const fileInputRef = useRef(null);

  useEffect(() => {
    let active = true;
    api.getMeta()
      .then((response) => {
        const samples = (response.data.verificationSamples || [])
          .filter((sample) => sample.sampleType === ADVANCE_SAMPLE_TYPE);
        if (active) setAdvanceSample(samples[samples.length - 1] || null);
      })
      .catch(() => { if (active) setAdvanceSample(null); });
    return () => { active = false; };
  }, []);

  async function downloadAdvanceSample() {
    setDownloadingSample(true);
    setError('');
    try {
      const response = await api.downloadVerificationSample(advanceSample.id);
      const url = URL.createObjectURL(response.data);
      const link = document.createElement('a');
      link.href = url;
      link.download = advanceSample.originalName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (downloadError) {
      setError(errorMessage(downloadError, 'Failed to download the advance statement sample'));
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
      setNextMonthUploads([]);
      setSelectedUploadId('');
      setCalculatedUploadId('');
      setTrips([]);
      return undefined;
    }

    let active = true;
    let requestInFlight = false;
    setUploads([]);
    setPreviousMonthUploads([]);
    setNextMonthUploads([]);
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
        const [statements, tripResponse] = await Promise.all([
          loadStatementsAround(vehicleId, month),
          api.listTripsForVehicle(vehicleId),
        ]);
        const { monthUploads, previousUploads, nextUploads } = statements;
        if (active) {
          setUploads(monthUploads);
          setPreviousMonthUploads(previousUploads);
          setNextMonthUploads(nextUploads);
          if (initialLoad) {
            const savedState = readCalculationState('advance', vehicleId, month);
            const savedUploadExists = monthUploads.some(
              (upload) => String(upload._id) === savedState.selectedUploadId
            );
            const nextUploadId = savedUploadExists
              ? savedState.selectedUploadId
              : String(monthUploads[0]?._id || '');
            const nextUploadsKey = getUploadsKey([...previousUploads, ...monthUploads, ...nextUploads]);
            const nextCalculatedKey = savedState.calculatedUploadId === nextUploadsKey ? nextUploadsKey : '';
            setSelectedUploadId(nextUploadId);
            setCalculatedUploadId(nextCalculatedKey);
            saveUploadCalculationState('advance', vehicleId, month, nextUploadId, nextCalculatedKey);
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
        if (active) setError(errorMessage(requestError, 'Failed to load advance verification data'));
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

  const calculationUploads = useMemo(
    () => [...previousMonthUploads, ...uploads, ...nextMonthUploads],
    [previousMonthUploads, uploads, nextMonthUploads]
  );
  const uploadsKey = getUploadsKey(calculationUploads);
  const calculationReady = calculationUploads.length > 0 && String(calculatedUploadId) === uploadsKey;
  const rows = useMemo(
    () => calculationReady
      ? buildAdvanceVerificationRows(
        trips,
        month,
        calculationUploads,
        selectedVehicle?.vehicleNumber,
        selectedVehicle?.driverMobile
      )
      : [],
    [trips, month, calculationReady, calculationUploads, selectedVehicle?.vehicleNumber, selectedVehicle?.driverMobile]
  );
  const totals = useMemo(() => {
    const sumOf = (key) => {
      const values = rows.map((row) => row[key]).filter((value) => value != null);
      return values.length ? values.reduce((sum, value) => sum + Number(value), 0) : null;
    };
    return {
      advancesAdded: sumOf('advancesAdded'),
      advanceFromDocument: sumOf('advanceFromDocument'),
      advanceVehicleTotal: sumOf('advanceVehicleTotal'),
    };
  }, [rows]);

  async function handleUpload(event) {
    event.preventDefault();
    if (!file || !vehicleId) return;

    setSaving(true);
    setError('');
    setMessage('');
    try {
      const response = await api.createAdvanceVerification({ vehicleId, month }, file);
      const createdUpload = response.data.upload;
      clearSelectedFile();
      if (createdUpload) {
        setUploads((current) => [
          createdUpload,
          ...current.filter((upload) => String(upload._id) !== String(createdUpload._id)),
        ]);
        setSelectedUploadId(String(createdUpload._id));
        saveUploadCalculationState('advance', vehicleId, month, String(createdUpload._id));
      }
      setCalculatedUploadId('');
      setMessage('Monthly advance statement uploaded.');
      try {
        const uploadResponse = await api.listAdvanceVerifications({ vehicleId, month });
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
      setError(errorMessage(uploadError, 'Failed to upload advance statement'));
    } finally {
      setSaving(false);
    }
  }

  async function calculateAllUploads() {
    if (!calculationUploads.length) return;

    setDataLoading(true);
    setError('');
    setMessage('');
    try {
      const [statements, tripResponse] = await Promise.all([
        loadStatementsAround(vehicleId, month),
        api.listTripsForVehicle(vehicleId),
      ]);
      const { monthUploads, previousUploads, nextUploads } = statements;
      const freshCalculationUploads = [...previousUploads, ...monthUploads, ...nextUploads];

      if (freshCalculationUploads.some((upload) => !Array.isArray(upload.advanceRecords))) {
        setError('One or more advance statements do not contain transaction records.');
        return;
      }
      if (!freshCalculationUploads.length) {
        setUploads([]);
        setPreviousMonthUploads([]);
        setNextMonthUploads([]);
        setSelectedUploadId('');
        setCalculatedUploadId('');
        saveUploadCalculationState('advance', vehicleId, month, '');
        setMessage('No advance statements are available to calculate.');
        return;
      }

      setUploads(monthUploads);
      setPreviousMonthUploads(previousUploads);
      setNextMonthUploads(nextUploads);
      setTrips(tripResponse.data.trips || []);

      const retainedUploadId = monthUploads.some(
        (upload) => String(upload._id) === String(selectedUploadId)
      )
        ? String(selectedUploadId)
        : String(monthUploads[0]?._id || '');
      const freshUploadsKey = getUploadsKey(freshCalculationUploads);
      setSelectedUploadId(retainedUploadId);
      setCalculatedUploadId(freshUploadsKey);
      saveUploadCalculationState('advance', vehicleId, month, retainedUploadId, freshUploadsKey);
      setMessage('Advance verification recalculated.');
    } catch (calculationError) {
      setError(errorMessage(calculationError, 'Failed to recalculate advance verification'));
    } finally {
      setDataLoading(false);
    }
  }

  async function downloadUpload(upload) {
    setDownloadingId(upload._id);
    setError('');
    try {
      const response = await api.downloadAdvanceVerificationFile(upload._id);
      const url = URL.createObjectURL(response.data);
      const link = document.createElement('a');
      link.href = url;
      link.download = upload.originalName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (downloadError) {
      setError(errorMessage(downloadError, 'Failed to download advance statement'));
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
      await api.deleteAdvanceVerification(upload._id);
      const remainingUploads = uploads.filter((entry) => String(entry._id) !== String(upload._id));
      setUploads(remainingUploads);
      const nextUploadId = String(selectedUploadId) === String(upload._id)
        ? String(remainingUploads[0]?._id || '')
        : String(selectedUploadId);
      setSelectedUploadId(nextUploadId);
      setCalculatedUploadId('');
      saveUploadCalculationState('advance', vehicleId, month, nextUploadId);
      setMessage('Advance statement deleted.');
    } catch (deleteError) {
      setError(errorMessage(deleteError, 'Failed to delete advance statement'));
    } finally {
      setDeletingId('');
    }
  }

  return (
    <section className={hideHeading ? '' : 'card'} aria-labelledby={hideHeading ? undefined : 'advance-verification-title'} style={hideHeading ? undefined : { order: 9999 }}>
      {!hideHeading && (
        <h3 id="advance-verification-title" className="section-title" style={{ marginTop: 0 }}>
          Advance Verification
        </h3>
      )}
      {vehiclesLoading ? <p>Loading vehicles...</p> : vehicles.length === 0 ? (
        <p style={{ margin: 0, color: '#666' }}>No vehicles available for advance verification.</p>
      ) : (
        <>
          {!hideVehicleSelector && !hideMonthSelector && (
            <div style={{ display: 'flex', alignItems: 'end', gap: 14, flexWrap: 'wrap' }}>
              <div className="field" style={{ minWidth: 220 }}>
                <label htmlFor="advance-verification-vehicle">Select Vehicle</label>
                <select
                  id="advance-verification-vehicle"
                  value={vehicleId}
                  onChange={(event) => {
                    setVehicleId(event.target.value);
                    clearSelectedFile();
                    setMessage('');
                    setError('');
                  }}
                >
                  {vehicles.map((vehicle) => (
                    <option key={vehicle._id} value={String(vehicle._id)}>
                      {vehicle.vehicleNumber}{vehicle.driverName ? ` | ${vehicle.driverName}` : ''}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="advance-verification-month">Report Month</label>
                <input
                  id="advance-verification-month"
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
            Saved advance statements — {month}
          </h5>
          {advanceSample && (
            <div className="toll-saved-item toll-saved-item--end">
              <span className="toll-saved-name">
                Sample: <strong>{advanceSample.originalName}</strong>
              </span>
              <span className="toll-saved-actions">
                <button type="button" className="btn btn-primary" onClick={downloadAdvanceSample} disabled={downloadingSample}>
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
            <label htmlFor="advance-verification-file">Monthly advance statement (PDF, Excel .xls/.xlsx, or CSV)</label>
            <div className="toll-upload-row">
              <input
                id="advance-verification-file"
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
              disabled={!calculationUploads.length || dataLoading || Boolean(downloadingId) || Boolean(deletingId)}
            >
              Calculate Advance Verification
            </button>
          </div>
          {dataLoading ? <p>Loading trips and statements...</p> : calculationUploads.length === 0 ? (
            <p style={{ color: '#666' }}>Upload or select an advance statement to calculate this comparison.</p>
          ) : !calculationReady ? (
            <p style={{ color: '#666' }}>Calculate the advance verification to use all saved statements.</p>
          ) : rows.length === 0 ? (
            <p style={{ color: '#666' }}>No trips found for this vehicle in {month}.</p>
          ) : (
            <div className="verification-comparison-scroll">
              <table className="verification-comparison-table advance-comparison-table">
                <thead>
                  <tr>
                    <th style={cellStyle}>S.No</th>
                    <th style={cellStyle}>Load Turn</th>
                    <th style={cellStyle}>Loading</th>
                    <th style={cellStyle}>Unloading</th>
                    <th style={cellStyle}>Unloading Date</th>
                    <th style={cellStyle}>Advance (Driver)</th>
                    <th style={cellStyle}>Advance (Bank)</th>
                    <th style={cellStyle}>Advance Vehicle(Total)</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, index) => (
                    <tr key={row.id}>
                      <td data-label="S.No" style={cellStyle}>{index + 1}</td>
                      <td data-label="Load Turn" style={cellStyle}>{formatVerificationDate(row.previousLoadTurnDate)}</td>
                      <td data-label="Loading" style={cellStyle}>{row.loading || '—'}</td>
                      <td data-label="Unloading" style={cellStyle}>{row.unloading || '—'}</td>
                      <td data-label="Unloading Date" style={cellStyle}>{formatVerificationDate(row.unloadingDate)}</td>
                      <td data-label="Advance (Driver)" style={cellStyle}>{formatVerificationAmount(row.advancesAdded)}</td>
                      <td data-label="Advance (Bank)" style={cellStyle}>{formatVerificationAmount(row.advanceFromDocument)}</td>
                      <td data-label="Advance Vehicle(Total)" style={cellStyle}>{formatVerificationAmount(row.advanceVehicleTotal)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr style={{ fontWeight: 700 }}>
                    <td colSpan={5} style={cellStyle}>Total</td>
                    <td data-label="Advance (Driver)" style={cellStyle}>{formatVerificationAmount(totals.advancesAdded)}</td>
                    <td data-label="Advance (Bank)" style={cellStyle}>{formatVerificationAmount(totals.advanceFromDocument)}</td>
                    <td data-label="Advance Vehicle(Total)" style={cellStyle}>{formatVerificationAmount(totals.advanceVehicleTotal)}</td>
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
