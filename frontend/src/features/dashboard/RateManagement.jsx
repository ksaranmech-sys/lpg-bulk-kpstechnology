import React, { useEffect, useState } from 'react';
import * as api from '../../api/api';

// Rate Management for one customer: upload a rate Excel sheet. Nothing changes until "Update Rate" is
// pressed, which applies the sheet from the chosen month onwards. "Delete" discards the uploaded sheet
// without touching rates. The customer's trip income uses only this customer's applied rates.
export default function RateManagement({ user, customerId, onApplied }) {
  const [state, setState] = useState({ pending: null, current: null });
  const [file, setFile] = useState(null);
  const [fileInputKey, setFileInputKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [errors, setErrors] = useState([]);
  const [notice, setNotice] = useState('');
  const [showArchive, setShowArchive] = useState(false);
  const [downloadingId, setDownloadingId] = useState('');
  const [effectiveMonth, setEffectiveMonth] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  });
  const canManage = ['super_admin', 'customer_admin'].includes(user?.role);

  useEffect(() => {
    if (!canManage || !customerId) return undefined;
    let active = true;
    setState({ pending: null, current: null });
    api.getRateRevisions(customerId)
      .then((res) => { if (active) setState(res.data); })
      .catch((err) => { if (active) setError(err.response?.data?.error || 'Failed to load rate management'); });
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
      setError(err.response?.data?.error || 'Rate management request failed');
      setErrors(err.response?.data?.errors || []);
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function uploadSheet(event) {
    event.preventDefault();
    if (!file) return;
    const result = await run(() => api.uploadRateSheet(file, customerId), 'Rate file uploaded. Press Update Rate to apply it.');
    if (result) {
      setFile(null);
      setFileInputKey((key) => key + 1);
    }
  }

  async function updateRate() {
    const pending = state.pending;
    if (!pending) return;
    const month = effectiveMonth || null;
    const result = await run(
      () => api.applyRateRevision(pending.id, month, customerId),
      `Rates updated from ${pending.fileName}. They apply from ${month || 'the current month'} onwards.`,
    );
    if (result && onApplied) onApplied();
  }

  function deleteUpload() {
    const pending = state.pending;
    if (!pending) return;
    run(() => api.deleteRateRevision(pending.id, customerId), 'Uploaded rate file discarded. Existing rates are unchanged.');
  }

  async function downloadRevision(item) {
    resetMessages();
    setDownloadingId(item.id);
    try {
      const response = await api.downloadRateRevision(item.id, customerId);
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      link.download = item.fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to download the rate file');
    } finally {
      setDownloadingId('');
    }
  }

  function deleteArchived(item) {
    if (!window.confirm(`Delete ${item.fileName} from the archive? Its rates stop applying from ${item.effectiveMonth}, and the previous file (or no rate) takes over.`)) return;
    run(() => api.deleteAppliedRateRevision(item.id, customerId), `${item.fileName} deleted from the archive. Rates reverted.`);
  }

  const { pending, current, archive = [] } = state;

  if (!customerId) {
    return (
      <div className="verification-card">
        <span className="verification-card-title">Rate Management</span>
        <p className="verification-empty">Select a customer&apos;s vehicle to manage its rate file.</p>
      </div>
    );
  }

  return (
    <form onSubmit={uploadSheet} className="verification-card">
      <label htmlFor="rate-sheet-upload" className="verification-card-title">Rate Management</label>
      <input
        key={fileInputKey}
        id="rate-sheet-upload"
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
      {pending && (
        <div className="verification-pending">
          <span className="verification-status-success">
            Pending: <strong>{pending.fileName}</strong> ({pending.rateCount} rates, {pending.tableCount} tables)
          </span>
          <div className="verification-card-actions">
            <label htmlFor="rate-effective-month">Apply from</label>
            <input
              id="rate-effective-month"
              type="month"
              value={effectiveMonth}
              onChange={(event) => setEffectiveMonth(event.target.value)}
              disabled={busy}
            />
            <button type="button" className="btn btn-primary" onClick={updateRate} disabled={busy}>
              {busy ? 'Working...' : 'Update Rate'}
            </button>
            <button type="button" className="btn btn-secondary" onClick={deleteUpload} disabled={busy}>
              Delete
            </button>
            {pending.hasFile && (
              <button type="button" className="btn btn-secondary" onClick={() => downloadRevision(pending)} disabled={busy || Boolean(downloadingId)}>
                {downloadingId === pending.id ? 'Downloading...' : 'Download ↓'}
              </button>
            )}
          </div>
        </div>
      )}

      {current ? (
        <div className="verification-list-block">
          <div className="verification-card-actions">
            <p className="verification-empty">
              Current rate file: <strong>{current.fileName}</strong>, effective from <strong>{current.effectiveMonth}</strong>.
              Earlier months are not changed.
            </p>
            {current.hasFile && (
              <button type="button" className="btn btn-secondary" onClick={() => downloadRevision(current)} disabled={Boolean(downloadingId)}>
                {downloadingId === current.id ? 'Downloading...' : 'Download ↓'}
              </button>
            )}
          </div>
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
                    {item.fileName} (effective from {item.effectiveMonth}, applied {item.appliedAt ? new Date(item.appliedAt).toLocaleDateString('en-IN') : '-'})
                  </span>
                  <div className="archive-actions">
                    {item.hasFile && (
                      <button type="button" className="btn btn-secondary archive-download" onClick={() => downloadRevision(item)} disabled={Boolean(downloadingId)}>
                        {downloadingId === item.id ? 'Downloading...' : 'Download'}
                      </button>
                    )}
                    <button type="button" className="btn danger archive-delete" onClick={() => deleteArchived(item)} disabled={busy}>
                      Delete
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <p className="verification-empty">No rate file has been applied for this customer yet. Trip income shows &quot;rate not configured&quot; until one is applied.</p>
      )}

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
