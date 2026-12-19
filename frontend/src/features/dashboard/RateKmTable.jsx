import React, { useEffect, useState } from 'react';
import * as api from '../../api/api';

// Rate KM table for one customer: upload Excel sheets (several allowed), then download or delete each one.
// The uploads are parsed and must be valid; their combined rows drive that customer's trip dropdowns and income.
export default function RateKmTable({ user, customerId }) {
  const [sheets, setSheets] = useState([]);
  const [file, setFile] = useState(null);
  const [fileInputKey, setFileInputKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const canManage = ['super_admin', 'customer_admin'].includes(user?.role);

  useEffect(() => {
    if (!canManage || !customerId) return undefined;
    let active = true;
    setSheets([]);
    api.getRateKmTable(customerId)
      .then((res) => { if (active) setSheets(res.data.sheets || []); })
      .catch((err) => { if (active) setError(err.response?.data?.error || 'Failed to load the Rate KM table'); });
    return () => { active = false; };
  }, [canManage, customerId]);

  if (!canManage) return null;

  function resetMessages() {
    setError('');
    setNotice('');
  }

  async function uploadSheet(event) {
    event.preventDefault();
    if (!file) return;
    resetMessages();
    setBusy(true);
    try {
      const res = await api.uploadRateKmTable(file, customerId);
      setSheets(res.data.sheets || []);
      setFile(null);
      setFileInputKey((key) => key + 1);
      setNotice('Rate KM table uploaded.');
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to upload the Rate KM table');
    } finally {
      setBusy(false);
    }
  }

  async function downloadSheet(sheet) {
    resetMessages();
    setBusy(true);
    try {
      const response = await api.downloadRateKmTable(sheet.id, customerId);
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      link.download = sheet.fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to download the Rate KM table');
    } finally {
      setBusy(false);
    }
  }

  async function deleteSheet(sheet) {
    if (!window.confirm(`Delete ${sheet.fileName}? Its KM rows will no longer be used for trips.`)) return;
    resetMessages();
    setBusy(true);
    try {
      const res = await api.deleteRateKmTable(sheet.id, customerId);
      setSheets(res.data.sheets || []);
      setNotice('Rate KM table deleted.');
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to delete the Rate KM table');
    } finally {
      setBusy(false);
    }
  }

  if (!customerId) {
    return (
      <div className="verification-card">
        <span className="verification-card-title">Rate KM table</span>
        <p className="verification-empty">Select a customer&apos;s vehicle to manage its Rate KM table.</p>
      </div>
    );
  }

  return (
    <div className={`verification-card${sheets.length ? ' verification-card--success' : ''}`}>
      <form onSubmit={uploadSheet}>
        <label htmlFor="rate-km-table-upload" className="verification-card-title">Rate KM table</label>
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
      </form>
      {sheets.length === 0 && (
        <p className="verification-empty">No Rate KM table has been uploaded for this customer yet.</p>
      )}
      {sheets.map((sheet) => (
        <div key={sheet.id} className="verification-list-block">
          <span>
            Uploaded file: <strong>{sheet.fileName}</strong>
            {sheet.uploadedAt && <> on {new Date(sheet.uploadedAt).toLocaleDateString('en-IN')}</>}
          </span>
          <div className="verification-card-actions">
            <button type="button" className="btn btn-primary" onClick={() => downloadSheet(sheet)} disabled={busy}>
              Download ↓
            </button>
            <button type="button" className="btn danger" onClick={() => deleteSheet(sheet)} disabled={busy}>
              Delete
            </button>
          </div>
        </div>
      ))}
      {notice && <p role="status" className="verification-status-success">{notice}</p>}
      {error && <p role="alert" className="error-text">{error}</p>}
    </div>
  );
}
