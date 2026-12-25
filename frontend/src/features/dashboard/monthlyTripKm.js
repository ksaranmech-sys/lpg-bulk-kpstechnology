import { tripHistoryMonthKey } from '@kps/shared';

// The 12 'YYYY-MM' keys ending with the current month, oldest first.
export function lastTwelveMonthKeys(now = new Date()) {
  return Array.from({ length: 12 }, (_, index) => {
    const date = new Date(now.getFullYear(), now.getMonth() - (11 - index), 1);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
  });
}

// Returns one row per calendar month from the first trip month through the current month, oldest first.
// Months without trips are included with zero KM so the running total stays continuous.
export function buildMonthlyTripKmRows(trips, now = new Date()) {
  const totals = new Map();
  trips.forEach((trip) => {
    // Open trips are excluded until they are closed.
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
