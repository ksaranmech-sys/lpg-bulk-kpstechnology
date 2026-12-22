import React, { useEffect, useState } from 'react';
import { formatMonthLabel } from '@kps/shared';
import * as api from '../../api/api';
import { buildMonthlyTripKmRows } from './monthlyTripKm';
import { filterTripRowsByPeriod } from './SectionReports';
import { VEHICLE_DATA_CHANGED_EVENT } from '../../utils/vehicleDataRefresh';

export default function VehicleMonthlyTripKm({ vehicleId, vehicleNumber = '', year, selectedMonth, periodControls = null }) {
  const [trips, setTrips] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [refreshVersion, setRefreshVersion] = useState(0);

  useEffect(() => {
    function refresh(event) {
      const changedVehicleId = event.detail?.vehicleId;
      if (!changedVehicleId || !vehicleId || String(changedVehicleId) === String(vehicleId)) {
        setRefreshVersion((current) => current + 1);
      }
    }
    window.addEventListener(VEHICLE_DATA_CHANGED_EVENT, refresh);
    window.addEventListener('focus', refresh);
    return () => {
      window.removeEventListener(VEHICLE_DATA_CHANGED_EVENT, refresh);
      window.removeEventListener('focus', refresh);
    };
  }, [vehicleId]);

  useEffect(() => {
    if (!vehicleId) {
      setTrips([]);
      return undefined;
    }
    let cancelled = false;
    setLoading(true);
    setError('');
    api
      .listTripsForVehicle(vehicleId)
      .then((res) => {
        if (!cancelled) setTrips(res.data.trips || []);
      })
      .catch((err) => {
        if (!cancelled) setError(err.response?.data?.error || 'Failed to load trip KM');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [vehicleId, refreshVersion]);

  if (loading) return <p>Loading trip KM...</p>;
  if (error) return <p className="error-text" role="alert">{error}</p>;

  const rows = filterTripRowsByPeriod(buildMonthlyTripKmRows(trips), year, selectedMonth);
  if (rows.length === 0) return <p>No trips recorded for this period.</p>;
  return (
    <section className="card">
      <div className="section-detail-header">
        <h3 className="section-title section-detail-title">Monthly Trip KM - {vehicleNumber}</h3>
        {periodControls && <div className="section-detail-periods">{periodControls}</div>}
      </div>
      <div style={{ overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr>
            <th style={{ padding: '8px 12px', textAlign: 'left', borderBottom: '1px solid #d0d7de' }}>Month</th>
            <th style={{ padding: '8px 12px', textAlign: 'right', borderBottom: '1px solid #d0d7de' }}>Trips</th>
            <th style={{ padding: '8px 12px', textAlign: 'right', borderBottom: '1px solid #d0d7de' }}>Monthly Trip KM</th>
            <th style={{ padding: '8px 12px', textAlign: 'right', borderBottom: '1px solid #d0d7de' }}>Cumulative Trip KM</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.monthKey}>
              <td style={{ padding: '8px 12px', borderBottom: '1px solid #eef1f4' }}>{formatMonthLabel(row.monthKey)}</td>
              <td style={{ padding: '8px 12px', textAlign: 'right', borderBottom: '1px solid #eef1f4' }}>{row.tripCount}</td>
              <td style={{ padding: '8px 12px', textAlign: 'right', borderBottom: '1px solid #eef1f4' }}>{Math.round(row.km)} km</td>
              <td style={{ padding: '8px 12px', textAlign: 'right', fontWeight: 700, borderBottom: '1px solid #eef1f4' }}>{Math.round(row.cumulativeKm)} km</td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </section>
  );
}
