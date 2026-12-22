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

// Trips arrive newest first, so the odometer comes from the latest trip that has readings.
export function latestOdometerFromTrips(trips = [], fallback = null) {
  for (const trip of trips || []) {
    const readings = [
      trip.startOdometerKm,
      ...(Array.isArray(trip.dieselEntries)
        ? trip.dieselEntries.map((entry) => entry.odometerKm)
        : []),
    ]
      .filter((reading) => reading != null && reading !== '')
      .map(Number)
      .filter((reading) => Number.isFinite(reading) && reading >= 0);
    if (readings.length) return Math.max(...readings);
  }
  return fallback == null ? null : Number(fallback);
}

