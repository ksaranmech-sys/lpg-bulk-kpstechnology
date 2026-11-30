import {
  buildTripVerificationIntervals,
  dateKey,
  orderedTrips,
  salaryMonthOfTrip,
} from './tripVerificationIntervals.js';

function normalizeVehicleNumber(value) {
  const digits = String(value || '').replace(/\D/g, '');
  return digits.length >= 4 ? digits.slice(-4) : '';
}

function recordsForVehicle(records, vehicleNumber) {
  const targetVehicleNumber = normalizeVehicleNumber(vehicleNumber);
  return records.filter((record) => {
    const recordVehicleNumber = normalizeVehicleNumber(record.vehicleNumber);
    return !recordVehicleNumber || recordVehicleNumber === targetVehicleNumber;
  });
}

export function buildTollVerificationRows(trips, month, documentRecords, vehicleNumber = '') {
  const records = recordsForVehicle(documentRecords, vehicleNumber);
  const intervalsByTrip = new Map(
    buildTripVerificationIntervals(trips, month, records).map((interval) => [interval.trip._id, interval])
  );
  const countedStatementRecords = new Set();

  return orderedTrips(trips)
    .filter((trip) => salaryMonthOfTrip(trip) === month)
    .map((trip) => {
      const interval = intervalsByTrip.get(trip._id);
      const matchingRecords = [];

      if (interval) {
        records.forEach((record, index) => {
          const recordDate = dateKey(record.date);
          if (
            recordDate != null
            && recordDate >= interval.previousTurnDate
            && recordDate <= interval.lastIncludedDate
            && !countedStatementRecords.has(index)
          ) {
            matchingRecords.push({ record, index });
          }
        });
      }

      matchingRecords.forEach(({ index }) => countedStatementRecords.add(index));
      const amountCents = matchingRecords.reduce((sum, { record }) => {
        const amount = Number(record.amount);
        return Number.isFinite(amount) ? sum + Math.round(amount * 100) : sum;
      }, 0);

      return {
        id: trip._id,
        loading: trip.loadingLocation || '',
        unloading: trip.unloadingLocation || '',
        unloadingDate: trip.unloadingDate || null,
        tollFromDocument: interval ? amountCents / 100 : null,
      };
    });
}
