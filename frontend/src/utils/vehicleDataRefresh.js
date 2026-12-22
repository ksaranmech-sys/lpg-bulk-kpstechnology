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

