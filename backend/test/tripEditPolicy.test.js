const test = require('node:test');
const assert = require('node:assert/strict');
const { isClosedTripEditable, isRecentTripEditable, isStatementMonthEditable } = require('../src/utils/tripEditPolicy');

test('allows trips within 60 days of the trip date', () => {
  const trip = { loadingDate: '2026-10-01T00:00:00.000Z' };
  assert.equal(isClosedTripEditable(trip, new Date('2026-11-29T23:59:59.000Z')), true);
  assert.equal(isClosedTripEditable(trip, new Date('2026-11-30T00:00:00.000Z')), true);
  assert.equal(isClosedTripEditable(trip, new Date('2026-11-30T00:00:01.000Z')), false);
});

test('recent edit window for drivers is 30 days from the trip date', () => {
  const trip = { loadingDate: '2026-10-01T00:00:00.000Z' };
  assert.equal(isRecentTripEditable(trip, new Date('2026-10-31T00:00:00.000Z')), true);
  assert.equal(isRecentTripEditable(trip, new Date('2026-10-31T00:00:01.000Z')), false);
});


test('anchors the window on the trip salary date when its dates span months', () => {
  const trip = {
    loadingDate: '2026-09-30T00:00:00.000Z',
    unloadingDate: '2026-10-03T00:00:00.000Z',
    turnDate: '2026-10-04T00:00:00.000Z',
  };
  assert.equal(isClosedTripEditable(trip, new Date('2026-12-03T00:00:00.000Z')), true);
  assert.equal(isClosedTripEditable(trip, new Date('2026-12-03T00:00:01.000Z')), false);
});

test('ignores trip dates typed after today so a recent trip stays editable', () => {
  const now = new Date('2026-12-13T00:17:00.000Z');
  const trip = { loadingDate: '2026-12-10T00:00:00.000Z', turnDate: '2027-12-12T00:00:00.000Z' };
  assert.equal(isClosedTripEditable(trip, now), true);
});

test('does not allow future trip dates or invalid trip dates', () => {
  const now = new Date('2026-10-05T12:00:00.000Z');
  assert.equal(isClosedTripEditable({ loadingDate: '2026-11-01T00:00:00.000Z' }, now), false);
  assert.equal(isClosedTripEditable({ loadingDate: 'not-a-date' }, now), false);
});

test('statement month stays editable until 60 days after the month ends in India time', () => {
  // October 2026 ends at 2026-10-31T18:30Z (Nov 1 00:00 IST); +60 days = 2026-12-30T18:30Z.
  assert.equal(isStatementMonthEditable('2026-10', new Date('2026-12-30T18:30:00.000Z')), true);
  assert.equal(isStatementMonthEditable('2026-10', new Date('2026-12-30T18:30:01.000Z')), false);
  assert.equal(isStatementMonthEditable('not-a-month', new Date('2026-10-05T00:00:00.000Z')), false);
});
