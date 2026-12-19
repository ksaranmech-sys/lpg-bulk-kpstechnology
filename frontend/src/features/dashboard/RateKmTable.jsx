import React, { useEffect, useState } from 'react';
import * as api from '../../api/api';

// Rate KM table for one customer: upload one Excel sheet, then download it or delete it to upload another.
// The upload is parsed and must be valid; the parsed rows then drive that customer's trip dropdowns and income.
export default function RateKmTable({ user, customerId }) {
  const [sheet, setSheet] = useState(null);
  const [file, setFile] = useState(null);
  const [fileInputKey, setFileInputKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const canManage = ['super_admin', 'customer_admin'].includes(user?.role);

  useEffect(() => {
    if (!canManage || !customerId) return undefined;
    let active = true;
    setSheet(null);
    api.getRateKmTable(customerId)
      .then((res) => { if (active) setSheet(res.data.sheet); })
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
      setSheet(res.data.sheet);
      setFile(null);
      setFileInputKey((key) => key + 1);
      setNotice('Rate KM table uploaded.');
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to upload the Rate KM table');
    } finally {
      setBusy(false);
    }
  }

  async function downloadSheet() {
    resetMessages();
    setBusy(true);
    try {
      const response = await api.downloadRateKmTable(customerId);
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

  async function deleteSheet() {
    if (!window.confirm(`Delete ${sheet.fileName}? You can upload a new Rate KM table afterwards.`)) return;
    resetMessages();
    setBusy(true);
    try {
      const res = await api.deleteRateKmTable(customerId);
      setSheet(res.data.sheet);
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

  if (sheet) {
    return (
      <div className="verification-card verification-card--success">
        <span className="verification-card-title">Rate KM table</span>
        <div className="verification-list-block">
          <span>
            Uploaded file: <strong>{sheet.fileName}</strong>
            {sheet.uploadedAt && <> on {new Date(sheet.uploadedAt).toLocaleDateString('en-IN')}</>}
          </span>
        </div>
        <div className="verification-card-actions">
          <button type="button" className="btn btn-primary" onClick={downloadSheet} disabled={busy}>
            Download ↓
          </button>
          <button type="button" className="btn danger" onClick={deleteSheet} disabled={busy}>
            Delete
          </button>
        </div>
        {notice && <p role="status" className="verification-status-success">{notice}</p>}
        {error && <p role="alert" className="error-text">{error}</p>}
      </div>
    );
  }

  return (
    <form onSubmit={uploadSheet} className="verification-card">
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
      <p className="verification-empty">No Rate KM table has been uploaded for this customer yet.</p>
      {notice && <p role="status" className="verification-status-success">{notice}</p>}
      {error && <p role="alert" className="error-text">{error}</p>}
    </form>
  );
}
