import React, { useRef, useState } from 'react';
import * as api from '../../api/api';
import { formatVerificationDate } from './dieselVerificationData';

const tollAmountFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function errorMessage(error) {
  return error.response?.data?.error || 'Failed to calculate toll charges from this document.';
}

export default function TollChargeCalculationSection() {
  const [file, setFile] = useState(null);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const fileInputRef = useRef(null);

  function clearFile() {
    setFile(null);
    setResult(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (!file) return;

    setBusy(true);
    setError('');
    setResult(null);
    try {
      const response = await api.calculateTollCharges(file);
      setResult(response.data);
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card toll-charge-calculation" aria-labelledby="toll-charge-calculation-title">
      <h4 id="toll-charge-calculation-title" className="section-title" style={{ marginTop: 0 }}>
        Toll Charge Calculation
      </h4>
      <p>
        Upload a toll statement to total charges by vehicle and date. The document is processed
        for this calculation only; no driver or trip records are changed.
      </p>
      <form onSubmit={handleSubmit} style={{ display: 'flex', alignItems: 'end', gap: 12, flexWrap: 'wrap' }}>
        <div className="field" style={{ minWidth: 260 }}>
          <label htmlFor="toll-charge-file">Toll statement (PDF, Excel .xls/.xlsx, or CSV)</label>
          <input
            id="toll-charge-file"
            ref={fileInputRef}
            type="file"
            accept=".pdf,.xls,.xlsx,.csv,application/pdf,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
            required
            onChange={(event) => {
              setFile(event.target.files?.[0] || null);
              setResult(null);
              setError('');
            }}
          />
          <small>
            Include a transaction date and an Amount, Debit, or Toll Amount/Charge column.
            Vehicle Number is optional. PDFs must contain selectable text.
          </small>
        </div>
        {file && (
          <button type="button" className="btn btn-secondary" onClick={clearFile} disabled={busy}>
            Remove selected file
          </button>
        )}
        <button type="submit" className="btn btn-primary" disabled={!file || busy}>
          {busy ? 'Calculating...' : 'Calculate Toll Charges'}
        </button>
      </form>

      {error && <p className="error-text" role="alert">{error}</p>}
      {result && (
        <div className="toll-calculation-results" role="status" aria-live="polite">
          <h5>Document totals</h5>
          <p>
            {result.totals.transactionCount} transactions · Total toll charges:{' '}
            <strong>{tollAmountFormatter.format(result.totals.amount)}</strong>
          </p>
          {result.rows.length === 0 ? <p>No dated toll transactions were found.</p> : (
            <div className="verification-comparison-scroll">
              <table className="verification-comparison-table toll-calculation-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Vehicle Number</th>
                    <th>Transactions</th>
                    <th>Toll Charges</th>
                  </tr>
                </thead>
                <tbody>
                  {result.rows.map((row) => (
                    <tr key={`${row.date}-${row.vehicleNumber}`}>
                      <td data-label="Date">{formatVerificationDate(row.date)}</td>
                      <td data-label="Vehicle Number">{row.vehicleNumber}</td>
                      <td data-label="Transactions">{row.transactionCount}</td>
                      <td data-label="Toll Charges">{tollAmountFormatter.format(row.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
