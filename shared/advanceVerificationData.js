import {
  buildTripVerificationIntervals,
  dateKey,
  orderedTrips,
  previousLoadTurnDates,
  salaryMonthOfTrip,
} from './tripVerificationIntervals.js';

const DAY_MS = 24 * 60 * 60 * 1000;

function normalizeVehicleNumber(value) {
  const normalized = String(value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return normalized;
}

function normalizeMobileNumber(value) {
  const digits = String(value || '').replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : '';
}

function recordsForVehicle(uploads, vehicleNumber, driverMobileNumber) {
  const targetVehicleSuffix = normalizeVehicleNumber(vehicleNumber).slice(-4);
  const targetMobileNumber = normalizeMobileNumber(driverMobileNumber);
  return uploads.flatMap((upload) => (upload.advanceRecords || [])
    .filter((record) => {
      const recordVehicleNumber = normalizeVehicleNumber(
        record.vehicleNumber || (!record.driverMobileNumber ? upload.defaultVehicleNumber : '')
      );
      const recordMobileNumber = normalizeMobileNumber(record.driverMobileNumber);
      const recordMatchesTarget = Boolean(targetVehicleSuffix)
        && recordVehicleNumber.slice(-4) === targetVehicleSuffix;
      return (!recordVehicleNumber && !recordMobileNumber)
        || recordMatchesTarget
        || (targetMobileNumber && recordMobileNumber === targetMobileNumber);
    }));
}

export function getAdvanceVerificationDateRange(
  trips,
  month,
  uploads = [],
  vehicleNumber = '',
  driverMobileNumber = ''
) {
  const records = recordsForVehicle(uploads, vehicleNumber, driverMobileNumber);
  const intervals = buildTripVerificationIntervals(trips, month, records);
  if (!intervals.length) return null;
  const fromDate = Math.min(...intervals.map((interval) => interval.previousTurnDate));
  const toDate = Math.max(...intervals.map((interval) => interval.lastIncludedDate));
  return {
    fromDate: new Date(fromDate).toISOString().slice(0, 10),
    toDate: new Date(toDate).toISOString().slice(0, 10),
  };
}

export function buildAdvanceVerificationRows(
  trips,
  month,
  uploads,
  vehicleNumber = '',
  driverMobileNumber = ''
) {
  const records = recordsForVehicle(uploads, vehicleNumber, driverMobileNumber);
  const intervalsByTrip = new Map(
    buildTripVerificationIntervals(trips, month, records).map((interval) => [interval.trip._id, interval])
  );
  const previousTurnDatesByTrip = previousLoadTurnDates(trips);
  const countedStatementRecords = new Set();

  const allTripsInOrder = orderedTrips(trips);
  const statementDates = records.map((record) => dateKey(record.date)).filter((date) => date != null);
  const earliestStatementDate = statementDates.length ? Math.min(...statementDates) : null;
  const latestStatementDate = statementDates.length ? Math.max(...statementDates) : null;

  // A trip's total runs from its Load Turn date to the day before the next trip's Load Turn
  // (which is this trip's Turn Date). The last trip runs to the latest statement date.
  const vehicleAdvanceTotal = (trip) => {
    const index = allTripsInOrder.findIndex((item) => item._id === trip._id);
    const startKey = dateKey(previousTurnDatesByTrip.get(trip._id)) ?? earliestStatementDate;
    const turnKey = dateKey(trip.turnDate);
    const hasNextTrip = index >= 0 && index < allTripsInOrder.length - 1;
    const endKey = hasNextTrip && turnKey != null ? turnKey - DAY_MS : latestStatementDate;
    if (startKey == null || endKey == null) return 0;
    return records
      .filter((record) => {
        const recordDate = dateKey(record.date);
        return recordDate != null && recordDate >= startKey && recordDate <= endKey;
      })
      .reduce((sum, record) => sum + (Number(record.amount) || 0), 0);
  };

  return orderedTrips(trips)
    .filter((trip) => salaryMonthOfTrip(trip) === month)
    .map((trip) => {
      const interval = intervalsByTrip.get(trip._id);
      const matchingRecords = interval
        ? records.filter((record) => {
          const recordDate = dateKey(record.date);
          if (
            recordDate == null
            || recordDate < interval.previousTurnDate
            || recordDate > interval.lastIncludedDate
            || countedStatementRecords.has(record)
          ) return false;
          return true;
        })
        : [];
      matchingRecords.forEach((record) => countedStatementRecords.add(record));

      const advances = Array.isArray(trip.driverAdvances) ? trip.driverAdvances : [];
      const advancesAdded = advances.length
        ? advances.reduce((sum, advance) => {
          const amount = Number(advance.amount);
          return Number.isFinite(amount) ? sum + amount : sum;
        }, 0)
        : null;
      const advanceFromDocument = matchingRecords.length
        ? matchingRecords.reduce((sum, record) => sum + (Number(record.amount) || 0), 0)
        : interval ? 0 : null;

      return {
        id: trip._id,
        previousLoadTurnDate: previousTurnDatesByTrip.get(trip._id),
        loading: trip.loadingLocation || '',
        unloading: trip.unloadingLocation || '',
        unloadingDate: trip.unloadingDate || null,
        advancesAdded,
        advanceFromDocument,
        advanceVehicleTotal: vehicleAdvanceTotal(trip),
      };
    });
}

export function formatAdvanceVerificationAmount(value) {
  return value == null
    ? '—'
    : `₹${Number(value).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
}
