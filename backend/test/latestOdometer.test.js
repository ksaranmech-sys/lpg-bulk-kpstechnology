const test = require('node:test');
const assert = require('node:assert/strict');
const { latestOdometerFromTrips } = require('../src/utils/latestOdometer');

test('latest-dated reading wins even when it sits on an older-created trip', () => {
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
  assert.equal(latestOdometerFromTrips(trips), 1556575);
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
  assert.equal(latestOdometerFromTrips(trips), 1520000);
});

test('skips trips without readings and ignores invalid values', () => {
  assert.equal(latestOdometerFromTrips([{ startOdometerKm: null, dieselEntries: [] }, { startOdometerKm: 1200 }]), 1200);
  assert.equal(latestOdometerFromTrips([{ dieselEntries: [{ odometerKm: 'invalid' }, { odometerKm: 13200 }] }]), 13200);
  assert.equal(latestOdometerFromTrips([{ startOdometerKm: null, dieselEntries: [{ odometerKm: null }] }]), null);
  assert.equal(latestOdometerFromTrips([]), null);
});
