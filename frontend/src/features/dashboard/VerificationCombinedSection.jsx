import React, { useEffect, useMemo, useState } from 'react';
import * as api from '../../api/api';
import SearchableVehicleSelect from '../../components/SearchableVehicleSelect';
import DieselVerificationSection from './DieselVerificationSection';
import AdvanceVerificationSection from './AdvanceVerificationSection';
import TollChargeCalculationSection from './TollChargeCalculationSection';
import DashboardDisclosure from './DashboardDisclosure';
import { getDashboardSelectionStorageKey } from './verificationStorage';

function getCustomerId(vehicle) {
  const customer = vehicle?.customer;
  return String(customer?._id || customer || '');
}

function requestError(error, fallback) {
  return error.response?.data?.error || fallback;
}

function downloadPdf(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function monthLabel(month) {
  const [year, monthNumber] = month.split('-').map(Number);
  return new Date(Date.UTC(year, monthNumber - 1, 1)).toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

// Current month first, then the three latest completed months.
function getSelectableMonths(now = new Date()) {
  return Array.from({ length: 4 }, (_, offset) => {
    const date = new Date(now.getFullYear(), now.getMonth() - offset, 1);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
  });
}

export default function VerificationCombinedSection({ vehicles, loading, user }) {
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
  const [tripStatementDownloadingId, setTripStatementDownloadingId] = useState('');
  const [tripStatementDeletingId, setTripStatementDeletingId] = useState('');
  const [creatingTripId, setCreatingTripId] = useState('');
  const [tripUploading, setTripUploading] = useState(false);
  const [tripUploadMessage, setTripUploadMessage] = useState('');
  const [tripUploadError, setTripUploadError] = useState('');
  const [statementUploadVersion, setStatementUploadVersion] = useState(0);
  const selectableMonths = useMemo(() => getSelectableMonths(new Date()), []);
  const [month, setMonth] = useState(selectableMonths[1]);
  const [archives, setArchives] = useState([]);
  const [archivesLoading, setArchivesLoading] = useState(false);
  const [savingArchive, setSavingArchive] = useState(false);
  const [downloadingArchiveId, setDownloadingArchiveId] = useState('');
  const [archiveError, setArchiveError] = useState('');
  const [archiveMessage, setArchiveMessage] = useState('');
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
      return undefined;
    }
    let active = true;
    api.listTripStatements({ vehicleId, month })
      .then((response) => {
        if (active) setUploadedTripStatements(response.data?.uploads || []);
      })
      .catch(() => {
        if (active) setUploadedTripStatements([]);
      });
    return () => {
      active = false;
    };
  }, [vehicleId, month, statementUploadVersion]);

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

  useEffect(() => {
    if (!customerId) {
      setArchives([]);
      setArchivesLoading(false);
      return undefined;
    }

    let active = true;
    setArchives([]);
    setArchivesLoading(true);
    setArchiveError('');
    api.listVerificationArchives({ customerId })
      .then((response) => {
        if (active) setArchives(response.data.archives || []);
      })
      .catch((error) => {
        if (active) setArchiveError(requestError(error, 'Failed to load saved monthly PDF archives.'));
      })
      .finally(() => {
        if (active) setArchivesLoading(false);
      });

    return () => {
      active = false;
    };
  }, [customerId]);

  async function refreshArchives() {
    const response = await api.listVerificationArchives({ customerId });
    setArchives(response.data.archives || []);
  }

  async function saveMonthlyPdf() {
    if (!customerId || !month) return;
    setSavingArchive(true);
    setArchiveError('');
    setArchiveMessage('');
    try {
      const response = await api.generateVerificationArchive({ customerId, month });
      downloadPdf(response.data, `verification-${month}-${customerId}.pdf`);
      setArchiveMessage(`The ${monthLabel(month)} PDF is saved in the archive and downloaded.`);
      try {
        await refreshArchives();
      } catch (refreshError) {
        setArchiveError(`The PDF was saved, but the archive list could not be refreshed: ${requestError(refreshError, 'Request failed')}`);
      }
    } catch (error) {
      setArchiveError(requestError(error, 'Failed to generate and save the monthly verification PDF.'));
    } finally {
      setSavingArchive(false);
    }
  }

  async function downloadArchive(archive) {
    setDownloadingArchiveId(String(archive._id));
    setArchiveError('');
    try {
      const response = await api.downloadVerificationArchiveFile(archive._id);
      downloadPdf(response.data, archive.fileName);
    } catch (error) {
      setArchiveError(requestError(error, 'Failed to download the archived verification PDF.'));
    } finally {
      setDownloadingArchiveId('');
    }
  }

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
      const response = await api.uploadTripStatement({ vehicleId, month }, file);
      const createdCount = response.data?.created?.length || 0;
      setTripUploadMessage(createdCount
        ? `Trip statement uploaded. ${createdCount} trip${createdCount === 1 ? '' : 's'} created from the new file.`
        : 'Trip statement uploaded successfully.');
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

  if (loading) {
    return (
      <DashboardDisclosure
        title="Diesel, DEF, Advance & Toll Verification"
        className="card"
        dashboardSection="verification"
        style={{ order: 9999 }}
      >
        <p>Loading vehicles...</p>
      </DashboardDisclosure>
    );
  }

  if (vehicles.length === 0) {
    return (
      <DashboardDisclosure
        title="Diesel, DEF, Advance & Toll Verification"
        className="card"
        dashboardSection="verification"
        style={{ order: 9999 }}
      >
        <p>No vehicles available for verification.</p>
      </DashboardDisclosure>
    );
  }

  return (
    <DashboardDisclosure
      title="Diesel, DEF, Advance & Toll Verification"
      className="card"
      dashboardSection="verification"
      style={{ order: 9999 }}
    >
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: user?.role === 'super_admin'
            ? 'repeat(3, minmax(280px, 1fr))'
            : uploadedSamples.length > 0
              ? 'repeat(2, minmax(280px, 1fr))'
              : 'minmax(280px, 1fr)',
          alignItems: 'flex-start',
          gap: 24,
          marginBottom: 14,
        }}
      >
        {user?.role === 'super_admin' && (
          <form
            onSubmit={uploadSample}
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-start',
              justifyContent: 'space-between',
              gap: 12,
              margin: 0,
              minHeight: 172,
              boxSizing: 'border-box',
              padding: 28,
              border: '1px solid #89d3cf',
              borderRadius: 12,
              background: '#f8fbfb',
            }}
          >
            <label htmlFor="verification-sample-file">Upload sample Excel</label>
            <input
              id="verification-sample-file"
              type="file"
              multiple
              style={{ width: '100%', boxSizing: 'border-box' }}
              accept=".xls,.xlsx,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              onChange={(event) => {
                setSampleFiles(Array.from(event.target.files || []));
                setSampleMessage('');
                setSampleError('');
              }}
            />
            <button
              type="submit"
              className="btn btn-primary"
              disabled={sampleFiles.length === 0 || sampleUploading || sampleDownloading}
            >
              {sampleUploading ? 'Uploading...' : 'Upload sample'}
            </button>
          </form>
        )}
        {uploadedSamples.length > 0 ? (
          <form
            onSubmit={(event) => event.preventDefault()}
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'stretch',
              justifyContent: 'space-between',
              gap: 12,
              margin: 0,
              minHeight: 172,
              boxSizing: 'border-box',
              padding: 28,
              border: '1px solid #89d3cf',
              borderRadius: 12,
              background: '#f8fbfb',
              color: '#257044',
            }}
          >
            <div className="field" style={{ marginBottom: 0 }}>
              <label htmlFor="uploaded-sample-file">Uploaded sample file</label>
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
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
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
                    className="btn btn-secondary"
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
          <p style={{ margin: 0, color: '#666' }}>No custom sample Excel files have been uploaded.</p>
        )}
        <form
          onSubmit={uploadTripStatement}
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'stretch',
            justifyContent: 'space-between',
            gap: 12,
            margin: 0,
            minHeight: 172,
            boxSizing: 'border-box',
            padding: 28,
            border: '1px solid #89d3cf',
            borderRadius: 12,
            background: '#f8fbfb',
          }}
        >
          <label htmlFor="trip-statement-upload">Trip Statement Upload</label>
          <input
            id="trip-statement-upload"
            type="file"
            accept=".pdf,.xls,.xlsx,.csv,application/pdf,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
            style={{ width: '100%', boxSizing: 'border-box' }}
            onChange={(event) => {
              setTripUploadFile(event.target.files?.[0] || null);
              setTripUploadError('');
              setTripUploadMessage('');
            }}
          />
          <button
            type="submit"
            className="btn btn-primary"
            disabled={!tripUploadFile || !vehicleId || !month || tripUploading}
          >
            {tripUploading ? 'Uploading...' : 'Upload'}
          </button>
          {uploadedTripStatements.length > 0 && (
            <div style={{ marginTop: 4, color: '#257044' }}>
              <strong>Uploaded trip statements:</strong>
              <ul style={{ margin: '8px 0 0', padding: 0, listStyle: 'none', maxHeight: 120, overflowY: 'auto' }}>
                {uploadedTripStatements.map((statement) => (
                  <li
                    key={statement._id}
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'minmax(120px, 1fr) repeat(3, 92px)',
                      alignItems: 'center',
                      gap: 8,
                      marginBottom: 8,
                    }}
                  >
                    <span
                      title={statement.originalName}
                      style={{ minWidth: 0, overflowWrap: 'anywhere' }}
                    >
                      {statement.originalName}
                    </span>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => downloadTripStatement(statement)}
                      disabled={tripStatementDownloadingId === String(statement._id) || tripUploading}
                      style={{ width: 92, height: 42, padding: '8px 6px', whiteSpace: 'nowrap' }}
                    >
                      {tripStatementDownloadingId === String(statement._id) ? 'Downloading...' : 'Download'}
                    </button>
                    <button
                      type="button"
                      className="btn danger"
                      onClick={() => deleteTripStatement(statement)}
                      disabled={Boolean(tripStatementDeletingId) || tripUploading || Boolean(tripStatementDownloadingId)}
                      style={{ width: 92, height: 42, padding: '8px 6px', whiteSpace: 'nowrap' }}
                    >
                      {tripStatementDeletingId === String(statement._id) ? 'Deleting...' : 'Delete'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => createTripFromStatement(statement)}
                      disabled={!vehicleId || Boolean(creatingTripId) || tripUploading || Boolean(tripStatementDeletingId) || Boolean(tripStatementDownloadingId)}
                      style={{ width: 92, height: 42, padding: '8px 6px', lineHeight: '13px' }}
                    >
                      {creatingTripId === String(statement._id) ? 'Creating...' : 'Create trip'}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </form>
      </div>
      {sampleError && <p className="error-text" role="alert">{sampleError}</p>}
      {sampleMessage && <p role="status" style={{ color: '#257044' }}>{sampleMessage}</p>}
      {tripUploadError && <p className="error-text" role="alert">{tripUploadError}</p>}
      {tripUploadMessage && <p role="status" style={{ color: '#257044' }}>{tripUploadMessage}</p>}

      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 14, flexWrap: 'wrap' }}>
        <div className="field" data-testid="verification-vehicle-field" style={{ minWidth: 220, marginBottom: 0 }}>
          <label htmlFor="verification-vehicle">Select Vehicle</label>
          <SearchableVehicleSelect
            id="verification-vehicle"
            vehicles={vehicles}
            value={selectedVehicleId}
            onChange={setSelectedVehicleId}
            getOptionLabel={(vehicle) => (
              `${vehicle.vehicleNumber}${vehicle.driverName ? ` | ${vehicle.driverName}` : ''}`
            )}
          />
        </div>
        <div className="field" data-testid="verification-month-field" style={{ minWidth: 220, marginBottom: 0 }}>
          <label htmlFor="verification-month">Report Month</label>
          <select
            id="verification-month"
            value={month}
            onChange={(event) => setMonth(event.target.value)}
          >
            {selectableMonths.map((selectableMonth) => (
              <option key={selectableMonth} value={selectableMonth}>
                {monthLabel(selectableMonth)}
              </option>
            ))}
          </select>
          <small>The current month and the last three completed months are selectable; older months are archived.</small>
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginTop: 14 }}>
        <button
          type="button"
          className="btn btn-primary"
          onClick={saveMonthlyPdf}
          disabled={!customerId || !month || savingArchive || archivesLoading}
        >
          {savingArchive ? 'Generating PDF...' : 'Print / Save PDF'}
        </button>
        <small>
          Saves a monthly PDF for all vehicles in {selectedVehicle?.customer?.companyName || 'this customer'}, including Diesel/DEF, Advance, and Toll verification. The previous month is archived automatically on the 10th.
        </small>
      </div>
      {archiveError && <p className="error-text" role="alert">{archiveError}</p>}
      {archiveMessage && <p role="status" style={{ color: '#257044' }}>{archiveMessage}</p>}

      <div className="verification-archive-list" style={{ marginTop: 18 }}>
        <h4 className="section-title" style={{ margin: '0 0 8px' }}>Archived monthly PDF reports</h4>
        {archivesLoading ? <p>Loading archived reports...</p> : archives.length === 0 ? (
          <p style={{ color: '#666' }}>Months with saved verification statements are archived automatically. Save a PDF to archive the selected month now.</p>
        ) : (
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
            {archives.map((archive) => (
              <li
                key={archive._id}
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}
              >
                <span>
                  {monthLabel(archive.month)} · {archive.vehicleCount} vehicle{archive.vehicleCount === 1 ? '' : 's'}
                  {archive.generatedAt ? ` · Saved ${new Date(archive.generatedAt).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })}` : ''}
                </span>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => downloadArchive(archive)}
                  disabled={Boolean(downloadingArchiveId) || savingArchive}
                >
                  {downloadingArchiveId === String(archive._id) ? 'Downloading...' : 'Download PDF'}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <DashboardDisclosure
        title="Diesel Verification & DEF"
        headingLevel={4}
        style={{ marginTop: 20 }}
      >
        <DieselVerificationSection
          key={`diesel-${statementUploadVersion}`}
          vehicles={vehicles}
          loading={false}
          selectedVehicleId={selectedVehicleId}
          month={month}
          onSelectedVehicleId={setSelectedVehicleId}
          hideVehicleSelector
          hideMonthSelector
          hideHeading
        />
      </DashboardDisclosure>

      <DashboardDisclosure
        title="Advance Verification"
        headingLevel={4}
        style={{ marginTop: 24 }}
      >
        <AdvanceVerificationSection
          key={`advance-${statementUploadVersion}`}
          vehicles={vehicles}
          loading={false}
          selectedVehicleId={selectedVehicleId}
          month={month}
          onSelectedVehicleId={setSelectedVehicleId}
          hideVehicleSelector
          hideMonthSelector
          hideHeading
        />
      </DashboardDisclosure>

      <TollChargeCalculationSection
        key={`toll-${statementUploadVersion}`}
        vehicles={vehicles}
        selectedVehicleId={selectedVehicleId}
        month={month}
      />
    </DashboardDisclosure>
  );
}
