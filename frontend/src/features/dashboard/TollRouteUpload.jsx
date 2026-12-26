import React, { useEffect, useState } from 'react';
import * as api from '../../api/api';

export const TOLL_ROUTE_SAMPLE_TYPE = 'Toll route Sample';
const errorFallback = 'Failed to load toll route files.';

function errorMessage(error, fallback = 'Failed to update toll route files.') {
  return error.response?.data?.error
    || (error.name !== 'AxiosError' && error.message)
    || fallback;
}

// Customer-level toll route files: upload several PDF/Excel/CSV files, then download or delete each one.
// Files are stored only; they are not parsed or matched to trips.
export default function TollRouteUpload({ customerId }) {
  const [files, setFiles] = useState([]);
  const [file, setFile] = useState(null);
  const [fileInputKey, setFileInputKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [tollRouteSample, setTollRouteSample] = useState(null);

  useEffect(() => {
    let active = true;
    api.getMeta()
      .then((response) => {
        const samples = (response.data.verificationSamples || [])
          .filter((sample) => sample.sampleType === TOLL_ROUTE_SAMPLE_TYPE);
        if (active) setTollRouteSample(samples[samples.length - 1] || null);
      })
      .catch(() => { if (active) setTollRouteSample(null); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!customerId) return undefined;
    let active = true;
    setFiles([]);
    setError('');
    setNotice('');
    setLoading(true);
    api.listTollRouteFiles({ customerId })
      .then((response) => { if (active) setFiles(response.data.files || []); })
      .catch((requestError) => { if (active) setError(errorMessage(requestError, errorFallback)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [customerId]);

  function resetMessages() {
    setError('');
    setNotice('');
  }

  async function uploadFile(event) {
    event.preventDefault();
    if (!file) return;
    resetMessages();
    setBusy(true);
    try {
      const response = await api.createTollRouteFile({ customerId }, file);
      setFiles((current) => [response.data.file, ...current.filter((entry) => entry._id !== response.data.file._id)]);
      setFile(null);
      setFileInputKey((key) => key + 1);
      setNotice('Toll route file uploaded.');
    } catch (requestError) {
      setError(errorMessage(requestError, 'Failed to upload toll route file.'));
    } finally {
      setBusy(false);
    }
  }

  async function downloadFile(item) {
    resetMessages();
    setBusy(true);
    try {
      const response = await api.downloadTollRouteFile(item._id);
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      link.download = item.originalName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => window.URL.revokeObjectURL(url), 1000);
    } catch (requestError) {
      setError(errorMessage(requestError, 'Failed to download toll route file.'));
    } finally {
      setBusy(false);
    }
  }

  async function deleteFile(item) {
    if (!window.confirm(`Delete "${item.originalName}"? This cannot be undone.`)) return;
    resetMessages();
    setBusy(true);
    try {
      await api.deleteTollRouteFile(item._id);
      setFiles((current) => current.filter((entry) => entry._id !== item._id));
      setNotice('Toll route file deleted.');
    } catch (requestError) {
      setError(errorMessage(requestError, 'Failed to delete toll route file.'));
    } finally {
      setBusy(false);
    }
  }

  if (!customerId) {
    return (
      <div className="verification-card">
        <span className="verification-card-title">Toll route</span>
        <p className="verification-empty">Select a customer&apos;s vehicle to manage its toll route files.</p>
      </div>
    );
  }

  async function downloadTollRouteSample() {
    resetMessages();
    setBusy(true);
    try {
      const response = await api.downloadVerificationSample(tollRouteSample.id);
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      link.download = tollRouteSample.originalName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => window.URL.revokeObjectURL(url), 1000);
    } catch (requestError) {
      setError(errorMessage(requestError, 'Failed to download the toll route sample.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={`verification-card${files.length ? ' verification-card--success' : ''}`}>
      <div className="toll-saved-box" style={{ borderTop: 'none', paddingTop: 0, paddingBottom: 16, borderBottom: '1px solid #e3ecee' }}>
        <h5 className="section-title" style={{ margin: 0 }}>Toll route files</h5>
      {tollRouteSample && (
        <div className="toll-saved-item">
          <span className="toll-saved-name">
            Sample: <strong>{tollRouteSample.originalName}</strong>
          </span>
          <span className="toll-saved-actions">
            <button type="button" className="btn btn-primary" onClick={downloadTollRouteSample} disabled={busy}>
              Download ↓
            </button>
          </span>
        </div>
      )}
      {loading && <p>Loading toll route files...</p>}
      {!loading && files.length === 0 && (
        <p className="verification-empty">No toll route file has been uploaded for this customer yet.</p>
      )}
      {files.map((item) => (
        <div key={item._id} className="toll-saved-item">
          <span className="toll-saved-name">
            Uploaded file: <strong>{item.originalName}</strong>
            {item.createdAt && <> on {new Date(item.createdAt).toLocaleDateString('en-IN')}</>}
          </span>
          <span className="toll-saved-actions">
            <button type="button" className="btn btn-primary" onClick={() => downloadFile(item)} disabled={busy}>
              Download ↓
            </button>
            <button type="button" className="btn danger" onClick={() => deleteFile(item)} disabled={busy}>
              Delete
            </button>
          </span>
        </div>
      ))}
      </div>
      <form onSubmit={uploadFile} className="toll-upload-form">
        <label htmlFor="toll-route-upload">Toll route</label>
        <div className="toll-upload-row">
          <input
            key={fileInputKey}
            id="toll-route-upload"
            type="file"
            className="verification-file-input"
            accept=".pdf,.xls,.xlsx,.csv,application/pdf,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
            onChange={(event) => {
              setFile(event.target.files?.[0] || null);
              resetMessages();
            }}
          />
          <button type="submit" className="btn btn-primary" disabled={!file || busy}>
            {busy && file ? 'Uploading...' : 'Upload'}
          </button>
        </div>
      </form>
      {notice && <p role="status" className="verification-status-success">{notice}</p>}
      {error && <p role="alert" className="error-text">{error}</p>}
    </div>
  );
}
