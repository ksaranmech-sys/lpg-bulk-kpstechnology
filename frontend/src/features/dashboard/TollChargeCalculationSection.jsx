import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as api from '../../api/api';
import { buildTollVerificationRows, formatDateTime, previousMonth } from '@kps/shared';
import { formatVerificationDate } from './dieselVerificationData';
import DashboardDisclosure from './DashboardDisclosure';
import { getCalculationStorageKey } from './verificationStorage';
import { getCustomerId } from './verificationFormat';
import { SectionReport, downloadSectionReportExcel, printSectionReport } from './SectionReport';

const tollAmountFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

// Grey = no data to verify yet, Green = verified correct, Red = verification mismatch.
const TOLL_STATUS = {
  grey: { key: 'grey', label: 'No data to verify', title: 'No matching route in the toll route upload' },
  green: { key: 'green', label: 'Verified data is correct', title: 'Route and toll names match' },
  red: { key: 'red', label: 'Verification mismatch' },
};

function errorMessage(error, fallback = 'Failed to calculate toll charges from this document.') {
  return error.response?.data?.error
    || (error.name !== 'AxiosError' && error.message)
    || fallback;
}

function tollRecordsFromUploads(uploads) {
  return uploads.flatMap((upload) => {
    if (!Array.isArray(upload.tollRecords)) {
      throw new Error('A saved toll statement does not contain transaction records.');
    }
    return upload.tollRecords.map((record) => ({
      ...record,
      vehicleNumber: record.vehicleNumber || upload.defaultVehicleNumber || '',
    }));
  });
}

function normalizeRouteText(text) {
  return String(text || '')
    .replace(/\s*(?:->|→)\s*/g, ' → ')
    .split('→')
    .map((part) => part.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join(' → ')
    .toUpperCase();
}

// Only the first word of a plaza name is compared, ignoring the words "Toll Plaza".
function tollFirstName(name) {
  const [firstWord = ''] = String(name || '').replace(/toll\s*plaza/gi, ' ').trim().split(/\s+/);
  return firstWord.toUpperCase();
}

function sortedTollNames(names) {
  return (names || []).map(tollFirstName).filter(Boolean).sort();
}

function sameNames(first, second) {
  return first.length === second.length && first.every((name, index) => name === second[index]);
}

// Names left over after pairing each name with an equal first word in the other list.
function unmatchedTollNames(items, otherNames, nameOf = (name) => name) {
  const counts = new Map();
  otherNames.forEach((name) => {
    const key = tollFirstName(name);
    counts.set(key, (counts.get(key) || 0) + 1);
  });
  return items.filter((item) => {
    const key = tollFirstName(nameOf(item));
    const count = counts.get(key) || 0;
    if (count > 0) {
      counts.set(key, count - 1);
      return false;
    }
    return true;
  });
}

function tollStatusForRow(row, tollRoutes) {
  const routeKey = normalizeRouteText(
    [row.loading, row.unloading, row.fillingOrderLocation].filter(Boolean).join(' → ')
  );
  const matchingRoutes = tollRoutes.filter((route) => normalizeRouteText(route.route) === routeKey);
  if (!matchingRoutes.length) return TOLL_STATUS.grey;
  const tripNames = sortedTollNames(row.tollNames);
  const namesMatch = matchingRoutes.some((route) => sameNames(tripNames, sortedTollNames(route.tollNames)));
  if (namesMatch) return TOLL_STATUS.green;
  const statementEntries = (row.tollEntries || []).filter((entry) => entry.name);
  const statementOnlyEntries = unmatchedTollNames(
    statementEntries,
    matchingRoutes[0].tollNames || [],
    (entry) => entry.name
  );
  if (!statementOnlyEntries.length) return TOLL_STATUS.green;
  const routeOnlyNames = unmatchedTollNames(matchingRoutes[0].tollNames || [], row.tollNames || []);
  const statementOnlyTotalCents = statementOnlyEntries.reduce(
    (sum, entry) => sum + Math.round(Number(entry.amount) * 100),
    0
  );
  return {
    ...TOLL_STATUS.red,
    routeOnlyNames,
    statementOnlyEntries,
    statementOnlyTotal: statementOnlyTotalCents / 100,
  };
}


export default function TollChargeCalculationSection({ vehicles, selectedVehicleId, month, sideUpload = null }) {
  const [file, setFile] = useState(null);
  const [uploads, setUploads] = useState([]);
  const [tollRoutes, setTollRoutes] = useState([]);
  const [documentRecords, setDocumentRecords] = useState(null);
  const [unparsedTollRows, setUnparsedTollRows] = useState([]);
  const [trips, setTrips] = useState([]);
  const [uploadsLoading, setUploadsLoading] = useState(false);
  const [tripsLoading, setTripsLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [calculating, setCalculating] = useState(false);
  const [deletingId, setDeletingId] = useState('');
  const [downloadingId, setDownloadingId] = useState('');
  const [error, setError] = useState('');
  const [calculationError, setCalculationError] = useState('');
  const [uploadsError, setUploadsError] = useState('');
  const [tripError, setTripError] = useState('');
  const [message, setMessage] = useState('');
  const [printRowId, setPrintRowId] = useState(null);
  const [printFormat, setPrintFormat] = useState('pdf');
  const fileInputRef = useRef(null);
  const tripsRequestIdRef = useRef(0);
  const restoredCalculationInputRef = useRef('');

  const vehicleId = selectedVehicleId
    && vehicles.some((vehicle) => String(vehicle._id) === String(selectedVehicleId))
    ? selectedVehicleId
    : String(vehicles[0]?._id || '');
  const selectedVehicle = vehicles.find((vehicle) => String(vehicle._id) === String(vehicleId));
  const customerId = getCustomerId(selectedVehicle);
  const calculationStorageKey = getCalculationStorageKey('toll', vehicleId, month);
  const calculationInputSignature = `${vehicleId}:${month}:${uploads.map((upload) => String(upload._id)).join(',')}`;

  useEffect(() => {
    let active = true;
    const requestId = ++tripsRequestIdRef.current;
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
        if (active && requestId === tripsRequestIdRef.current) setTrips(response.data.trips || []);
      })
      .catch((requestError) => {
        if (active && requestId === tripsRequestIdRef.current) {
          setTripError(errorMessage(requestError, 'Failed to load trips for toll calculation.'));
        }
      })
      .finally(() => {
        if (active && requestId === tripsRequestIdRef.current) setTripsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [vehicleId]);

  useEffect(() => {
    let active = true;
    setFile(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
    setUploads([]);
    setDocumentRecords(null);
    setError('');
    setCalculationError('');
    setMessage('');
    setUploadsError('');
    if (!vehicleId || !month) {
      setUploadsLoading(false);
      return () => {
        active = false;
      };
    }

    setUploadsLoading(true);
    api.listTollChargeUploads({ vehicleId, month })
      .then((response) => {
        if (!active) return;
        const nextUploads = response.data.uploads || [];
        setUploads(nextUploads);
      })
      .catch((requestError) => {
        if (active) setUploadsError(errorMessage(requestError, 'Failed to load saved toll statements.'));
      })
      .finally(() => {
        if (active) setUploadsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [vehicleId, month]);

  const rows = useMemo(() => (
    documentRecords
      ? buildTollVerificationRows(
        trips,
        month,
        documentRecords,
        selectedVehicle?.vehicleNumber
      )
      : []
  ), [trips, month, documentRecords, selectedVehicle?.vehicleNumber]);

  const tollTotal = useMemo(() => {
    const values = rows.map((row) => row.tollFromDocument).filter((value) => value != null);
    return values.length ? values.reduce((sum, value) => sum + Number(value), 0) : null;
  }, [rows]);

  // A row's PDF button sets printRowId; the hidden report then holds only that trip until it prints.
  const reportRows = useMemo(
    () => (printRowId ? rows.filter((row) => row.id === printRowId) : rows),
    [rows, printRowId]
  );

  useEffect(() => {
    if (!printRowId) return;
    const title = `Toll Charge Comparison - ${selectedVehicle?.vehicleNumber || ''} - ${month}`;
    if (printFormat === 'excel') {
      downloadSectionReportExcel('toll-charge-comparison-report', title);
    } else {
      printSectionReport('toll-charge-comparison-report', title, 'landscape');
    }
    setPrintRowId(null);
  }, [printRowId, printFormat, selectedVehicle?.vehicleNumber, month]);

  function clearFile() {
    setFile(null);
    setDocumentRecords(null);
    setCalculationError('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  async function handleUpload(event) {
    event.preventDefault();
    if (!file) return;

    setBusy(true);
    setError('');
    setCalculationError('');
    setMessage('');
    try {
      const response = await api.createTollChargeUpload({ vehicleId, month }, file);
      const upload = response.data.upload;
      if (!upload || !upload._id || !Array.isArray(upload.tollRecords)) {
        throw new Error('The saved toll statement response did not contain its transaction records.');
      }
      setUploads((current) => [upload, ...current.filter((entry) => entry._id !== upload._id)]);
      setDocumentRecords(null);
      clearFile();
      setMessage('Toll statement uploaded and saved.');
    } catch (requestError) {
      setError(errorMessage(requestError, 'Failed to upload toll statement.'));
    } finally {
      setBusy(false);
    }
  }

  const calculateAllUploads = useCallback(async () => {
    if (!uploads.length) return;
    const requestId = ++tripsRequestIdRef.current;
    setError('');
    setCalculationError('');
    setMessage('');
    setDocumentRecords(null);
    setUnparsedTollRows([]);
    setTripsLoading(true);
    setCalculating(true);
    const [year, monthNumber] = month.split('-').map(Number);
    const previousMonthKey = previousMonth(new Date(year, monthNumber - 1, 1));
    try {
      const [tripsResponse, previousUploadsResponse, routesResponse] = await Promise.all([
        api.listTripsForVehicle(vehicleId),
        api.listTollChargeUploads({ vehicleId, month: previousMonthKey }),
        customerId ? api.listParsedTollRoutes({ customerId }) : null,
      ]);
      if (requestId !== tripsRequestIdRef.current) return;
      const previousMonthUploads = previousUploadsResponse.data.uploads;
      if (!Array.isArray(previousMonthUploads)) {
        throw new Error('The previous month toll statements could not be loaded.');
      }
      const calculationUploads = [...previousMonthUploads, ...uploads];
      setTrips(tripsResponse.data.trips || []);
      setTollRoutes(routesResponse?.data?.routes || []);
      setDocumentRecords(tollRecordsFromUploads(calculationUploads));
      setUnparsedTollRows(calculationUploads.flatMap((upload) => (
        (upload.unparsedRows || []).map((row) => ({ ...row, fileName: upload.originalName }))
      )));
    } catch (requestError) {
      if (requestId === tripsRequestIdRef.current) {
        setCalculationError(errorMessage(
          requestError,
          'Failed to load trips or toll statements.'
        ));
      }
    } finally {
      if (requestId === tripsRequestIdRef.current) {
        setTripsLoading(false);
        setCalculating(false);
      }
    }
  }, [customerId, month, uploads, vehicleId]);

  const calculateAndRemember = useCallback(() => {
    localStorage.setItem(`${calculationStorageKey}:calculated`, 'true');
    restoredCalculationInputRef.current = calculationInputSignature;
    return calculateAllUploads();
  }, [calculationInputSignature, calculationStorageKey, calculateAllUploads]);

  useEffect(() => {
    if (!vehicleId || !month || uploadsLoading || uploads.length === 0) return;
    if (localStorage.getItem(`${calculationStorageKey}:calculated`) !== 'true') return;

    if (restoredCalculationInputRef.current === calculationInputSignature) return;

    restoredCalculationInputRef.current = calculationInputSignature;
    calculateAllUploads();
  }, [
    calculationInputSignature,
    calculationStorageKey,
    calculateAllUploads,
    month,
    uploads.length,
    uploadsLoading,
    vehicleId,
  ]);

  async function downloadUpload(upload) {
    setDownloadingId(upload._id);
    setError('');
    try {
      const response = await api.downloadTollChargeUploadFile(upload._id);
      const url = URL.createObjectURL(response.data);
      const link = document.createElement('a');
      link.href = url;
      link.download = upload.originalName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (downloadError) {
      setError(errorMessage(downloadError, 'Failed to download toll statement.'));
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
      await api.deleteTollChargeUpload(upload._id);
      const remainingUploads = uploads.filter((entry) => entry._id !== upload._id);
      setUploads(remainingUploads);
      setDocumentRecords(null);
      if (remainingUploads.length === 0) {
        localStorage.removeItem(`${calculationStorageKey}:calculated`);
        restoredCalculationInputRef.current = '';
      }
      setMessage('Toll statement deleted.');
    } catch (deleteError) {
      setError(errorMessage(deleteError, 'Failed to delete toll statement.'));
    } finally {
      setDeletingId('');
    }
  }

  return (
    <DashboardDisclosure title="Toll Charge Calculation" headingLevel={4} style={{ marginTop: 24 }}>
      <div className="toll-upload-pair">
      <div className="verification-card toll-statement-card">
      <div className="toll-saved-box" style={{ borderTop: 'none', paddingTop: 0, paddingBottom: 16, borderBottom: '1px solid #e3ecee' }}>
        <h5 className="section-title" style={{ margin: 0 }}>
          Saved toll statements — {month}
        </h5>
        {uploadsLoading ? <p>Loading saved statements...</p> : uploads.length === 0 ? (
          <p style={{ color: '#666', margin: 0 }}>No saved toll statements for this customer in this month.</p>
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
      </div>
        <form onSubmit={handleUpload} className="toll-upload-form" style={{ paddingTop: 16 }}>
        <label htmlFor="toll-charge-file">Toll statement (PDF, Excel .xls/.xlsx, or CSV)</label>
        <div className="toll-upload-row">
          <input
            id="toll-charge-file"
            ref={fileInputRef}
            type="file"
            accept=".pdf,.xls,.xlsx,.csv,application/pdf,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
            onChange={(event) => {
              setFile(event.target.files?.[0] || null);
              setDocumentRecords(null);
              setCalculationError('');
              setError('');
              setMessage('');
            }}
          />
          {file && (
            <button type="button" className="btn btn-secondary" onClick={clearFile} disabled={busy}>
              Remove selected file
            </button>
          )}
          <button type="submit" className="btn btn-primary" disabled={!file || busy || !vehicleId || !month}>
            {busy ? 'Uploading...' : 'Upload Statement'}
          </button>
        </div>
        </form>

        {error && <p className="error-text" role="alert">{error}</p>}
        {uploadsError && <p className="error-text" role="alert">{uploadsError}</p>}
        {tripError && <p className="error-text" role="alert">{tripError}</p>}
        {message && <p role="status" style={{ color: '#257044' }}>{message}</p>}
      </div>
      {sideUpload}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, margin: '18px 0 8px' }}>
        <h5 className="section-title" style={{ margin: 0 }}>
          Trip comparison — {selectedVehicle?.vehicleNumber}
        </h5>
        <div style={{ display: 'flex', gap: 12, marginLeft: 'auto' }}>
          <button
            type="button"
            className="btn btn-primary"
            style={{ flex: 'none' }}
            onClick={calculateAndRemember}
            disabled={uploads.length === 0 || uploadsLoading || tripsLoading || calculating}
          >
            {calculating ? 'Calculating...' : 'Calculate Toll Charges'}
          </button>
          {rows.length > 0 && (
            <>
          <button
            type="button"
            className="btn"
            style={{ flex: 'none' }}
            onClick={() => printSectionReport(
              'toll-charge-comparison-report',
              `Trip comparison - ${selectedVehicle?.vehicleNumber || ''} - ${month}`,
              'landscape'
            )}
          >
            Download PDF
          </button>
          <button
            type="button"
            className="btn"
            style={{ flex: 'none' }}
            onClick={() => downloadSectionReportExcel(
              'toll-charge-comparison-report',
              `Trip comparison - ${selectedVehicle?.vehicleNumber || ''} - ${month}`
            )}
          >
            Download Excel
          </button>
            </>
          )}
          </div>
      </div>
      <div className="toll-calculation-results" role="status" aria-live="polite">
          {documentRecords && unparsedTollRows.length > 0 && (
            <div className="toll-unparsed-notice" style={{ color: '#8a5a00', marginBottom: 12 }}>
              <strong>{unparsedTollRows.length} toll row(s) could not be dated and are not in this comparison:</strong>
              <ul style={{ margin: '6px 0 0', paddingLeft: 20 }}>
                {unparsedTollRows.map((row) => (
                  <li key={`${row.fileName}-${row.lineNumber}`}>
                    {row.fileName}, PDF row {row.lineNumber}: {row.reason}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {calculationError ? (
            <p className="error-text" role="alert">{calculationError}</p>
          ) : calculating ? (
            <p role="status">Calculating toll charges...</p>
          ) : tripsLoading ? <p>Loading trips...</p> : tripError ? null : !documentRecords ? (
            <p>Upload or select a toll statement and calculate to view this comparison.</p>
          ) : rows.length === 0 ? (
            <p>No trips with a Load Turn timestamp in {month}.</p>
          ) : (
            <div className="verification-comparison-scroll toll-scroll">
              <table className="verification-comparison-table toll-calculation-table">
                <thead>
                  <tr>
                    <th>S.No</th>
                    <th>Route (Loading → Unloading → Filling Order)</th>
                    <th>Unloading Date</th>
                    <th>Load Turn Date &amp; Time</th>
                    <th>Toll Calculation (Document)</th>
                    <th>Toll status</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, index) => {
                    const status = tollStatusForRow(row, tollRoutes);
                    const route = [row.loading, row.unloading, row.fillingOrderLocation];
                    return (
                      <tr key={row.id}>
                        <td data-label="S.No">{index + 1}</td>
                        <td data-label="Route" className="toll-route-cell">
                          {route.map((location, position) => (
                            <React.Fragment key={position}>
                              {position > 0 && <span className="toll-route-arrow" aria-hidden="true"> → </span>}
                              <span className="toll-route-part">{location || '—'}</span>
                            </React.Fragment>
                          ))}
                        </td>
                        <td data-label="Unloading Date">{formatVerificationDate(row.unloadingDate)}</td>
                        <td data-label="Load Turn Date &amp; Time">{formatDateTime(row.loadTurnDate)}</td>
                        <td data-label="Toll Calculation (Document)">
                          {row.tollFromDocument == null ? '—' : tollAmountFormatter.format(row.tollFromDocument)}
                        </td>
                        <td data-label="Toll status">
                          <span className="toll-status-actions">
                            {status.key === 'red' ? (
                              <span className="toll-status-wrap" tabIndex={0}>
                                <span
                                  className="toll-status-dot toll-status-red"
                                  role="img"
                                  aria-label={`Toll status: ${status.label}`}
                                />
                                <span className="toll-status-tooltip" role="tooltip">
                                  <strong>Statement toll names</strong>
                                  <span className="toll-tooltip-statement">
                                    {status.statementOnlyEntries.map((entry, entryIndex) => (
                                      <span key={`${entry.name}-${entryIndex}`} className="toll-tooltip-entry">
                                        <span>{entry.name}</span>
                                        <span>{tollAmountFormatter.format(entry.amount)}</span>
                                      </span>
                                    ))}
                                  </span>
                                  <span className="toll-tooltip-total">
                                    Total: {tollAmountFormatter.format(status.statementOnlyTotal)}
                                  </span>
                                </span>
                              </span>
                            ) : (
                              <span
                                className={`toll-status-dot toll-status-${status.key}`}
                                role="img"
                                aria-label={`Toll status: ${status.label}`}
                                title={status.title}
                              />
                            )}
                            <button
                              type="button"
                              className="toll-pdf-button"
                              onClick={() => {
                                setPrintFormat('pdf');
                                setPrintRowId(row.id);
                              }}
                              aria-label="Download toll comparison PDF"
                              title="Download toll comparison PDF"
                            >
                              PDF ↓
                            </button>
                            <button
                              type="button"
                              className="toll-pdf-button"
                              onClick={() => {
                                setPrintFormat('excel');
                                setPrintRowId(row.id);
                              }}
                              aria-label="Download toll comparison Excel"
                              title="Download toll comparison Excel"
                            >
                              Excel ↓
                            </button>
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr style={{ fontWeight: 700 }}>
                    <td colSpan={4}>Total</td>
                    <td data-label="Toll Calculation (Document)">
                      {tollTotal == null ? '—' : tollAmountFormatter.format(tollTotal)}
                    </td>
                    <td />
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
      <SectionReport
        id="toll-charge-comparison-report"
        title={`Trip comparison - ${selectedVehicle?.vehicleNumber || ''} - ${month}`}
      >
        {reportRows.length > 0 ? (
          <table>
            <thead>
              <tr>
                <th>S.No</th>
                <th>Route</th>
                <th>Unloading Date</th>
                <th>Load Turn Date &amp; Time</th>
                <th>Toll Calculation</th>
                <th>Toll Status</th>
              </tr>
            </thead>
            <tbody>
              {reportRows.map((row) => {
                const status = tollStatusForRow(row, tollRoutes);
                return (
                  <tr key={row.id}>
                    <td>{rows.indexOf(row) + 1}</td>
                    <td>{[row.loading, row.unloading, row.fillingOrderLocation].filter(Boolean).join(' → ')}</td>
                    <td>{formatVerificationDate(row.unloadingDate)}</td>
                    <td>{formatDateTime(row.loadTurnDate)}</td>
                    <td>{row.tollFromDocument == null ? '—' : tollAmountFormatter.format(row.tollFromDocument)}</td>
                    <td>
                      {status.key === 'red' ? (
                        <>
                          {status.statementOnlyEntries.map((entry, entryIndex) => (
                            <div key={`${entry.name}-${entryIndex}`} data-excel-line>
                              <span>{entry.name}</span> <span>{tollAmountFormatter.format(entry.amount)}</span>
                            </div>
                          ))}
                          <div data-excel-line>Total: {tollAmountFormatter.format(status.statementOnlyTotal)}</div>
                        </>
                      ) : status.label}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <p>No toll comparison data available.</p>
        )}
      </SectionReport>
      </div>
    </DashboardDisclosure>
  );
}
