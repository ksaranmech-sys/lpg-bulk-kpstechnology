import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as api from '../../api/api';
import DashboardDisclosure from './DashboardDisclosure';
import { joinCorporation, splitCorporation } from '../../utils/corporationState';

export default function RouteKmTable({ user }) {
  const [routeKmTable, setRouteKmTable] = useState([]);
  const sortedRouteKmTable = useMemo(() => [...routeKmTable].sort((left, right) => (
    String(left.corporation || '').localeCompare(String(right.corporation || ''), undefined, { sensitivity: 'base' }) ||
    String(left.unloadingLocation || '').localeCompare(String(right.unloadingLocation || ''), undefined, { sensitivity: 'base' })
  )), [routeKmTable]);
  const [routeKmForm, setRouteKmForm] = useState({ loadingLocation: '', corporation: '', state: '', unloadingLocation: '', km: '' });
  const [routeKmError, setRouteKmError] = useState('');
  const [routeKmSaving, setRouteKmSaving] = useState(false);
  const [routeKmHasChanges, setRouteKmHasChanges] = useState(false);
  const [selectedRouteKmRows, setSelectedRouteKmRows] = useState([]);
  const [routeKmEditMode, setRouteKmEditMode] = useState(false);
  const [routeKmExcelBusy, setRouteKmExcelBusy] = useState(false);
  const routeKmFileInput = useRef(null);

  useEffect(() => {
    if (user?.role !== 'super_admin') {
      setRouteKmTable([]);
      return;
    }

    api
      .getMeta()
      .then((res) => {
        setRouteKmTable(res.data.routeKmTable || []);
        setRouteKmHasChanges(false);
      })
      .catch(() => {
        setRouteKmTable([]);
        setRouteKmHasChanges(false);
      });
  }, [user]);

  async function saveRouteKmTable() {
    setRouteKmError('');
    setRouteKmSaving(true);
    try {
      const nextTable = sortedRouteKmTable
        .filter((row) => row.loadingLocation || row.unloadingLocation || row.corporation || row.km !== '')
        .map((row) => ({
          ...row,
          loadingLocation: String(row.loadingLocation || '').trim(),
          corporation: String(row.corporation || '').trim(),
          unloadingLocation: String(row.unloadingLocation || '').trim(),
          km: Number(row.km),
        }));
      const res = await api.updateRouteKmTable(nextTable);
      setRouteKmTable(res.data.routeKmTable || []);
      setRouteKmHasChanges(false);
      setSelectedRouteKmRows([]);
      setRouteKmEditMode(false);
    } catch (err) {
      setRouteKmError(err.response?.data?.error || 'Failed to save route table');
    } finally {
      setRouteKmSaving(false);
    }
  }

  async function downloadRouteKmExcel() {
    setRouteKmError('');
    try {
      const response = await api.downloadRouteKmTable();
      const url = URL.createObjectURL(response.data);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'route-km-table.xlsx';
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setRouteKmError('Failed to download the KM table');
    }
  }

  async function uploadRouteKmExcel(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!window.confirm('Replace the whole KM table with the rows in this file? Unsaved changes on screen will be lost.')) return;

    setRouteKmError('');
    setRouteKmExcelBusy(true);
    try {
      const res = await api.uploadRouteKmTable(file);
      setRouteKmTable(res.data.routeKmTable || []);
      setRouteKmHasChanges(false);
      setSelectedRouteKmRows([]);
      setRouteKmEditMode(false);
    } catch (err) {
      const details = (err.response?.data?.errors || []).map((item) => `Row ${item.row}: ${item.message}.`);
      setRouteKmError([err.response?.data?.error || 'Failed to upload the KM table', ...details].join(' '));
    } finally {
      setRouteKmExcelBusy(false);
    }
  }

  function addRouteKmRow() {
    if (!routeKmForm.loadingLocation || !routeKmForm.unloadingLocation || !routeKmForm.corporation || routeKmForm.km === '') return;

    setRouteKmTable((current) => [
      ...current,
      {
        id: `row-${Date.now()}`,
        loadingLocation: routeKmForm.loadingLocation.trim(),
        corporation: joinCorporation(routeKmForm.corporation, routeKmForm.state),
        unloadingLocation: routeKmForm.unloadingLocation.trim(),
        km: Number(routeKmForm.km),
      },
    ]);

    setRouteKmForm({ loadingLocation: '', corporation: '', state: '', unloadingLocation: '', km: '' });
    setRouteKmHasChanges(true);
  }

  function deleteSelectedRouteKmRows() {
    if (!selectedRouteKmRows.length) return;
    setRouteKmTable((current) => current.filter((row) => {
      const rowId = row.id || `${row.loadingLocation}-${row.unloadingLocation}`;
      return !selectedRouteKmRows.includes(rowId);
    }));
    setSelectedRouteKmRows([]);
    setRouteKmEditMode(false);
    setRouteKmHasChanges(true);
  }

  function updateRouteKmRow(rowId, field, value) {
    setRouteKmTable((current) => current.map((row) => (
      (row.id || `${row.loadingLocation}-${row.unloadingLocation}`) === rowId ? { ...row, [field]: field === 'km' ? Number(value) : value } : row
    )));
    setRouteKmHasChanges(true);
  }

  return (
    <DashboardDisclosure title="KM Table" className="card" style={{ marginBottom: 20 }}>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              <th style={{ width: 44, textAlign: 'center', padding: '8px 12px' }}>Select</th>
              <th style={{ textAlign: 'left', padding: '8px 12px' }}>Loading Location</th>
              <th style={{ textAlign: 'left', padding: '8px 12px' }}>Unloading Location</th>
              <th style={{ textAlign: 'left', padding: '8px 12px' }}>Corporation</th>
              <th style={{ textAlign: 'left', padding: '8px 12px' }}>State</th>
              <th style={{ textAlign: 'left', padding: '8px 12px' }}>KM</th>
            </tr>
          </thead>
          <tbody>
            {sortedRouteKmTable.map((row) => {
              const routeRowId = row.id || `${row.loadingLocation}-${row.unloadingLocation}`;
              return (
                <tr key={routeRowId}>
                  <td style={{ padding: '8px 12px', textAlign: 'center' }}>
                    <input
                      type="checkbox"
                      checked={selectedRouteKmRows.includes(routeRowId)}
                      onChange={() => setSelectedRouteKmRows((current) => (
                        current.includes(routeRowId)
                          ? current.filter((id) => id !== routeRowId)
                          : [...current, routeRowId]
                      ))}
                      aria-label={`Select route ${row.loadingLocation} to ${row.unloadingLocation}`}
                      style={{ width: 'auto' }}
                    />
                  </td>
                  <td style={{ padding: '8px 12px' }}>
                    <input
                      value={row.loadingLocation}
                      onChange={(e) => updateRouteKmRow(routeRowId, 'loadingLocation', e.target.value)}
                      placeholder="Loading location"
                      disabled={!routeKmEditMode || !selectedRouteKmRows.includes(routeRowId)}
                      style={{ width: '100%' }}
                    />
                  </td>
                  <td style={{ padding: '8px 12px' }}>
                    <input
                      value={row.unloadingLocation}
                      onChange={(e) => updateRouteKmRow(routeRowId, 'unloadingLocation', e.target.value)}
                      placeholder="Unloading location"
                      disabled={!routeKmEditMode || !selectedRouteKmRows.includes(routeRowId)}
                      style={{ width: '100%' }}
                    />
                  </td>
                  <td style={{ padding: '8px 12px' }}>
                    <input
                      value={splitCorporation(row.corporation).corporation}
                      onChange={(e) => updateRouteKmRow(routeRowId, 'corporation', joinCorporation(e.target.value, splitCorporation(row.corporation).state))}
                      placeholder="Corporation"
                      disabled={!routeKmEditMode || !selectedRouteKmRows.includes(routeRowId)}
                      style={{ width: '100%' }}
                    />
                  </td>
                  <td style={{ padding: '8px 12px' }}>
                    <input
                      value={splitCorporation(row.corporation).state}
                      onChange={(e) => updateRouteKmRow(routeRowId, 'corporation', joinCorporation(splitCorporation(row.corporation).corporation, e.target.value))}
                      placeholder="State"
                      disabled={!routeKmEditMode || !selectedRouteKmRows.includes(routeRowId)}
                      style={{ width: '100%' }}
                    />
                  </td>
                  <td style={{ padding: '8px 12px' }}>
                    <input
                      type="number"
                      min="0"
                      value={row.km}
                      onChange={(e) => updateRouteKmRow(routeRowId, 'km', e.target.value)}
                      disabled={!routeKmEditMode || !selectedRouteKmRows.includes(routeRowId)}
                      style={{ width: '100%' }}
                    />
                  </td>
                </tr>
              );
            })}
            <tr>
              <td style={{ padding: '8px 12px' }} />
              <td style={{ padding: '8px 12px' }}>
                <input
                  value={routeKmForm.loadingLocation}
                  onChange={(e) => setRouteKmForm({ ...routeKmForm, loadingLocation: e.target.value })}
                  placeholder="Loading location"
                  style={{ width: '100%' }}
                />
              </td>
              <td style={{ padding: '8px 12px' }}>
                <input
                  value={routeKmForm.unloadingLocation}
                  onChange={(e) => setRouteKmForm({ ...routeKmForm, unloadingLocation: e.target.value })}
                  placeholder="Unloading location"
                  style={{ width: '100%' }}
                />
              </td>
              <td style={{ padding: '8px 12px' }}>
                <input
                  value={routeKmForm.corporation}
                  onChange={(e) => setRouteKmForm({ ...routeKmForm, corporation: e.target.value })}
                  placeholder="Corporation"
                  style={{ width: '100%' }}
                />
              </td>
              <td style={{ padding: '8px 12px' }}>
                <input
                  value={routeKmForm.state}
                  onChange={(e) => setRouteKmForm({ ...routeKmForm, state: e.target.value })}
                  placeholder="State"
                  style={{ width: '100%' }}
                />
              </td>
              <td style={{ padding: '8px 12px' }}>
                <input
                  type="number"
                  min="0"
                  value={routeKmForm.km}
                  onChange={(e) => setRouteKmForm({ ...routeKmForm, km: e.target.value })}
                  placeholder="KM"
                  style={{ width: '100%' }}
                />
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      {routeKmError && <p className="error-text" style={{ marginTop: 12 }}>{routeKmError}</p>}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginTop: 14 }}>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="btn secondary" onClick={addRouteKmRow}>
            Add route
          </button>
          <button type="button" className="btn secondary" onClick={downloadRouteKmExcel}>
            Download Excel
          </button>
          <button
            type="button"
            className="btn secondary"
            disabled={routeKmExcelBusy}
            onClick={() => routeKmFileInput.current?.click()}
          >
            {routeKmExcelBusy ? 'Uploading...' : 'Upload Excel'}
          </button>
          <input
            ref={routeKmFileInput}
            type="file"
            accept=".xls,.xlsx"
            onChange={uploadRouteKmExcel}
            aria-label="Upload KM table Excel file"
            style={{ display: 'none' }}
          />
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn secondary"
            disabled={!selectedRouteKmRows.length}
            onClick={() => setRouteKmEditMode(true)}
          >
            Edit selected
          </button>
          <button
            type="button"
            className="btn danger"
            disabled={!selectedRouteKmRows.length}
            onClick={deleteSelectedRouteKmRows}
          >
            Delete selected
          </button>
          <button type="button" className="btn" disabled={!routeKmHasChanges || routeKmSaving} onClick={saveRouteKmTable}>
            {routeKmSaving ? 'Saving...' : 'Save changes'}
          </button>
        </div>
      </div>
    </DashboardDisclosure>
  );
}
