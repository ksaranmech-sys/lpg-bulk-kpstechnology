const STORAGE_PREFIX = 'kps:verification';

export function getCalculationStorageKey(type, vehicleId, month) {
  return `${STORAGE_PREFIX}:${type}:${vehicleId}:${month}`;
}

export function readCalculationState(type, vehicleId, month) {
  const key = getCalculationStorageKey(type, vehicleId, month);
  return {
    selectedUploadId: localStorage.getItem(`${key}:upload`) || '',
    calculatedUploadId: localStorage.getItem(`${key}:calculated`) || '',
    calculated: localStorage.getItem(`${key}:calculated`) === 'true',
  };
}

export function saveUploadCalculationState(type, vehicleId, month, selectedUploadId, calculatedUploadId = '') {
  const key = getCalculationStorageKey(type, vehicleId, month);
  localStorage.setItem(`${key}:upload`, selectedUploadId || '');
  localStorage.setItem(`${key}:calculated`, calculatedUploadId || '');
}

export function getUploadsKey(uploads) {
  return uploads.map((upload) => String(upload._id)).sort().join(',');
}

export function getDashboardSelectionStorageKey(vehicles) {
  const customerIds = [...new Set(vehicles.map((vehicle) => {
    const customer = vehicle.customer;
    return String(customer?._id || customer || '');
  }).filter(Boolean))].sort();
  const scope = customerIds.length
    ? customerIds.join(',')
    : vehicles.map((vehicle) => String(vehicle._id)).sort().join(',');
  return `${STORAGE_PREFIX}:dashboard:${scope || 'default'}`;
}
