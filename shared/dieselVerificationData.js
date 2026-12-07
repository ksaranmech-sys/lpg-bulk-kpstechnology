import {
  buildTripVerificationIntervals,
  dateKey,
  orderedTrips,
  previousLoadTurnDates,
  salaryMonthOfTrip,
} from './tripVerificationIntervals.js';

function dateValue(value) {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? date : null;
}

function normalizeVehicleNumber(value) {
  return String(value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function recordsForVehicle(uploads, vehicleNumber, recordType = 'dieselRecords') {
  const targetVehicleNumber = normalizeVehicleNumber(vehicleNumber);
  return uploads.flatMap((upload) => (upload[recordType] || [])
    .filter((record) => !targetVehicleNumber
      || normalizeVehicleNumber(record.vehicleNumber || upload.defaultVehicleNumber) === targetVehicleNumber));
}

export function getDieselVerificationDateRange(trips, month, uploads = [], vehicleNumber = '') {
  const dieselRecords = recordsForVehicle(uploads, vehicleNumber);
  const defRecords = recordsForVehicle(uploads, vehicleNumber, 'defRecords');
  const defAmountRecords = recordsForVehicle(uploads, vehicleNumber, 'defAmountRecords');
  const intervals = buildTripVerificationIntervals(
    trips,
    month,
    [...dieselRecords, ...defRecords, ...defAmountRecords]
  );
  if (!intervals.length) return null;
  const fromDate = Math.min(...intervals.map((interval) => interval.previousTurnDate));
  const toDate = Math.max(...intervals.map((interval) => interval.lastIncludedDate));
  return {
    fromDate: new Date(fromDate).toISOString().slice(0, 10),
    toDate: new Date(toDate).toISOString().slice(0, 10),
  };
}

// A statement row matches a trip fill when the vehicle, calendar day and litres (to 2 decimals) are the same.
function fillKey(date, litres) {
  const day = dateKey(date);
  const centilitres = Math.round(Number(litres) * 100);
  return day == null || !Number.isFinite(centilitres) ? null : `${day}|${centilitres}`;
}

function recordPool(records, keyOf) {
  const pool = new Map();
  records.forEach((record) => {
    const key = keyOf(record);
    if (key == null) return;
    pool.set(key, [...(pool.get(key) || []), record]);
  });
  return pool;
}

function takeRecord(pool, key) {
  const list = key == null ? null : pool.get(key);
  return list?.length ? list.shift() : null;
}

function matchTripFills(trips, uploads, vehicleNumber) {
  const dieselPool = recordPool(
    recordsForVehicle(uploads, vehicleNumber),
    (record) => fillKey(record.date, record.litres)
  );
  const defPool = recordPool(
    recordsForVehicle(uploads, vehicleNumber, 'defRecords'),
    (record) => fillKey(record.date, record.litres)
  );
  const defAmountPool = recordPool(
    recordsForVehicle(uploads, vehicleNumber, 'defAmountRecords'),
    (record) => dateKey(record.date)
  );
  const matchesByTrip = new Map();
  orderedTrips(trips).forEach((trip) => {
    const dieselMatches = (Array.isArray(trip.dieselEntries) ? trip.dieselEntries : [])
      .map((entry) => takeRecord(dieselPool, fillKey(entry.filledAt, entry.volumeLitres)))
      .filter(Boolean);
    const defMatches = (Array.isArray(trip.defEntries) ? trip.defEntries : [])
      .map((entry) => takeRecord(defPool, fillKey(entry.filledAt, entry.volumeLitres)))
      .filter(Boolean);
    const defAmounts = defMatches
      .map((record) => takeRecord(defAmountPool, dateKey(record.date)))
      .filter(Boolean);
    matchesByTrip.set(trip._id, { dieselMatches, defAmounts });
  });
  return {
    matchesByTrip,
    unmatchedDieselRecords: [...dieselPool.values()].flat(),
  };
}

export function buildUnmatchedDieselRecords(trips, uploads, vehicleNumber = '') {
  return matchTripFills(trips, uploads, vehicleNumber).unmatchedDieselRecords
    .sort((a, b) => dateKey(a.date) - dateKey(b.date));
}

export function buildDieselVerificationRows(trips, month, uploads, vehicleNumber = '') {
  const { matchesByTrip } = matchTripFills(trips, uploads, vehicleNumber);
  const previousTurnDatesByTrip = previousLoadTurnDates(trips);

  return orderedTrips(trips)
    .filter((trip) => salaryMonthOfTrip(trip) === month)
    .map((trip) => {
      const { dieselMatches, defAmounts } = matchesByTrip.get(trip._id);
      const dieselFromDocument = dieselMatches.length
        ? dieselMatches.reduce((sum, record) => sum + (Number(record.litres) || 0), 0)
        : null;
      const defAmountFromDocument = defAmounts.length
        ? defAmounts.reduce((sum, record) => sum + (Number(record.amount) || 0), 0)
        : null;
      const dieselEntries = Array.isArray(trip.dieselEntries) ? trip.dieselEntries : [];
      const dieselAdded = dieselEntries.length
        ? dieselEntries.reduce((sum, entry) => {
          const litres = Number(entry.volumeLitres);
          return Number.isFinite(litres) ? sum + litres : sum;
        }, 0)
        : null;
      return {
        id: trip._id,
        previousLoadTurnDate: previousTurnDatesByTrip.get(trip._id),
        loading: trip.loadingLocation || '',
        loadingWeightTons: trip.loadingWeightTons ?? null,
        unloading: trip.unloadingLocation || '',
        unloadingDate: trip.unloadingDate || null,
        tripKm: trip.settlement?.totalKm ?? null,
        mileageKmPerLitre: trip.settlement?.mileageKmPerLitre ?? null,
        dieselForTrip: trip.settlement?.totalDieselLitres ?? null,
        tripDiesel: dieselAdded,
        dieselFromDocument,
        defAmountFromDocument,
      };
    });
}

export function formatVerificationDate(value) {
  const date = dateValue(value);
  return date ? date.toLocaleDateString('en-IN', { timeZone: 'UTC' }) : '—';
}

export function formatVerificationLitres(value) {
  return value == null
    ? '—'
    : `${Number(value).toLocaleString('en-IN', { maximumFractionDigits: 2 })} L`;
}

export function formatVerificationAmount(value) {
  return value == null
    ? '—'
    : `₹${Number(value).toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
}

export function formatVerificationKilometres(value) {
  return value == null
    ? '—'
    : `${Number(value).toLocaleString('en-IN', { maximumFractionDigits: 2 })} km`;
}

export function formatVerificationMileage(value) {
  return value == null
    ? '—'
    : `${Number(value).toLocaleString('en-IN', { maximumFractionDigits: 2 })} km/L`;
}
