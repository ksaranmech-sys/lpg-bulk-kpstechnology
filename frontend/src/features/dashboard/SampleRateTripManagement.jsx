import React, { useEffect, useMemo, useState } from 'react';
import * as api from '../../api/api';
import SearchableVehicleSelect from '../../components/SearchableVehicleSelect';
import DashboardDisclosure from './DashboardDisclosure';
import RateManagement from './RateManagement';
import { getDashboardSelectionStorageKey } from './verificationStorage';
import { getCustomerId, getRecentMonths, monthLabel, requestError } from './verificationFormat';

export default function SampleRateTripManagement({ vehicles, loading, user, onRateApplied }) {
  const [selectedVehicleId, setSelectedVehicleId] = useState('');
  const [sampleFiles, setSampleFiles] = useState([]);
  const [sampleUploading, setSampleUploading] = useState(false);
  const [sampleDownloading, setSampleDownloading] = useState(false);
  const [deletingSampleId, setDeletingSampleId] = useState('');
  const [sampleMessage, setSampleMessage] = useState('');
  const [sampleError, setSampleError] = useState('');
  const [uploadedSamples, setUploadedSamples] = useState([]);
  const [selectedSampleId, setSelectedSampleId] = useState('');
  const [tripUploadFile, setTripUploadFile] = useState(null);
  const [uploadedTripStatements, setUploadedTripStatements] = useState([]);
  const [tripStatementListError, setTripStatementListError] = useState('');
  const [tripStatementDownloadingId, setTripStatementDownloadingId] = useState('');
  const [tripStatementDeletingId, setTripStatementDeletingId] = useState('');
  const [creatingTripId, setCreatingTripId] = useState('');
  const [tripUploading, setTripUploading] = useState(false);
  const [tripUploadMessage, setTripUploadMessage] = useState('');
  const [tripUploadError, setTripUploadError] = useState('');
  const [statementUploadVersion, setStatementUploadVersion] = useState(0);
  const selectableMonths = useMemo(() => getRecentMonths(new Date(), 4), []);
  const [month, setMonth] = useState(selectableMonths[1]);
  const [showTripArchive, setShowTripArchive] = useState(false);
  const [tripArchiveGroups, setTripArchiveGroups] = useState([]);
  const [tripArchiveLoading, setTripArchiveLoading] = useState(false);
  const selectionStorageKey = getDashboardSelectionStorageKey(vehicles);
  const vehicleId = vehicles.some((vehicle) => String(vehicle._id) === String(selectedVehicleId))
    ? String(selectedVehicleId)
    : String(vehicles[0]?._id || '');
  const selectedVehicle = vehicles.find((vehicle) => String(vehicle._id) === vehicleId);
  const customerId = getCustomerId(selectedVehicle);

  async function refreshSampleFiles(active = true) {
    try {
      const response = await api.getMeta();
      if (active) {
        const nextSamples = Array.isArray(response.data?.verificationSamples)
          ? response.data.verificationSamples
          : [];
        setUploadedSamples(nextSamples);
        setSelectedSampleId((currentId) => (
          nextSamples.some((sample) => sample.id === currentId)
            ? currentId
            : String(nextSamples[0]?.id || '')
        ));
      }
    } catch (error) {
      if (active) setUploadedSamples([]);
    }
  }

  useEffect(() => {
    let active = true;
    refreshSampleFiles(active);
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!vehicleId || !month) {
      setUploadedTripStatements([]);
      setTripStatementListError('');
      return undefined;
    }
    let active = true;
    api.listTripStatements({ vehicleId, month })
      .then((response) => {
        if (!active) return;
        setUploadedTripStatements(response.data?.uploads || []);
        setTripStatementListError('');
      })
      .catch((error) => {
        if (!active) return;
        setUploadedTripStatements([]);
        setTripStatementListError(requestError(error, 'Failed to load trip statements.'));
      });
    return () => {
      active = false;
    };
  }, [vehicleId, month, statementUploadVersion]);

  useEffect(() => {
    if (!showTripArchive || !vehicleId) {
      setTripArchiveGroups([]);
      return undefined;
    }
    let active = true;
    setTripArchiveLoading(true);
    // Lists the twelve months counting back from the current month, including the current month.
    const archiveMonths = getRecentMonths(new Date(), 12);
    Promise.all(archiveMonths.map((key) => (
      api.listTripStatements({ vehicleId, month: key })
        .then((response) => ({ month: key, statements: response.data?.uploads || [] }))
        .catch(() => ({ month: key, statements: [] }))
    )))
      .then((groups) => {
        if (active) setTripArchiveGroups(groups.filter((group) => group.statements.length > 0));
      })
      .finally(() => {
        if (active) setTripArchiveLoading(false);
      });
    return () => {
      active = false;
    };
  }, [showTripArchive, vehicleId, statementUploadVersion]);

  useEffect(() => {
    if (loading || vehicles.length === 0) return;
    const storedVehicleId = localStorage.getItem(`${selectionStorageKey}:vehicle`);
    const nextVehicleId = vehicles.some((vehicle) => String(vehicle._id) === storedVehicleId)
      ? storedVehicleId
      : String(vehicles[0]?._id || '');
    setSelectedVehicleId(nextVehicleId);
  }, [vehicles, loading, selectionStorageKey]);

  useEffect(() => {
    if (loading || !vehicles.some((vehicle) => String(vehicle._id) === String(selectedVehicleId))) return;
    localStorage.setItem(`${selectionStorageKey}:vehicle`, String(selectedVehicleId));
  }, [loading, vehicles, selectedVehicleId, selectionStorageKey]);

  async function downloadSample(sampleId = '') {
    setSampleDownloading(true);
    setSampleError('');
    setSampleMessage('');
    try {
      const response = await api.downloadVerificationSample(sampleId);
      const disposition = response.headers?.['content-disposition'] || '';
      const fileNameMatch = disposition.match(/filename="?([^";]+)"?/i);
      const fileName = fileNameMatch?.[1] || 'verification-sample.xlsx';
      const url = URL.createObjectURL(response.data);
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      setSampleError(requestError(error, 'Failed to download the sample Excel file.'));
    } finally {
      setSampleDownloading(false);
    }
  }

  async function uploadSample(event) {
    event.preventDefault();
    if (sampleFiles.length === 0) return;
    setSampleUploading(true);
    setSampleError('');
    setSampleMessage('');
    try {
      const uploaded = [];
      for (const file of sampleFiles) {
        const response = await api.uploadVerificationSample(file);
        uploaded.push({
          id: response.data?.id,
          originalName: response.data?.originalName || file.name,
        });
      }
      setUploadedSamples((current) => [...current, ...uploaded]);
      setSelectedSampleId(uploaded[uploaded.length - 1]?.id || '');
      setSampleMessage(`${uploaded.length} sample Excel file${uploaded.length === 1 ? '' : 's'} uploaded successfully.`);
      setSampleFiles([]);
      await refreshSampleFiles();
    } catch (error) {
      setSampleError(requestError(error, 'Failed to upload the sample Excel file.'));
    } finally {
      setSampleUploading(false);
    }
  }

  async function deleteSample(sample) {
    if (!sample?.id) return;
    setDeletingSampleId(sample.id);
    setSampleError('');
    setSampleMessage('');
    try {
      await api.deleteVerificationSample(sample.id);
      setUploadedSamples((current) => {
        const remaining = current.filter((entry) => entry.id !== sample.id);
        setSelectedSampleId((currentId) => (
          currentId === sample.id ? String(remaining[0]?.id || '') : currentId
        ));
        return remaining;
      });
      setSampleMessage(`${sample.originalName} deleted successfully.`);
      await refreshSampleFiles();
    } catch (error) {
      setSampleError(requestError(error, 'Failed to delete the sample Excel file.'));
    } finally {
      setDeletingSampleId('');
    }
  }

  async function downloadTripStatement(statement) {
    setTripStatementDownloadingId(String(statement._id));
    setTripUploadError('');
    try {
      const response = await api.downloadTripStatement(statement._id);
      const url = URL.createObjectURL(response.data);
      const link = document.createElement('a');
      link.href = url;
      link.download = statement.originalName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      setTripUploadError(requestError(error, 'Failed to download the trip statement.'));
    } finally {
      setTripStatementDownloadingId('');
    }
  }

  async function deleteTripStatement(statement) {
    if (!window.confirm(`Delete "${statement.originalName}"? This cannot be undone.`)) return;
    setTripStatementDeletingId(String(statement._id));
    setTripUploadError('');
    setTripUploadMessage('');
    try {
      const response = await api.deleteTripStatement(statement._id);
      const deletedTripCount = response.data?.deletedTripCount || 0;
      setUploadedTripStatements((current) => current.filter((entry) => String(entry._id) !== String(statement._id)));
      setTripUploadMessage(`${statement.originalName} deleted successfully${deletedTripCount ? ` along with ${deletedTripCount} trip${deletedTripCount === 1 ? '' : 's'}` : ''}.`);
      setStatementUploadVersion((current) => current + 1);
    } catch (error) {
      setTripUploadError(requestError(error, 'Failed to delete the trip statement.'));
    } finally {
      setTripStatementDeletingId('');
    }
  }

  async function createTripFromStatement(statement) {
    setCreatingTripId(String(statement._id));
    setTripUploadError('');
    setTripUploadMessage('');
    try {
      const response = await api.createTripsFromTripStatement(statement._id);
      const created = response.data?.created || [];
      const skipped = response.data?.skipped || [];
      if (created.length === 0) {
        const reasons = skipped.map((item) => `${item.vehicleNumber}: ${item.reason}`).join('; ');
        setTripUploadError(reasons ? `No trips created. ${reasons}.` : 'No trips were created.');
        return;
      }
      const createdCount = created.filter((item) => item.action === 'created').length;
      const updatedCount = created.filter((item) => item.action === 'updated').length;
      const labels = [];
      if (createdCount) labels.push(`${createdCount} trip${createdCount === 1 ? '' : 's'} created`);
      if (updatedCount) labels.push(`${updatedCount} open trip${updatedCount === 1 ? '' : 's'} updated`);
      const countLabel = `${labels.join(' and ')} for ${created.map((item) => item.vehicleNumber).join(', ')}.`;
      setTripUploadMessage(countLabel);
      setStatementUploadVersion((current) => current + 1);
      window.location.assign(`/trips/${created[0].tripId}`);
    } catch (error) {
      setTripUploadError(requestError(error, 'Failed to create the trip.'));
    } finally {
      setCreatingTripId('');
    }
  }

  async function uploadTripStatement(event) {
    event.preventDefault();
    const file = tripUploadFile;
    if (!file || !vehicleId || !month) return;
    setTripUploading(true);
    setTripUploadError('');
    setTripUploadMessage('');
    try {
      await api.uploadTripStatement({ vehicleId, month }, file);
      setTripUploadMessage('Trip statement uploaded successfully. Press Create trip to create trips.');
      setTripUploadFile(null);
      const fileInput = document.getElementById('trip-statement-upload');
      if (fileInput) fileInput.value = '';
      setStatementUploadVersion((current) => current + 1);
    } catch (error) {
      setTripUploadError(requestError(error, 'Failed to upload the trip statement.'));
    } finally {
      setTripUploading(false);
    }
  }

  function renderStatementRow(statement) {
    const id = String(statement._id);
    return (
      <li key={id} className="statement-row">
        <span title={statement.originalName} className="statement-name">{statement.originalName}</span>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => downloadTripStatement(statement)}
          disabled={tripStatementDownloadingId === id || tripUploading}
        >
          {tripStatementDownloadingId === id ? 'Downloading...' : 'Download'}
        </button>
        <button
          type="button"
          className="btn danger"
          onClick={() => deleteTripStatement(statement)}
          disabled={Boolean(tripStatementDeletingId) || tripUploading || Boolean(tripStatementDownloadingId)}
        >
          {tripStatementDeletingId === id ? 'Deleting...' : 'Delete'}
        </button>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => createTripFromStatement(statement)}
          disabled={!vehicleId || Boolean(creatingTripId) || tripUploading || Boolean(tripStatementDeletingId) || Boolean(tripStatementDownloadingId)}
        >
          {creatingTripId === id ? 'Creating...' : 'Create trip'}
        </button>
      </li>
    );
  }

  return (
    <DashboardDisclosure title="Sample / Rate & Trip Management" className="card verification-tab" testId="sample-rate-trip-card">
      <div className="verification-samples">
        {user?.role === 'super_admin' && (
          <form onSubmit={uploadSample} className="verification-card">
            <label htmlFor="verification-sample-file" className="verification-card-title">Upload sample Excel</label>
            <input
              id="verification-sample-file"
              type="file"
              multiple
              className="verification-file-input"
              accept=".xls,.xlsx,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              onChange={(event) => {
                setSampleFiles(Array.from(event.target.files || []));
                setSampleMessage('');
                setSampleError('');
              }}
            />
            <div className="verification-card-actions">
              <button
                type="submit"
                className="btn btn-primary"
                disabled={sampleFiles.length === 0 || sampleUploading || sampleDownloading}
              >
                {sampleUploading ? 'Uploading...' : 'Upload sample'}
              </button>
            </div>
          </form>
        )}
        {uploadedSamples.length > 0 ? (
          <form onSubmit={(event) => event.preventDefault()} className="verification-card verification-card--success">
            <div className="field verification-field-flush">
              <label htmlFor="uploaded-sample-file" className="verification-card-title">Uploaded sample file</label>
              <select
                id="uploaded-sample-file"
                value={selectedSampleId}
                onChange={(event) => setSelectedSampleId(event.target.value)}
              >
                {uploadedSamples.map((sample) => (
                  <option key={sample.id} value={sample.id}>
                    {sample.originalName}
                  </option>
                ))}
              </select>
            </div>
            <div className="verification-card-actions">
              {user?.role !== 'super_admin' && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => downloadSample(selectedSampleId)}
                  disabled={!selectedSampleId || sampleDownloading || sampleUploading}
                >
                  {sampleDownloading ? 'Downloading...' : 'Download ↓'}
                </button>
              )}
              {user?.role === 'super_admin' && (
                <>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => downloadSample(selectedSampleId)}
                    disabled={!selectedSampleId || sampleDownloading || sampleUploading || Boolean(deletingSampleId)}
                  >
                    {sampleDownloading ? 'Downloading...' : 'Download ↓'}
                  </button>
                  <button
                    type="button"
                    className="btn danger"
                    onClick={() => {
                      const sample = uploadedSamples.find((entry) => entry.id === selectedSampleId);
                      if (sample) deleteSample(sample);
                    }}
                    disabled={!selectedSampleId || Boolean(deletingSampleId) || sampleUploading || sampleDownloading}
                  >
                    {Boolean(deletingSampleId) ? 'Deleting...' : 'Delete'}
                  </button>
                </>
              )}
            </div>
          </form>
        ) : (
          <p className="verification-empty">No custom sample Excel files have been uploaded.</p>
        )}
      </div>

      <div className="verification-uploads">
        <RateManagement user={user} customerId={customerId} onApplied={onRateApplied} />
        <form onSubmit={uploadTripStatement} className="verification-card">
          <label htmlFor="trip-statement-upload" className="verification-card-title">Trip statement</label>
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 14, flexWrap: 'wrap' }}>
            <div className="field" style={{ minWidth: 220, marginBottom: 0 }}>
              <label htmlFor="trip-vehicle">Select Vehicle</label>
              <SearchableVehicleSelect
                id="trip-vehicle"
                vehicles={vehicles}
                value={selectedVehicleId}
                onChange={setSelectedVehicleId}
                getOptionLabel={(vehicle) => (
                  `${vehicle.vehicleNumber}${vehicle.driverName ? ` | ${vehicle.driverName}` : ''}`
                )}
              />
            </div>
            <div className="field" style={{ minWidth: 220, marginBottom: 0 }}>
              <label htmlFor="trip-month">Report Month</label>
              <select
                id="trip-month"
                value={month}
                onChange={(event) => setMonth(event.target.value)}
              >
                {selectableMonths.map((selectableMonth) => (
                  <option key={selectableMonth} value={selectableMonth}>
                    {monthLabel(selectableMonth)}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <input
            id="trip-statement-upload"
            type="file"
            className="verification-file-input"
            accept=".pdf,.xls,.xlsx,.csv,application/pdf,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
            onChange={(event) => {
              setTripUploadFile(event.target.files?.[0] || null);
              setTripUploadError('');
              setTripUploadMessage('');
            }}
          />
          <div className="verification-card-actions">
            <button
              type="submit"
              className="btn btn-primary"
              disabled={!tripUploadFile || !vehicleId || !month || tripUploading}
            >
              {tripUploading ? 'Uploading...' : 'Upload'}
            </button>
          </div>
          {tripStatementListError && <p className="error-text" role="alert">{tripStatementListError}</p>}
          {uploadedTripStatements.length > 0 && (
            <div className="verification-list-block">
              <strong>Uploaded trip statements:</strong>
              <ul className="statement-list">
                {uploadedTripStatements.map((statement) => renderStatementRow(statement))}
              </ul>
            </div>
          )}
          <button
            type="button"
            className="archive-link"
            aria-expanded={showTripArchive}
            onClick={() => setShowTripArchive((open) => !open)}
          >
            {showTripArchive ? 'Hide archived statements' : 'View archived statements'}
          </button>
          {showTripArchive && (
            <div className="verification-list-block">
              {tripArchiveLoading && <p className="verification-empty">Loading archived statements...</p>}
              {!tripArchiveLoading && tripArchiveGroups.length === 0 && (
                <p className="verification-empty">No trip statements in the last 12 months.</p>
              )}
              {tripArchiveGroups.map((group) => (
                <div key={group.month} className="statement-month-group">
                  <strong>{monthLabel(group.month)}</strong>
                  <ul className="statement-list">
                    {group.statements.map((statement) => renderStatementRow(statement))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </form>
      </div>
      {sampleError && <p className="error-text" role="alert">{sampleError}</p>}
      {sampleMessage && <p role="status" style={{ color: '#257044' }}>{sampleMessage}</p>}
      {tripUploadError && <p className="error-text" role="alert">{tripUploadError}</p>}
      {tripUploadMessage && <p role="status" style={{ color: '#257044' }}>{tripUploadMessage}</p>}
    </DashboardDisclosure>
  );
}
