import {
  buildAdvanceVerificationRows,
  formatVerificationAmount,
  getAdvanceVerificationDateRange,
} from './advanceVerificationData';

test('compares trip advances from the previous load turn through the day before the current turn', () => {
  const trips = [{
    _id: 'trip-1',
    loadingDate: '2026-09-01T00:00:00.000Z',
    turnDate: '2026-09-09T00:00:00.000Z',
    loadingLocation: 'Loading 1',
    unloadingLocation: 'Unloading 1',
    unloadingDate: '2026-09-03T00:00:00.000Z',
    driverAdvances: [{ amount: 1000 }, { amount: '500' }],
  }, {
    _id: 'trip-2',
    loadingDate: '2026-09-10T00:00:00.000Z',
    turnDate: '2026-09-19T00:00:00.000Z',
    driverAdvances: [{ amount: 2000 }],
  }];
  const uploads = [{
    defaultVehicleNumber: 'KA01AB1234',
    advanceRecords: [
      { date: '2026-08-31T00:00:00.000Z', amount: 80 },
      { date: '2026-09-09T00:00:00.000Z', amount: 400 },
      { date: '2026-09-10T00:00:00.000Z', amount: 600 },
      { date: '2026-09-15T00:00:00.000Z', amount: 900 },
      { date: '2026-09-20T00:00:00.000Z', amount: 100 },
    ],
  }];

  expect(buildAdvanceVerificationRows(trips, '2026-09', uploads, 'KA01AB1234')).toEqual([
    {
      id: 'trip-1',
      previousLoadTurnDate: null,
      loading: 'Loading 1',
      unloading: 'Unloading 1',
      unloadingDate: '2026-09-03T00:00:00.000Z',
      advancesAdded: 1500,
      advanceFromDocument: 80,
      advanceVehicleTotal: 80,
    },
    {
      id: 'trip-2',
      previousLoadTurnDate: '2026-09-09T00:00:00.000Z',
      loading: '',
      unloading: '',
      unloadingDate: null,
      advancesAdded: 2000,
      advanceFromDocument: 1900,
      advanceVehicleTotal: 1900,
    },
  ]);
  expect(getAdvanceVerificationDateRange(trips, '2026-09', uploads, 'KA01AB1234')).toEqual({
    fromDate: '2026-08-31',
    toDate: '2026-09-18',
  });
});

test('sums vehicle advances by last four digits up to the day before the next trip', () => {
  const trips = [{
    _id: 'trip-1',
    loadingDate: '2026-09-01T00:00:00.000Z',
    turnDate: '2026-09-10T00:00:00.000Z',
  }, {
    _id: 'trip-2',
    loadingDate: '2026-09-10T00:00:00.000Z',
    turnDate: '2026-09-15T00:00:00.000Z',
  }];
  const uploads = [{
    advanceRecords: [
      { date: '2026-09-02T00:00:00.000Z', amount: 500, vehicleNumber: 'KA01AH6304' },
      { date: '2026-09-03T00:00:00.000Z', amount: 200, vehicleNumber: '6304' },
      { date: '2026-09-04T00:00:00.000Z', amount: 300, vehicleNumber: 'TN28BJ6378' },
      { date: '2026-09-10T00:00:00.000Z', amount: 900, vehicleNumber: 'KA01AH6304' },
    ],
  }];

  const rows = buildAdvanceVerificationRows(trips, '2026-09', uploads, 'TN28BL6304');
  expect(rows.map((row) => row.advanceVehicleTotal)).toEqual([700, 900]);
});

test('counts label-only 4-digit advance rows toward the vehicle total but not the exact-match bank column', () => {
  const trips = [{
    _id: 'trip-1',
    loadingDate: '2026-12-01T00:00:00.000Z',
    turnDate: '2026-12-10T00:00:00.000Z',
  }];
  const uploads = [{
    advanceRecords: [
      { date: '2026-12-01T00:00:00.000Z', amount: 1000, vehicleNumber: 'TN28BL6304' },
      { date: '2026-12-02T00:00:00.000Z', amount: 4000, vehicleNumber: '6304', lastFourOnly: true },
    ],
  }];

  const [row] = buildAdvanceVerificationRows(trips, '2026-12', uploads, 'TN28BL6304');
  expect(row.advanceVehicleTotal).toBe(5000);
  expect(row.advanceFromDocument).toBe(1000);
});

test('uses salary-month trips rather than grouping verification by loading month', () => {
  const rows = buildAdvanceVerificationRows([
    {
      _id: 'closed-in-selected-month',
      loadingDate: '2026-09-28T00:00:00.000Z',
      turnDate: '2026-10-02T00:00:00.000Z',
      driverAdvances: [{ amount: 10 }],
    },
    {
      _id: 'not-yet-salary-ready',
      status: 'open',
      loadingDate: '2026-10-05T00:00:00.000Z',
    },
    {
      _id: 'salary-date-next-month',
      status: 'closed',
      loadingDate: '2026-10-20T00:00:00.000Z',
      turnDate: '2026-11-02T00:00:00.000Z',
    },
  ], '2026-10', []);

  expect(rows.map((row) => row.id)).toEqual(['closed-in-selected-month']);
});

test('filters statement rows by vehicle and leaves unmatched trips visible', () => {
  const trips = [{
    _id: 'trip-1',
    loadingDate: '2026-10-01T00:00:00.000Z',
    turnDate: '2026-10-10T00:00:00.000Z',
    driverAdvances: [],
  }];
  const uploads = [{
    defaultVehicleNumber: 'KA01AH6269',
    advanceRecords: [
      { date: '2026-10-02T00:00:00.000Z', amount: 100, vehicleNumber: '6269' },
      { date: '2026-10-03T00:00:00.000Z', amount: 200, vehicleNumber: 'KA02AB1234' },
    ],
  }];

  expect(buildAdvanceVerificationRows(trips, '2026-10', uploads, 'KA01AH6269')[0]).toMatchObject({
    advancesAdded: null,
    advanceFromDocument: 0,
    advanceVehicleTotal: 100,
  });
  expect(buildAdvanceVerificationRows(trips, '2026-10', uploads, 'KA02AB1234')[0].advanceFromDocument).toBe(200);
});

test('bank column needs the complete vehicle number while the total uses the last four digits', () => {
  const trips = [{
    _id: 'trip-1',
    loadingDate: '2026-10-01T00:00:00.000Z',
    turnDate: '2026-10-10T00:00:00.000Z',
  }];
  const uploads = [{
    advanceRecords: [
      { date: '2026-10-02T00:00:00.000Z', amount: 100, vehicleNumber: 'KA01AH6269' },
      { date: '2026-10-03T00:00:00.000Z', amount: 300, vehicleNumber: 'KA02XY6269' },
      { date: '2026-10-04T00:00:00.000Z', amount: 500 },
    ],
  }];

  expect(buildAdvanceVerificationRows(trips, '2026-10', uploads, 'KA01AH6269')[0]).toMatchObject({
    advanceFromDocument: 100,
    advanceVehicleTotal: 400,
  });
});

test('matches statement rows by driver mobile without assigning them to the upload vehicle', () => {
  const trips = [{
    _id: 'previous-trip',
    loadingDate: '2026-09-10T00:00:00.000Z',
    turnDate: '2026-09-25T00:00:00.000Z',
  }, {
    _id: 'trip-1',
    loadingDate: '2026-10-01T00:00:00.000Z',
    turnDate: '2026-10-10T00:00:00.000Z',
    driverAdvances: [],
  }];
  const uploads = [{
    defaultVehicleNumber: 'KA01AH6269',
    advanceRecords: [
      { date: '2026-10-02T00:00:00.000Z', amount: 100, driverMobileNumber: '9876543210' },
      { date: '2026-10-02T00:00:00.000Z', amount: 50, driverMobileNumber: '9876543210' },
      { date: '2026-10-03T00:00:00.000Z', amount: 200, driverMobileNumber: '9123456789' },
    ],
  }];

  expect(buildAdvanceVerificationRows(
    trips,
    '2026-10',
    uploads,
    'KA02AB1234',
    '+91 98765 43210'
  )[0].advanceFromDocument).toBe(150);
  expect(buildAdvanceVerificationRows(
    trips,
    '2026-10',
    uploads,
    'KA02AB1234',
    '9000000000'
  )[0].advanceFromDocument).toBe(0);
});

test('returns null for unavailable interval data and formats currency amounts', () => {
  expect(buildAdvanceVerificationRows([{
    _id: 'unsettled-trip',
    status: 'closed',
    loadingDate: '2026-10-01T00:00:00.000Z',
    driverAdvances: [{ amount: 50 }],
  }], '2026-10', [])[0]).toMatchObject({
    advancesAdded: 50,
    advanceFromDocument: null,
  });
  expect(formatVerificationAmount(1234.5)).toContain('1,234.5');
  expect(formatVerificationAmount(null)).toBe('—');
});
