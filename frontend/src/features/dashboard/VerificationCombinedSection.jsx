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

export default function VerificationCombinedSection({ vehicles, loading }) {
  const [selectedVehicleId, setSelectedVehicleId] = useState('');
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
        vehicles={vehicles}
        selectedVehicleId={selectedVehicleId}
        month={month}
      />
    </DashboardDisclosure>
  );
}
