import { buildMonthlyTripKmRows } from './monthlyTripKm';
import { latestOdometerFromTrips } from '../../utils/vehicleDataRefresh';

test('uses the newest undated trip reading, not an older outlier trip', () => {
  expect(latestOdometerFromTrips([
    { startOdometerKm: 1556575, dieselEntries: [{ odometerKm: 1562000 }, { odometerKm: null }] },
    { startOdometerKm: 9999999, dieselEntries: [] },
  ], 1550000)).toBe(1562000);
});

test('skips trips without readings and falls back to the last known odometer', () => {
  expect(latestOdometerFromTrips([{ startOdometerKm: null, dieselEntries: [] }], 1550000)).toBe(1550000);
  expect(latestOdometerFromTrips([{ startOdometerKm: null }, { startOdometerKm: 1200 }], 1)).toBe(1200);
});

test('last trip wins: an edited reading on the newest trip beats a later-dated reading on an older trip', () => {
  const trips = [
    {
      loadingDate: '2026-12-10T00:00:00.000Z',
      startOdometerKm: 1500000,
      dieselEntries: [{ odometerKm: 1550000, filledAt: '2026-12-11T00:00:00.000Z' }],
    },
    {
      loadingDate: '2026-11-01T00:00:00.000Z',
      startOdometerKm: 1400000,
      dieselEntries: [{ odometerKm: 1556575, filledAt: '2026-12-20T00:00:00.000Z' }],
    },
  ];
  expect(latestOdometerFromTrips(trips, 1)).toBe(1556575);
});

test('within the newest trip, the latest-dated reading wins', () => {
  const trips = [{
    loadingDate: '2026-12-10T00:00:00.000Z',
    startOdometerKm: 1500000,
    dieselEntries: [
      { odometerKm: 1520000, filledAt: '2026-12-15T00:00:00.000Z' },
      { odometerKm: 1510000, filledAt: '2026-12-12T00:00:00.000Z' },
    ],
  }];
  expect(latestOdometerFromTrips(trips, 1)).toBe(1520000);
});

test('adds the running total to each month, keeping months without KM', () => {
  const rows = buildMonthlyTripKmRows([
    { monthKey: '2026-01', tripCount: 2, km: 150.5 },
    { monthKey: '2026-02', tripCount: 0, km: 0 },
    { monthKey: '2026-03', tripCount: 2, km: 200 },
  ]);

  expect(rows).toEqual([
    { monthKey: '2026-01', tripCount: 2, km: 150.5, cumulativeKm: 150.5 },
    { monthKey: '2026-02', tripCount: 0, km: 0, cumulativeKm: 150.5 },
    { monthKey: '2026-03', tripCount: 2, km: 200, cumulativeKm: 350.5 },
  ]);
});

test('returns no rows when the server has no months', () => {
  expect(buildMonthlyTripKmRows([])).toEqual([]);
});

