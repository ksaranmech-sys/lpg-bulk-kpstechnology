import {
  buildDieselVerificationRows,
  buildUnmatchedDieselRecords,
  formatVerificationAmount,
  formatVerificationDate,
  formatVerificationKilometres,
  formatVerificationLitres,
  formatVerificationMileage,
} from './dieselVerificationData';

const trip = (overrides) => ({
  loadingDate: '2026-09-01T00:00:00.000Z',
  unloadingDate: '2026-09-03T00:00:00.000Z',
  turnDate: '2026-09-05T00:00:00.000Z',
  vehicle: 'KA01AH6269',
  dieselEntries: [],
  defEntries: [],
  ...overrides,
});

test('matches trip fills to statement rows by vehicle, calendar day and litres', () => {
  const trips = [trip({
    _id: 'trip-1',
    dieselEntries: [
      { volumeLitres: 20, filledAt: '2026-09-02T00:00:00.000Z' },
      { volumeLitres: 10.5, filledAt: '2026-09-02T00:00:00.000Z' },
    ],
    settlement: { totalDieselLitres: 30.5 },
  })];
  const uploads = [{
    defaultVehicleNumber: 'KA01AH6269',
    dieselRecords: [
      { date: '2026-09-02T00:00:00.000Z', litres: 20, vehicleNumber: 'KA01AH6269' },
      { date: '2026-09-02T00:00:00.000Z', litres: 10.5, vehicleNumber: 'KA01AH6269' },
      { date: '2026-09-02T00:00:00.000Z', litres: 99, vehicleNumber: 'KA01AH6269' },
    ],
  }];

  const rows = buildDieselVerificationRows(trips, '2026-09', uploads, 'KA01AH6269');

  expect(rows[0]).toMatchObject({ tripDiesel: 30.5, dieselFromDocument: 30.5 });
  expect(buildUnmatchedDieselRecords(trips, uploads, 'KA01AH6269')).toEqual([
    expect.objectContaining({ litres: 99 }),
  ]);
});

test('does not match when the litres, day or vehicle differ', () => {
  const trips = [trip({
    _id: 'trip-1',
    dieselEntries: [
      { volumeLitres: 20, filledAt: '2026-09-02T00:00:00.000Z' },
      { volumeLitres: 20, filledAt: '2026-09-02T00:00:00.000Z' },
    ],
  })];
  const uploads = [{
    dieselRecords: [
      { date: '2026-09-02T00:00:00.000Z', litres: 20.4, vehicleNumber: 'KA01AH6269' },
      { date: '2026-09-03T00:00:00.000Z', litres: 20, vehicleNumber: 'KA01AH6269' },
      { date: '2026-09-02T00:00:00.000Z', litres: 20, vehicleNumber: 'KL09AY9412' },
    ],
  }];

  const rows = buildDieselVerificationRows(trips, '2026-09', uploads, 'KA01AH6269');

  expect(rows[0].dieselFromDocument).toBeNull();
  expect(buildUnmatchedDieselRecords(trips, uploads, 'KA01AH6269')).toHaveLength(2);
});

test('uses each statement row only once across trips', () => {
  const trips = [
    trip({ _id: 'trip-1', dieselEntries: [{ volumeLitres: 15, filledAt: '2026-09-02T00:00:00.000Z' }] }),
    trip({ _id: 'trip-2', dieselEntries: [{ volumeLitres: 15, filledAt: '2026-09-02T00:00:00.000Z' }] }),
  ];
  const uploads = [{
    dieselRecords: [{ date: '2026-09-02T00:00:00.000Z', litres: 15, vehicleNumber: 'KA01AH6269' }],
  }];

  const rows = buildDieselVerificationRows(trips, '2026-09', uploads, 'KA01AH6269');

  expect(rows.map((row) => row.dieselFromDocument)).toEqual([15, null]);
});

test('pairs a matched DEF litres row with the DEF amount on the same day', () => {
  const trips = [trip({
    _id: 'trip-1',
    defEntries: [{ volumeLitres: 18, filledAt: '2026-09-02T00:00:00.000Z' }],
  })];
  const uploads = [{
    defRecords: [{ date: '2026-09-02T00:00:00.000Z', litres: 18, vehicleNumber: 'KA01AH6269' }],
    defAmountRecords: [{ date: '2026-09-02T00:00:00.000Z', amount: 1450, vehicleNumber: 'KA01AH6269' }],
  }];

  const rows = buildDieselVerificationRows(trips, '2026-09', uploads, 'KA01AH6269');

  expect(rows[0].defAmountFromDocument).toBe(1450);
  expect(formatVerificationAmount(rows[0].defAmountFromDocument)).toBe('₹1,450.00');
});

test('formats verification dates and litres for the table', () => {
  expect(formatVerificationDate('2026-09-01T00:00:00.000Z')).not.toBe('—');
  expect(formatVerificationDate(null)).toBe('—');
  expect(formatVerificationLitres(12.5)).toContain('12.5');
  expect(formatVerificationLitres(null)).toBe('—');
  expect(formatVerificationKilometres(1234.5)).toContain('1,234.5 km');
  expect(formatVerificationKilometres(null)).toBe('—');
  expect(formatVerificationMileage(3.25)).toBe('3.25 km/L');
  expect(formatVerificationMileage(null)).toBe('—');
});
