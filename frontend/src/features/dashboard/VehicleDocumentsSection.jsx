import React, { useEffect, useState } from 'react';
import * as api from '../../api/api';
import DashboardDisclosure from './DashboardDisclosure';

const MANUAL_ENTRY = 'manual';
const COMPANY_SCOPE = 'company';
const ALL_SCOPES = 'all';
const ACCEPTED_FILE_TYPES = '.pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png';

function errorMessage(error, fallback) {
  return error?.response?.data?.error || error?.message || fallback;
}

function findDocumentType(documentTypes, name) {
  const normalized = name.trim().toLowerCase();
  return documentTypes.find((type) => type.label.toLowerCase() === normalized);
}

function formatExpiry(value) {
  if (!value) return '';
  return new Date(value).toLocaleDateString('en-IN', { timeZone: 'UTC' });
}

const emptyForm = { vehicleId: '', documentName: '', expiryDate: '' };
const emptySearch = { scope: ALL_SCOPES, documentName: '' };

function documentMatchesSearch(document, search) {
  if (search.scope === COMPANY_SCOPE && !document.isCompanyDocument) return false;
  if (search.scope !== ALL_SCOPES && search.scope !== COMPANY_SCOPE
    && String(document.vehicle?._id || document.vehicle || '') !== search.scope) return false;
  const name = search.documentName.trim().toLowerCase();
  return !name || document.documentLabel.toLowerCase().includes(name);
}

export default function VehicleDocumentsSection({ vehicles = [], onRemindersSynced }) {
  const [documentTypes, setDocumentTypes] = useState([]);
  const [documents, setDocuments] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [search, setSearch] = useState(emptySearch);
  const [appliedSearch, setAppliedSearch] = useState(emptySearch);
  const [file, setFile] = useState(null);
  const [fileInputKey, setFileInputKey] = useState(0);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const selectedVehicleId = form.vehicleId || String(vehicles[0]?._id || '');
  const visibleDocuments = documents.filter((document) => documentMatchesSearch(document, appliedSearch));

  async function loadDocuments() {
    const response = await api.listVehicleDocuments();
    setDocuments(response.data.documents || []);
    setDocumentTypes(response.data.documentTypes || []);
  }

  useEffect(() => {
    let active = true;
    loadDocuments()
      .catch((loadError) => {
        if (active) setError(errorMessage(loadError, 'Failed to load vehicle documents'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  function updateForm(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
    setError('');
    setMessage('');
  }

  async function handleUpload(event) {
    event.preventDefault();
    setError('');
    setMessage('');
    if (!selectedVehicleId) return setError('Select a vehicle or Company document');
    const documentName = form.documentName.trim();
    if (!documentName) return setError('Enter the document name');
    if (!file) return setError('Choose a file to upload');

    const matchedType = findDocumentType(documentTypes, documentName);
    const isCompany = selectedVehicleId === COMPANY_SCOPE;
    setUploading(true);
    try {
      const response = await api.createVehicleDocument({
        scope: isCompany ? COMPANY_SCOPE : undefined,
        vehicleId: isCompany ? '' : selectedVehicleId,
        documentType: matchedType?.key || MANUAL_ENTRY,
        manualLabel: documentName,
        expiryDate: form.expiryDate,
      }, file);
      if (response.data.documentReminders && onRemindersSynced) {
        onRemindersSynced(response.data.vehicleId, response.data.documentReminders);
      }
      setMessage(isCompany ? 'Company document uploaded.' : 'Document uploaded.');
      setForm((current) => ({ ...emptyForm, vehicleId: current.vehicleId }));
      setFile(null);
      setFileInputKey((key) => key + 1);
      await loadDocuments();
    } catch (uploadError) {
      setError(errorMessage(uploadError, 'Failed to upload vehicle document'));
      await loadDocuments().catch(() => {});
    } finally {
      setUploading(false);
    }
  }

  async function downloadDocument(document) {
    setBusyId(document._id);
    setError('');
    try {
      const response = await api.downloadVehicleDocumentFile(document._id);
      const url = URL.createObjectURL(response.data);
      const link = window.document.createElement('a');
      link.href = url;
      link.download = document.originalName;
      window.document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (downloadError) {
      setError(errorMessage(downloadError, 'Failed to download vehicle document'));
    } finally {
      setBusyId('');
    }
  }

  async function deleteDocument(document) {
    if (!window.confirm(`Delete "${document.documentLabel}"? This cannot be undone.`)) return;
    setBusyId(document._id);
    setError('');
    try {
      await api.deleteVehicleDocument(document._id);
      setDocuments((current) => current.filter((item) => item._id !== document._id));
      setMessage('Document deleted.');
    } catch (deleteError) {
      setError(errorMessage(deleteError, 'Failed to delete vehicle document'));
    } finally {
      setBusyId('');
    }
  }

  return (
    <DashboardDisclosure
      title="Vehicle Documents"
      className="card"
      dashboardSection="vehicle-documents"
      iconSrc="/dashboard-icons/vehicle_documents.png"
    >
      {vehicles.length === 0 ? (
        <p style={{ margin: 0, color: '#666' }}>No vehicles available.</p>
      ) : (
        <form className="vehicle-document-form" onSubmit={handleUpload}>
          <div className="vehicle-document-row">
            <div className="field">
              <label htmlFor="vehicle-document-vehicle">Vehicle &amp; Company document</label>
              <select
                id="vehicle-document-vehicle"
                value={selectedVehicleId}
                onChange={(event) => updateForm('vehicleId', event.target.value)}
              >
                <option value={COMPANY_SCOPE}>Company document</option>
                {vehicles.map((vehicle) => (
                  <option key={vehicle._id} value={String(vehicle._id)}>
                    {vehicle.vehicleNumber}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="vehicle-document-name">Document</label>
              <input
                id="vehicle-document-name"
                type="text"
                list="vehicle-document-options"
                maxLength={120}
                placeholder="Document"
                autoComplete="off"
                value={form.documentName}
                onChange={(event) => updateForm('documentName', event.target.value)}
              />
              <datalist id="vehicle-document-options">
                {documentTypes.map((type) => (
                  <option key={type.key} value={type.label} />
                ))}
              </datalist>
            </div>
            <div className="field">
              <label htmlFor="vehicle-document-file">File (PDF, JPG, PNG)</label>
              <input
                key={fileInputKey}
                id="vehicle-document-file"
                type="file"
                accept={ACCEPTED_FILE_TYPES}
                onChange={(event) => {
                  setFile(event.target.files?.[0] || null);
                  setError('');
                  setMessage('');
                }}
              />
            </div>
            <div className="field vehicle-document-expiry">
              <label htmlFor="vehicle-document-expiry">Expiry date (optional)</label>
              <input
                id="vehicle-document-expiry"
                type="date"
                value={form.expiryDate}
                onChange={(event) => updateForm('expiryDate', event.target.value)}
              />
            </div>
            <div className="vehicle-document-submit">
              <button type="submit" disabled={uploading}>
                {uploading ? 'Uploading...' : 'Upload'}
              </button>
            </div>
          </div>
        </form>
      )}

      {error && <p role="alert" style={{ color: '#b91c1c' }}>{error}</p>}
      {message && <p role="status" style={{ color: '#166534' }}>{message}</p>}

      {!loading && documents.length > 0 && (
        <form
          className="vehicle-document-form"
          style={{ marginTop: 16 }}
          onSubmit={(event) => {
            event.preventDefault();
            setAppliedSearch({ ...search });
          }}
        >
          <div className="vehicle-document-row">
            <div className="field">
              <label htmlFor="vehicle-document-search-scope">Vehicle &amp; Company document</label>
              <select
                id="vehicle-document-search-scope"
                value={search.scope}
                onChange={(event) => setSearch((current) => ({ ...current, scope: event.target.value }))}
              >
                <option value={ALL_SCOPES}>All</option>
                <option value={COMPANY_SCOPE}>Company document</option>
                {vehicles.map((vehicle) => (
                  <option key={vehicle._id} value={String(vehicle._id)}>
                    {vehicle.vehicleNumber}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="vehicle-document-search-name">Document name</label>
              <input
                id="vehicle-document-search-name"
                type="text"
                placeholder="Search document name"
                autoComplete="off"
                value={search.documentName}
                onChange={(event) => setSearch((current) => ({ ...current, documentName: event.target.value }))}
              />
            </div>
            <div className="vehicle-document-submit">
              <button type="submit">Search</button>
              <button
                type="button"
                onClick={() => {
                  setSearch(emptySearch);
                  setAppliedSearch(emptySearch);
                }}
              >
                Reset
              </button>
            </div>
          </div>
        </form>
      )}

      {loading ? (
        <p>Loading documents...</p>
      ) : documents.length === 0 ? (
        <p style={{ color: '#666' }}>No documents uploaded yet.</p>
      ) : visibleDocuments.length === 0 ? (
        <p style={{ color: '#666' }}>No documents match this search.</p>
      ) : (
        <ul className="vehicle-document-list" style={{ listStyle: 'none', padding: 0, margin: '16px 0 0' }}>
          {visibleDocuments.map((document) => (
            <li
              key={document._id}
              style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '8px 0' }}
            >
              <span>
                <strong>{document.isCompanyDocument ? 'Company document' : document.vehicle?.vehicleNumber || 'Vehicle'}</strong> — {document.documentLabel}
                {' '}({document.expiryDate ? `expires ${formatExpiry(document.expiryDate)}` : 'no expiry date'})
              </span>
              <span style={{ display: 'flex', gap: 8 }}>
                <button type="button" onClick={() => downloadDocument(document)} disabled={busyId === document._id}>
                  Download
                </button>
                <button type="button" onClick={() => deleteDocument(document)} disabled={busyId === document._id}>
                  Delete
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </DashboardDisclosure>
  );
}
