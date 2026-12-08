import {
  buildTripVerificationIntervals,
  dateKey,
  orderedTrips,
  previousLoadTurnDates,
  salaryMonthOfTrip,
} from './tripVerificationIntervals.js';

function normalizeVehicleNumber(value) {
  const normalized = String(value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return normalized;
}

function normalizeMobileNumber(value) {
  const digits = String(value || '').replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : '';
}

function recordsForVehicle(uploads, vehicleNumber, driverMobileNumber) {
  const targetVehicleNumber = normalizeVehicleNumber(vehicleNumber);
  const targetVehicleSuffix = targetVehicleNumber.slice(-4);
  const targetMobileNumber = normalizeMobileNumber(driverMobileNumber);
  return uploads.flatMap((upload) => (upload.advanceRecords || [])
    .filter((record) => {
      const recordVehicleNumber = normalizeVehicleNumber(
        record.vehicleNumber || (!record.driverMobileNumber ? upload.defaultVehicleNumber : '')
      );
      const recordMobileNumber = normalizeMobileNumber(record.driverMobileNumber);
      const recordMatchesTarget = recordVehicleNumber.length === 4
        ? recordVehicleNumber === targetVehicleSuffix
        : Boolean(targetVehicleNumber) && recordVehicleNumber === targetVehicleNumber;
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
      };
    });
}

export function formatAdvanceVerificationAmount(value) {
  return value == null
    ? '—'
    : `₹${Number(value).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
}
