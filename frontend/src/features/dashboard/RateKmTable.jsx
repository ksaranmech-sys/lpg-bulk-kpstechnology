import React, { useEffect, useState } from 'react';
import * as api from '../../api/api';

// Rate KM table for one customer, managed like Rate Management: upload an Excel sheet (pending), then press
// "Update KM Table" to apply it from the chosen day onwards. Each trip uses the sheet in force on its date;
// earlier sheets are archived and stay downloadable. A pending upload does not change trip dropdowns or income.
// Legacy sheets carry only effectiveMonth (YYYY-MM) and are shown as effective from the 1st of that month.
function formatDay(value) {
  if (!value) return '-';
  const match = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(value);
  return match ? [match[3], match[2], match[1]].filter(Boolean).join('/') : value;
}
export default function RateKmTable({ user, customerId }) {
  const [state, setState] = useState({ pending: null, current: null, archive: [] });
  const [file, setFile] = useState(null);
  const [fileInputKey, setFileInputKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [errors, setErrors] = useState([]);
  const [notice, setNotice] = useState('');
  const [showArchive, setShowArchive] = useState(false);
  const [downloadingId, setDownloadingId] = useState('');
  const [effectiveDate, setEffectiveDate] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  });
  const canManage = ['super_admin', 'customer_admin'].includes(user?.role);

  useEffect(() => {
    if (!canManage || !customerId) return undefined;
    let active = true;
    setState({ pending: null, current: null, archive: [] });
    api.getRateKmTable(customerId)
      .then((res) => { if (active) setState(res.data); })
      .catch((err) => { if (active) setError(err.response?.data?.error || 'Failed to load the KM Table'); });
    return () => { active = false; };
  }, [canManage, customerId]);

  if (!canManage) return null;

  function resetMessages() {
    setError('');
    setErrors([]);
    setNotice('');
  }

  async function run(action, successText) {
    resetMessages();
    setBusy(true);
    try {
      const res = await action();
      setState(res.data);
      if (successText) setNotice(successText);
      return res.data;
    } catch (err) {
      setError(err.response?.data?.error || 'KM Table request failed');
      setErrors(err.response?.data?.errors || []);
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function uploadSheet(event) {
    event.preventDefault();
    if (!file) return;
    const result = await run(() => api.uploadRateKmTable(file, customerId), 'KM Table uploaded. Press Update KM Table to apply it.');
    if (result) {
      setFile(null);
      setFileInputKey((key) => key + 1);
    }
  }

  function updateKmTable() {
    const pending = state.pending;
    if (!pending) return;
    const day = effectiveDate || null;
    run(
      () => api.applyRateKmTable(pending.id, day, customerId),
      `KM Table updated from ${pending.fileName}. It applies from ${formatDay(day)} onwards.`,
    );
  }

  function deleteUpload() {
    const pending = state.pending;
    if (!pending) return;
    run(() => api.deleteRateKmTable(pending.id, customerId), 'Uploaded KM Table discarded. Existing KM is unchanged.');
  }

  async function downloadSheet(item) {
    resetMessages();
    setDownloadingId(item.id);
    try {
      const response = await api.downloadRateKmTable(item.id, customerId);
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      link.download = item.fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to download the KM Table');
    } finally {
      setDownloadingId('');
    }
  }

  function deleteArchived(item) {
    if (!window.confirm(`Delete ${item.fileName} from the archive? Trips from ${formatDay(item.effectiveDate || item.effectiveMonth)} onwards use the sheet before it, if any.`)) return;
    run(() => api.deleteRateKmTable(item.id, customerId), `${item.fileName} deleted from the archive.`);
  }

  const { pending, current, archive = [] } = state;

  if (!customerId) {
    return (
      <div className="verification-card">
        <span className="verification-card-title">KM Table</span>
        <p className="verification-empty">Select a customer&apos;s vehicle to manage its KM Table.</p>
      </div>
    );
  }

  return (
    <form onSubmit={uploadSheet} className={`verification-card${current ? ' verification-card--success' : ''}`}>
      <label htmlFor="rate-km-table-upload" className="verification-card-title">KM Table</label>
      <div className="verification-upload-row">
        <input
          key={fileInputKey}
          id="rate-km-table-upload"
          type="file"
          className="verification-file-input"
          accept=".xls,.xlsx,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          onChange={(event) => {
            setFile(event.target.files?.[0] || null);
            resetMessages();
          }}
        />
        <div className="verification-card-actions">
          <button type="submit" className="btn btn-primary" disabled={!file || busy}>
            {busy && file ? 'Uploading...' : 'Upload'}
          </button>
        </div>
      </div>
      {pending && (
        <div className="verification-pending">
          <span className="verification-status-success">
            Pending: <strong>{pending.fileName}</strong>
          </span>
          <div className="verification-card-actions">
            <label htmlFor="rate-km-effective-date">Apply from</label>
            <input
              id="rate-km-effective-date"
              type="date"
              value={effectiveDate}
              onChange={(event) => setEffectiveDate(event.target.value)}
              disabled={busy}
            />
            <button type="button" className="btn btn-primary" onClick={updateKmTable} disabled={busy}>
              {busy ? 'Working...' : 'Update KM Table'}
            </button>
            <button type="button" className="btn btn-secondary" onClick={deleteUpload} disabled={busy}>
              Delete
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => downloadSheet(pending)} disabled={busy || Boolean(downloadingId)}>
              {downloadingId === pending.id ? 'Downloading...' : 'Download ↓'}
            </button>
          </div>
        </div>
      )}

      {current ? (
        <div className="verification-list-block">
          <button
            type="button"
            className="archive-link"
            aria-expanded={showArchive}
            onClick={() => setShowArchive((open) => !open)}
          >
            {showArchive ? 'Hide archive' : `View archive (${archive.length})`}
          </button>
          {showArchive && (
            <ul className="archive-list">
              {archive.map((item) => (
                <li key={item.id} className="archive-item">
                  <span>
                    {item.fileName} (effective from {formatDay(item.effectiveDate || item.effectiveMonth)}, applied {item.appliedAt ? new Date(item.appliedAt).toLocaleDateString('en-IN') : '-'})
                  </span>
                  <div className="archive-actions">
                    <button type="button" className="btn btn-secondary archive-download" onClick={() => downloadSheet(item)} disabled={Boolean(downloadingId)}>
                      {downloadingId === item.id ? 'Downloading...' : 'Download'}
                    </button>
                    <button type="button" className="btn danger archive-delete" onClick={() => deleteArchived(item)} disabled={busy}>
                      Delete
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}

      {notice && <p role="status" className="verification-status-success">{notice}</p>}
      {error && <p role="alert" className="error-text">{error}</p>}
      {errors.length > 0 && (
        <ul className="verification-error-list">
          {errors.map((message) => <li key={message}>{message}</li>)}
        </ul>
      )}
    </form>
  );
}
