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

test('builds cumulative driver KM per month and includes months without trips', () => {
  const rows = buildMonthlyTripKmRows([
    { status: 'closed', turnDate: '2026-01-10T10:00:00', driverKm: 100 },
    { status: 'closed', turnDate: '2026-01-20T10:00:00', driverKm: 50.5 },
    { status: 'closed', turnDate: '2026-03-05T10:00:00', driverKm: 200 },
    { status: 'closed', turnDate: '2026-03-06T10:00:00', driverKm: null },
  ], new Date(2026, 2, 15));

  expect(rows).toEqual([
    { monthKey: '2026-01', tripCount: 2, km: 150.5, cumulativeKm: 150.5 },
    { monthKey: '2026-02', tripCount: 0, km: 0, cumulativeKm: 150.5 },
    { monthKey: '2026-03', tripCount: 2, km: 200, cumulativeKm: 350.5 },
  ]);
});

test('applies the corporation cut-off so trips up to the cut-off day count towards the previous month', () => {
  const trips = [
    { status: 'closed', turnDate: '2026-10-02T10:00:00', unloadingDate: new Date(2026, 9, 3, 10).toISOString(), driverKm: 100 },
    { status: 'closed', turnDate: '2026-10-07T10:00:00', unloadingDate: new Date(2026, 9, 6, 10).toISOString(), driverKm: 40 },
  ];
  expect(buildMonthlyTripKmRows(trips, new Date(2026, 9, 15), 5)).toEqual([
    { monthKey: '2026-09', tripCount: 1, km: 100, cumulativeKm: 100 },
    { monthKey: '2026-10', tripCount: 1, km: 40, cumulativeKm: 140 },
  ]);
});

test('ignores the cut-off when the corporation uses calendar months', () => {
  const trips = [{ status: 'closed', turnDate: '2026-10-02T10:00:00', unloadingDate: new Date(2026, 9, 3, 10).toISOString(), driverKm: 100 }];
  expect(buildMonthlyTripKmRows(trips, new Date(2026, 9, 15), 0)).toEqual([
    { monthKey: '2026-10', tripCount: 1, km: 100, cumulativeKm: 100 },
  ]);
});

test('ignores open trips', () => {
  const rows = buildMonthlyTripKmRows([
    { status: 'closed', turnDate: '2026-01-10T10:00:00', driverKm: 100 },
    { status: 'open', turnDate: '2026-02-10T10:00:00', driverKm: 999 },
  ], new Date(2026, 0, 15));

  expect(rows).toEqual([
    { monthKey: '2026-01', tripCount: 1, km: 100, cumulativeKm: 100 },
  ]);
});

test('returns only the current month when the vehicle has no closed trips', () => {
  const now = new Date(2026, 11, 13);
  expect(buildMonthlyTripKmRows([], now)).toEqual([
    { monthKey: '2026-12', tripCount: 0, km: 0, cumulativeKm: 0 },
  ]);
});

test('extends the rows through the current month even when it has only open trips', () => {
  const now = new Date(2026, 11, 13);
  const rows = buildMonthlyTripKmRows([
    { status: 'closed', turnDate: '2026-11-10T10:00:00', driverKm: 937 },
    { status: 'open', turnDate: '2026-12-02T10:00:00', driverKm: 300 },
  ], now);

  expect(rows).toEqual([
    { monthKey: '2026-11', tripCount: 1, km: 937, cumulativeKm: 937 },
    { monthKey: '2026-12', tripCount: 0, km: 0, cumulativeKm: 937 },
  ]);
});
