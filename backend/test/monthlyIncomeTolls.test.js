const test = require('node:test');
const assert = require('node:assert/strict');
const {
  getTollStatementMonths,
  buildTollChargesByTripId,
} = require('../src/utils/monthlyIncomeTolls');

test('maps toll statement charges to monthly income trips using IST Load Turn dates', () => {
  const vehicle = { _id: 'vehicle-1', vehicleNumber: 'KA01AB1234' };
  const trips = [
    { _id: 'previous-trip', vehicle, loadingDate: '2026-11-01T00:00:00Z', turnDate: '2026-11-20T18:00:00Z' },
    { _id: 'december-trip-1', vehicle, loadingDate: '2026-11-25T00:00:00Z', turnDate: '2026-11-30T18:30:00Z' },
    { _id: 'december-trip-2', vehicle, loadingDate: '2026-12-01T00:00:00Z', turnDate: '2026-12-02T18:30:00Z' },
  ];
  const incomeTrips = trips.slice(1);
  const uploads = [
    {
      month: '2026-11',
      vehicle,
      tollRecords: [{ date: '2026-11-30T18:00:00Z', amount: 10 }],
    },
    {
      month: '2026-12',
      vehicle,
      tollRecords: [
        { date: '2026-11-30T18:20:00Z', amount: 25, vehicleNumber: 'KA01AB1234' },
        { date: '2026-12-01T12:00:00Z', amount: 50, vehicleNumber: 'KA02CD5678' },
        { date: '2026-12-01T12:30:00Z', amount: 50 },
        { date: '2026-12-02T18:30:00Z', amount: 75 },
      ],
    },
  ];

  assert.deepEqual(getTollStatementMonths(incomeTrips), ['2026-12', '2026-11']);
  const tollCharges = buildTollChargesByTripId(incomeTrips, trips, uploads);
  assert.equal(tollCharges.get('december-trip-1'), 35);
  assert.equal(tollCharges.get('december-trip-2'), 50);
  assert.equal(tollCharges.has('previous-trip'), false);
});
