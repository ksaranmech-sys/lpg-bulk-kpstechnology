import React, { useEffect, useState } from 'react';
import { View, Text } from 'react-native';
import { formatMonthLabel, tripHistoryMonthKey } from '@kps/shared';
import { api, errorMessage } from '../../api';
import { Muted } from '../../ui';
import { colors, spacing } from '../../theme';

// Port of frontend/src/features/dashboard/monthlyTripKm.js: one row per calendar month, oldest first.
export function buildMonthlyTripKmRows(trips, now = new Date()) {
  const totals = new Map();
  trips.forEach((trip) => {
    if (trip.status !== 'closed') return;
    const key = tripHistoryMonthKey(trip);
    if (!key) return;
    const current = totals.get(key) || { tripCount: 0, km: 0 };
    const km = Number(trip.driverKm);
    totals.set(key, {
      tripCount: current.tripCount + 1,
      km: current.km + (Number.isFinite(km) && km > 0 ? km : 0),
    });
  });

  const currentKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const sortedKeys = [...totals.keys(), currentKey].sort();
  const [lastYear, lastMonth] = sortedKeys[sortedKeys.length - 1].split('-').map(Number);
  let [year, month] = sortedKeys[0].split('-').map(Number);
  const rows = [];
  let cumulativeKm = 0;
  while (year < lastYear || (year === lastYear && month <= lastMonth)) {
    const key = `${year}-${String(month).padStart(2, '0')}`;
    const total = totals.get(key) || { tripCount: 0, km: 0 };
    cumulativeKm += total.km;
    rows.push({ monthKey: key, tripCount: total.tripCount, km: total.km, cumulativeKm });
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return rows;
}

export function useVehicleMonthlyTripRows(vehicleId) {
  const [state, setState] = useState({ rows: [], loading: false, error: '' });

  useEffect(() => {
    if (!vehicleId) {
      setState({ rows: [], loading: false, error: '' });
      return undefined;
    }
    let cancelled = false;
    setState({ rows: [], loading: true, error: '' });
    api.listTripsForVehicle(vehicleId)
      .then((res) => {
        if (!cancelled) setState({ rows: buildMonthlyTripKmRows(res.data.trips || []), loading: false, error: '' });
      })
      .catch((err) => {
        if (!cancelled) setState({ rows: [], loading: false, error: errorMessage(err, 'Failed to load trip KM') });
      });
    return () => {
      cancelled = true;
    };
  }, [vehicleId]);

  const { rows, loading, error } = state;
  let latestCumulativeTripKm = null;
  if (!loading && !error) latestCumulativeTripKm = rows.length ? rows[rows.length - 1].cumulativeKm : 0;
  return { rows, loading, error, latestCumulativeTripKm };
}

export function CumulativeTripKmBox({ latestCumulativeTripKm }) {
  return (
    <View style={styles.cumulativeBox} accessibilityLabel="Latest cumulative trip KM">
      <Text style={styles.cumulativeLabel}>Cumulative Trip KM</Text>
      <Text style={styles.cumulativeValue}>
        {latestCumulativeTripKm == null ? '\u2014' : `${Math.round(latestCumulativeTripKm)} km`}
      </Text>
    </View>
  );
}

export function VehicleMonthlyTripKm({ vehicleId }) {
  const { rows, loading, error } = useVehicleMonthlyTripRows(vehicleId);

  if (loading) return <Muted>Loading trip KM...</Muted>;
  if (error) return <Text style={styles.error}>{error}</Text>;

  return (
    <View>
      <View style={[styles.tableRow, styles.tableHeader]}>
        <Text style={[styles.cell, styles.monthCell, styles.headerText]}>Month</Text>
        <Text style={[styles.cell, styles.numberCell, styles.headerText]}>Trips</Text>
        <Text style={[styles.cell, styles.numberCell, styles.headerText]}>Monthly KM</Text>
        <Text style={[styles.cell, styles.numberCell, styles.headerText]}>Cumulative KM</Text>
      </View>
      {rows.map((row) => (
        <View key={row.monthKey} style={styles.tableRow}>
          <Text style={[styles.cell, styles.monthCell]}>{formatMonthLabel(row.monthKey)}</Text>
          <Text style={[styles.cell, styles.numberCell]}>{row.tripCount}</Text>
          <Text style={[styles.cell, styles.numberCell]}>{Math.round(row.km)} km</Text>
          <Text style={[styles.cell, styles.numberCell, styles.bold]}>{Math.round(row.cumulativeKm)} km</Text>
        </View>
      ))}
    </View>
  );
}

const styles = {
  cumulativeBox: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: '#f8fafc',
    paddingVertical: spacing.xs + 2,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
    minWidth: 160,
    marginBottom: spacing.md,
  },
  cumulativeLabel: { fontSize: 12, color: colors.muted },
  cumulativeValue: { fontSize: 16, fontWeight: '700', color: colors.ink },
  error: { color: colors.danger },
  tableRow: {
    flexDirection: 'row',
    paddingVertical: spacing.xs + 2,
    borderBottomWidth: 1,
    borderBottomColor: '#eef1f4',
  },
  tableHeader: { borderBottomColor: colors.border },
  cell: { fontSize: 13, color: colors.ink },
  monthCell: { flex: 1.4 },
  numberCell: { flex: 1, textAlign: 'right' },
  headerText: { fontWeight: '700', color: colors.muted },
  bold: { fontWeight: '700' },
};
