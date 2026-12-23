export const VEHICLE_DATA_CHANGED_EVENT = 'kps:vehicle-data-changed';

export function notifyVehicleDataChanged(vehicleId = '') {
  if (typeof window === 'undefined') return;
  const normalizedId = typeof vehicleId === 'object'
    ? String(vehicleId?._id || vehicleId?.id || '')
    : String(vehicleId || '');
  window.dispatchEvent(new CustomEvent(VEHICLE_DATA_CHANGED_EVENT, {
    detail: normalizedId ? { vehicleId: normalizedId } : {},
  }));
}

// The latest-dated reading across all trips wins (diesel fill date, or trip date for the start reading).
// Trips arrive newest first; a tie between trips keeps the newer trip, and within one trip the higher reading wins.
export function latestOdometerFromTrips(trips = [], fallback = null) {
  let latest = null;
  for (const trip of trips || []) {
    const tripTime = timeOf(trip.loadingDate) ?? timeOf(trip.createdAt) ?? 0;
    const readings = [
      { odometer: trip.startOdometerKm, time: tripTime },
      ...(Array.isArray(trip.dieselEntries)
        ? trip.dieselEntries.map((entry) => ({ odometer: entry.odometerKm, time: timeOf(entry.filledAt) ?? tripTime }))
        : []),
    ]
      .map((reading) => ({ odometer: toReading(reading.odometer), time: reading.time }))
      .filter((reading) => reading.odometer != null);
    const tripLatest = readings.reduce((best, reading) => (
      !best || reading.time > best.time || (reading.time === best.time && reading.odometer > best.odometer) ? reading : best
    ), null);
    if (tripLatest && (!latest || tripLatest.time > latest.time)) latest = tripLatest;
  }
  if (latest) return latest.odometer;
  return fallback == null ? null : Number(fallback);
}

function timeOf(value) {
  if (value == null || value === '') return null;
  const time = new Date(value).getTime();
  return Number.isFinite(time) ? time : null;
}

function toReading(value) {
  if (value == null || value === '') return null;
  const reading = Number(value);
  return Number.isFinite(reading) && reading >= 0 ? reading : null;
}


