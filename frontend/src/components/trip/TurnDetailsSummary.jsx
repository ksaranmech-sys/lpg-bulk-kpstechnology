import React from 'react';
import { formatDateTime } from '@kps/shared';
import { getTurnReturnKmOneWay } from './tripKm';

export default function TurnDetailsSummary({ trip, meta, onEdit }) {
  const chip = { background: '#f1f5f9', border: '1px solid #e2e8f0', borderRadius: 8, padding: '6px 12px', fontSize: 14 };
  const defaultReturnKm = getTurnReturnKmOneWay(trip, meta?.routeKmTable || []);
  const manualReturnKm = trip.manualKmReturn == null || trip.manualKmReturn === ''
    ? null
    : Number.isFinite(Number(trip.manualKmReturn)) && Number(trip.manualKmReturn) >= 0
      ? Number(trip.manualKmReturn)
      : null;
  const returnKm = defaultReturnKm != null ? defaultReturnKm * 2 : manualReturnKm;
  return (
    <div className="card">
      <h3 className="section-title">Load Turn Added</h3>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: 12, alignItems: 'center' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          <span style={chip}><span style={{ color: '#64748b' }}>Turn</span> <strong>{trip.turnNumber}</strong></span>
          <span style={{ ...chip, color: '#64748b' }}>{formatDateTime(trip.turnDate)}</span>
          {trip.fillingOrderLocation && (
            <span style={chip}><span style={{ color: '#64748b' }}>Filling order</span> <strong>{trip.fillingOrderLocation}</strong></span>
          )}
          {returnKm != null && (
            <span style={chip}>
              <span style={{ color: '#64748b' }}>
                {defaultReturnKm != null ? 'Trip KM Return (Two Way)' : 'Manual KM Return (One Way)'}
              </span>{' '}
              <strong>{returnKm} km</strong>
            </span>
          )}
        </div>
        <button type="button" className="btn secondary" onClick={onEdit}>Edit</button>
      </div>
    </div>
  );
}
