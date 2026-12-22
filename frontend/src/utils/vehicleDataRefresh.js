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

export function latestOdometerFromTrips(trips = [], fallback = null) {
  const readings = (trips || []).flatMap((trip) => [
    trip.startOdometerKm,
    ...(Array.isArray(trip.dieselEntries)
      ? trip.dieselEntries.map((entry) => entry.odometerKm)
      : []),
  ])
    .map(Number)
    .filter((reading) => Number.isFinite(reading) && reading >= 0);
  if (!readings.length) return fallback == null ? null : Number(fallback);
  return Math.max(...readings);
}

