import React, { useEffect, useMemo, useState } from 'react';
import { MAINTENANCE_EXPENSE_CATEGORIES, VEHICLE_EXPENSE_CATEGORIES, VEHICLE_TYRE_MAKERS, VEHICLE_TYRE_POSITION_OPTIONS, formatMonthLabel, isTyreExpenseCategory, monthKey, wholeNumberInput } from '@kps/shared';
import * as api from '../../api/api';
import ComboBoxInput from '../../components/ComboBoxInput';
import SearchableVehicleSelect from '../../components/SearchableVehicleSelect';
import { WarrantyVehicleGroup } from './VehicleWarrantyDetails';

const EMPTY_FORM = { category: '', tyreMaker: '', tyreModel: '', tyrePosition: '', tyreNumber: '', tyreNumber2: '', amount: '', date: '', note: '', photos: [], removePhoto: false };
// Same single-line grid as the Warranty rows.
const MAINTENANCE_ROW_STYLE = {
  display: 'grid',
  gridTemplateColumns: '92px minmax(130px, 1.2fr) minmax(130px, 1.3fr) 110px minmax(170px, 2fr) 110px 150px',
  gap: '8px 14px',
  alignItems: 'start',
};

function formatRs(value) {
  return `Rs ${Math.round(Number(value) || 0).toLocaleString('en-IN')}`;
}

function toInputDate(value) {
  return value ? new Date(value).toISOString().slice(0, 10) : '';
}

// Receipts saved before multi-photo support only have the single `photo` field.
function expensePhotoUrls(expense) {
  if (expense.photos?.length) return expense.photos.map((entry) => entry.url).filter(Boolean);
  return expense.photo?.url ? [expense.photo.url] : [];
}

function expenseVehicleId(expense) {
  return String(expense.vehicle?._id || expense.vehicle);
}

// Strips the client-only photo state from a form before sending it to the API.
function expensePayload(state) {
  const { photos, removePhoto, ...fields } = state;
  return { ...fields, amount: Number(state.amount) };
}

// Add, edit, and delete vehicle running costs (kind="running") or maintenance expenses (kind="maintenance").
// Both kinds share one layout: a header with Vehicle/Year/Month filters and one collapsible card per vehicle.
export default function DriverVehicleExpenses({ customerId, vehicles = [], vehicle, setError, kind = 'running', filters, onFiltersChange, onDownloadPdf, onDownloadExcel }) {
  const isMaintenance = kind === 'maintenance';
  const categoryOptions = isMaintenance ? MAINTENANCE_EXPENSE_CATEGORIES : VEHICLE_EXPENSE_CATEGORIES;
  const [expenses, setExpenses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [showAddForm, setShowAddForm] = useState(false);
  const [editId, setEditId] = useState('');
  const [editForm, setEditForm] = useState(EMPTY_FORM);
  const [editSaving, setEditSaving] = useState(false);
  // Filters are controlled by the parent when `filters` is passed, otherwise kept here.
  const [internalFilters, setInternalFilters] = useState(() => ({ year: new Date().getFullYear(), vehicle: 'all', month: 'all' }));
  const activeFilters = filters || internalFilters;
  const { year, vehicle: vehicleFilter, month } = activeFilters;
  // Filters default to every vehicle and every month: 'all' or a vehicle id, and 'all' or 'MM'.
  function updateFilters(patch) {
    if (onFiltersChange) onFiltersChange({ ...activeFilters, ...patch });
    else setInternalFilters((current) => ({ ...current, ...patch }));
  }
  const setYear = (value) => updateFilters({ year: value });
  const setVehicleFilter = (value) => updateFilters({ vehicle: value });
  const setMonth = (value) => updateFilters({ month: value });
  const [formVehicleId, setFormVehicleId] = useState('');

  useEffect(() => {
    if (!customerId) return;
    setLoading(true);
    api.listVehicleExpenses({ customerId, kind })
      .then((res) => setExpenses(res.data.expenses || []))
      .catch((err) => setError(err.response?.data?.error || 'Failed to load vehicle expenses'))
      .finally(() => setLoading(false));
  }, [customerId, kind, setError]);

  // Vehicle that new entries are saved to.
  const addVehicleId = vehicleFilter === 'all' ? formVehicleId : vehicleFilter;

  const years = useMemo(() => {
    const set = new Set(expenses.map((expense) => new Date(expense.date).getFullYear()).filter(Number.isFinite));
    set.add(new Date().getFullYear());
    return Array.from(set).sort().reverse();
  }, [expenses]);

  async function addExpense(event) {
    event.preventDefault();
    setError('');
    if (!addVehicleId) {
      setError('Select a vehicle');
      return;
    }
    setSaving(true);
    try {
      const res = await api.createVehicleExpense({ ...expensePayload(form), vehicleId: addVehicleId, kind }, form.photos);
      setExpenses((current) => [res.data.expense, ...current]);
      setForm(EMPTY_FORM);
      setShowAddForm(false);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to add vehicle expense');
    } finally {
      setSaving(false);
    }
  }

  function startEdit(expense) {
    if (!expense) return;
    setEditId(expense._id);
    setEditForm({
      category: expense.category || '',
      tyreMaker: expense.tyreMaker || '',
      tyreModel: expense.tyreModel || '',
      tyrePosition: expense.tyrePosition || '',
      tyreNumber: expense.tyreNumber || '',
      tyreNumber2: expense.tyreNumber2 || '',
      amount: expense.amount == null ? '' : String(Math.round(Number(expense.amount))),
      date: toInputDate(expense.date),
      note: expense.note || '',
      photos: [],
      removePhoto: false,
    });
    setError('');
  }

  function cancelEdit() {
    setEditId('');
    setEditForm(EMPTY_FORM);
  }

  async function saveEdit(event) {
    event.preventDefault();
    if (!editId) return;
    setError('');
    setEditSaving(true);
    try {
      const payload = expensePayload(editForm);
      if (editForm.removePhoto && !editForm.photos.length) payload.removePhoto = true;
      const res = await api.updateVehicleExpense(editId, payload, editForm.photos);
      setExpenses((current) => current.map((expense) => (expense._id === editId ? res.data.expense : expense)));
      cancelEdit();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to update vehicle expense');
    } finally {
      setEditSaving(false);
    }
  }

  async function removeExpense(expenseId) {
    if (!window.confirm('Delete this vehicle expense?')) return;
    setError('');
    try {
      await api.deleteVehicleExpense(expenseId);
      setExpenses((current) => current.filter((expense) => expense._id !== expenseId));
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to delete vehicle expense');
    }
  }

  // Tyre numbers are reused only from earlier entries of the same vehicle.
  function previousTyreNumbers(position, excludeExpenseId = '', scopeVehicleId = '') {
    const previousExpense = expenses
      .filter((expense) => (
        expense._id !== excludeExpenseId
        && expenseVehicleId(expense) === String(scopeVehicleId)
        && isTyreExpenseCategory(expense.category)
        && expense.tyrePosition === position
      ))
      .sort((a, b) => new Date(b.date || b.createdAt) - new Date(a.date || a.createdAt))[0];
    return {
      tyreNumber: previousExpense?.tyreNumber || '',
      tyreNumber2: previousExpense?.tyreNumber2 || '',
    };
  }

  function renderFields(state, setState, existingPhotoUrls = [], expenseId = '', scopeVehicleId = '') {
    return (
      <>
        <div className="grid-2">
          <div className="field">
            <label>Expense Type</label>
            <ComboBoxInput
              value={state.category}
              onChange={(category) => setState((current) => ({
                ...current,
                category,
                tyreMaker: isTyreExpenseCategory(category) ? current.tyreMaker : '',
                tyreModel: isTyreExpenseCategory(category) ? current.tyreModel : '',
                tyrePosition: isTyreExpenseCategory(category) ? current.tyrePosition : '',
                tyreNumber: isTyreExpenseCategory(category) ? current.tyreNumber : '',
                tyreNumber2: isTyreExpenseCategory(category) ? current.tyreNumber2 : '',
              }))}
              options={categoryOptions}
              placeholder="Select or enter expense type"
              required
            />
          </div>
          <div className="field">
            <label>Amount (Rs)</label>
            <input type="text" inputMode="numeric" pattern="\d+" title="Enter a whole number (no decimals)" value={state.amount} onChange={(e) => setState({ ...state, amount: wholeNumberInput(e.target.value) })} required />
          </div>
          {isTyreExpenseCategory(state.category) && (
            <>
              <div className="field">
                <label>Maker Name</label>
                <ComboBoxInput
                  value={state.tyreMaker}
                  onChange={(tyreMaker) => setState({ ...state, tyreMaker })}
                  options={VEHICLE_TYRE_MAKERS}
                  placeholder="Select or enter maker name"
                  required
                />
              </div>
              <div className="field">
                <label>Model</label>
                <input value={state.tyreModel} onChange={(e) => setState({ ...state, tyreModel: e.target.value })} maxLength={100} required />
              </div>
              <div className="field">
                <label>Tyre Position</label>
                <select
                  value={state.tyrePosition}
                  onChange={(e) => {
                    const tyrePosition = e.target.value;
                    const previousNumbers = previousTyreNumbers(tyrePosition, expenseId, scopeVehicleId);
                    setState((current) => ({
                      ...current,
                      tyrePosition,
                      ...(
                        tyrePosition === current.tyrePosition
                          ? {}
                          : previousNumbers
                      ),
                    }));
                  }}
                  required
                >
                  <option value="">Select tyre position</option>
                  {VEHICLE_TYRE_POSITION_OPTIONS.map((position) => (
                    <option key={position.value} value={position.value}>{position.label}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Tyre Number 1</label>
                <input value={state.tyreNumber} onChange={(e) => setState({ ...state, tyreNumber: e.target.value })} maxLength={50} required />
              </div>
              <div className="field">
                <label>Tyre Number 2</label>
                <input value={state.tyreNumber2} onChange={(e) => setState({ ...state, tyreNumber2: e.target.value })} maxLength={50} required />
              </div>
            </>
          )}
        </div>
        <div className="grid-2">
          <div className="field">
            <label>Date</label>
            <input type="date" value={state.date} onChange={(e) => setState({ ...state, date: e.target.value })} required />
          </div>
          <div className="field">
            <label>Note (optional)</label>
            <input value={state.note} onChange={(e) => setState({ ...state, note: e.target.value })} />
          </div>
        </div>
        <div className="field">
          <label>Receipt photo (optional)</label>
          <input
            type="file"
            accept="image/*"
            multiple
            onChange={(e) => {
              const added = Array.from(e.target.files || []);
              e.target.value = '';
              if (added.length) setState({ ...state, photos: [...state.photos, ...added], removePhoto: false });
            }}
          />
          {state.photos.length > 0 && (
            <div style={{ fontSize: 13, marginTop: 6, display: 'flex', gap: 10, alignItems: 'center' }}>
              <span>{state.photos.length} photo{state.photos.length > 1 ? 's' : ''} selected</span>
              <button type="button" className="salary-archive-link" onClick={() => setState({ ...state, photos: [] })}>Clear</button>
            </div>
          )}
          {existingPhotoUrls.length > 0 && state.photos.length === 0 && (
            <div style={{ fontSize: 13, marginTop: 6, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
              {state.removePhoto ? (
                <>
                  <span>Current photos will be removed.</span>
                  <button type="button" className="salary-archive-link" onClick={() => setState({ ...state, removePhoto: false })}>Keep photos</button>
                </>
              ) : (
                <>
                  {existingPhotoUrls.map((url, index) => (
                    <a key={url} href={url} target="_blank" rel="noreferrer">View photo {index + 1}</a>
                  ))}
                  <button type="button" className="salary-archive-link" onClick={() => setState({ ...state, removePhoto: true })}>Remove photos</button>
                </>
              )}
            </div>
          )}
        </div>
      </>
    );
  }

  function renderGroupedExpenses() {
    const label = isMaintenance ? 'Maintenance' : 'Vehicle';
    const vehicleOptions = vehicles.length ? vehicles : (vehicle ? [vehicle] : []);
    const allVehicles = vehicleFilter === 'all';
    const selectedVehicle = vehicleOptions.find((item) => String(item._id) === vehicleFilter) || vehicle;
    const periodKey = month === 'all' ? '' : `${year}-${month}`;
    const periodLabel = periodKey ? formatMonthLabel(periodKey) : String(year);
    const yearEntries = expenses.filter((expense) => String(monthKey(expense.date) || '').startsWith(`${year}-`));
    const periodEntries = yearEntries.filter((expense) => !periodKey || monthKey(expense.date) === periodKey);
    const groups = allVehicles ? vehicleOptions : vehicleOptions.filter((item) => String(item._id) === vehicleFilter);
    const sumOf = (entries) => entries.reduce((sum, expense) => sum + (Number(expense.amount) || 0), 0);
    const groupVehicleIds = new Set(groups.map((item) => String(item._id)));
    const shownPeriodTotal = sumOf(periodEntries.filter((expense) => groupVehicleIds.has(expenseVehicleId(expense))));
    const shownYearTotal = sumOf(yearEntries.filter((expense) => groupVehicleIds.has(expenseVehicleId(expense))));
    return (
      <section className="card" style={{ marginTop: 24 }} aria-labelledby={`${kind}-expenses-title`}>
        <div className="section-detail-header">
          <h4 id={`${kind}-expenses-title`} className="section-title section-detail-title">
            {label} Expenses - {allVehicles ? 'All Vehicles' : selectedVehicle?.vehicleNumber} - {periodLabel}
          </h4>
          <div className="section-detail-periods section-detail-periods-with-action">
            <button type="button" className="btn" onClick={() => setShowAddForm((current) => !current)}>
              {showAddForm ? 'Close Add' : 'Add'}
            </button>
            <div className="section-period-field section-period-vehicle">
              <label htmlFor={`${kind}-vehicle-filter`}>Vehicle</label>
              <SearchableVehicleSelect
                id={`${kind}-vehicle-filter`}
                vehicles={vehicleOptions}
                value={allVehicles ? '' : vehicleFilter}
                onChange={(next) => { setVehicleFilter(next || 'all'); cancelEdit(); }}
                allOptionLabel="All vehicles"
                placeholder="Search vehicle"
              />
            </div>
            <div className="section-period-field section-period-year">
              <label htmlFor={`${kind}-year-filter`}>Year</label>
              <select id={`${kind}-year-filter`} value={year} onChange={(e) => { setYear(Number(e.target.value)); cancelEdit(); }}>
                {years.map((value) => <option key={value} value={value}>{value}</option>)}
              </select>
            </div>
            <div className="section-period-field section-period-month">
              <label htmlFor={`${kind}-month-filter`}>Month</label>
              <select id={`${kind}-month-filter`} value={month} onChange={(e) => { setMonth(e.target.value); cancelEdit(); }}>
                <option value="all">All months</option>
                {Array.from({ length: 12 }, (_, index) => {
                  const mm = String(index + 1).padStart(2, '0');
                  return <option key={mm} value={mm}>{formatMonthLabel(`${year}-${mm}`)}</option>;
                })}
              </select>
            </div>
            {onDownloadPdf && (
              <button type="button" className="btn" onClick={onDownloadPdf} disabled={loading || vehicles.length === 0}>
                Download PDF
              </button>
            )}
            {onDownloadExcel && (
              <button type="button" className="btn" onClick={onDownloadExcel} disabled={loading || vehicles.length === 0}>
                Download Excel
              </button>
            )}
          </div>
        </div>
        {showAddForm && (
          <form onSubmit={addExpense} style={{ marginBottom: 16 }}>
            <h4 style={{ marginTop: 0 }}>Add {label} Expense</h4>
            {allVehicles && (
              <div className="field" style={{ maxWidth: 420 }}>
                <label htmlFor={`${kind}-add-vehicle`}>Vehicle</label>
                <select id={`${kind}-add-vehicle`} value={formVehicleId} onChange={(e) => setFormVehicleId(e.target.value)} required>
                  <option value="">Select vehicle</option>
                  {vehicleOptions.map((item) => <option key={item._id} value={String(item._id)}>{item.vehicleNumber}</option>)}
                </select>
              </div>
            )}
            {renderFields(form, setForm, [], '', addVehicleId)}
            <button className="btn" disabled={saving} type="submit">{saving ? 'Saving...' : 'Add Expense'}</button>
          </form>
        )}
        {loading ? <p>Loading {label.toLowerCase()} expenses...</p> : groups.map((item) => {
          const itemId = String(item._id);
          const itemPeriodEntries = periodEntries.filter((expense) => expenseVehicleId(expense) === itemId);
          const itemYearTotal = sumOf(yearEntries.filter((expense) => expenseVehicleId(expense) === itemId));
          return (
          <WarrantyVehicleGroup key={itemId} title={item.vehicleNumber} defaultExpanded={false}>
            {itemPeriodEntries.length === 0 ? (
              <p>No {label.toLowerCase()} expenses for {periodLabel}.</p>
            ) : (
              <>
                <div style={{ ...MAINTENANCE_ROW_STYLE, padding: '0 0 6px', borderBottom: '1px solid #ccc', fontSize: 13, fontWeight: 600, color: '#555' }}>
                  <span>Date</span>
                  <span>Expense Type</span>
                  <span>Tyre Details</span>
                  <span style={{ textAlign: 'right' }}>Amount</span>
                  <span>Note</span>
                  <span>Photo</span>
                  <span style={{ textAlign: 'right' }}>Action</span>
                </div>
                {itemPeriodEntries.map((expense) => (
                  editId === expense._id ? (
                    <form key={expense._id} onSubmit={saveEdit} style={{ padding: '10px 0', borderBottom: '1px solid #eee' }}>
                      {renderFields(editForm, setEditForm, expensePhotoUrls(expense), expense._id, itemId)}
                      <div style={{ display: 'flex', gap: 8 }}>
                        <button className="btn" disabled={editSaving} type="submit">{editSaving ? 'Saving...' : 'Save'}</button>
                        <button type="button" className="btn secondary" onClick={cancelEdit}>Cancel</button>
                      </div>
                    </form>
                  ) : (
                    <div key={expense._id} className="warranty-row warranty-row-view" style={{ ...MAINTENANCE_ROW_STYLE, padding: '10px 0', borderBottom: '1px solid #eee' }}>
                      <span>{new Date(expense.date).toLocaleDateString('en-IN')}</span>
                      <span>{expense.category}</span>
                      <span>
                        {[
                          [expense.tyreNumber, expense.tyreNumber2].filter(Boolean).join(', '),
                          expense.tyreMaker,
                          expense.tyreModel,
                          expense.tyrePosition,
                        ].filter(Boolean).join(' - ') || '-'}
                      </span>
                      <span style={{ textAlign: 'right' }}>{formatRs(expense.amount)}</span>
                      <span>{expense.note || '-'}</span>
                      <span className="photo-view-links">
                        {expensePhotoUrls(expense).length
                          ? expensePhotoUrls(expense).map((url, index, urls) => (
                            <a key={url} className="photo-view-link" href={url} target="_blank" rel="noreferrer">
                              {urls.length > 1 ? `View ${index + 1}` : 'View photo'}
                            </a>
                          ))
                          : '-'}
                      </span>
                      <div className="warranty-row-actions">
                        <button className="btn" type="button" onClick={() => startEdit(expense)}>Edit</button>
                        <button className="btn danger" type="button" onClick={() => removeExpense(expense._id)}>Delete</button>
                      </div>
                    </div>
                  )
                ))}
              </>
            )}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 24, flexWrap: 'wrap', padding: '10px 0 0', fontWeight: 700 }}>
              <span>Total {periodLabel}: {formatRs(sumOf(itemPeriodEntries))}</span>
              {periodKey && <span>Yearly Total {year}: {formatRs(itemYearTotal)}</span>}
            </div>
          </WarrantyVehicleGroup>
          );
        })}
        {allVehicles && groups.length > 1 && (
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 24, flexWrap: 'wrap', padding: '10px 0 0', fontWeight: 700 }}>
            <span>Total {periodLabel} (all vehicles): {formatRs(shownPeriodTotal)}</span>
            {periodKey && <span>Yearly Total {year} (all vehicles): {formatRs(shownYearTotal)}</span>}
          </div>
        )}
      </section>
    );
  }

  return renderGroupedExpenses();
}
