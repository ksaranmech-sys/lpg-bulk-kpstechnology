function normalizeLocation(value) {
  return String(value || '')
    .trim()
    .replace(/\s*,\s*/g, ', ')
    .replace(/\s+/g, ' ')
    .toLocaleLowerCase();
}

function findRouteKm(routeKmTable, loadingLocation, unloadingLocation) {
  const loadingKey = normalizeLocation(loadingLocation);
  const unloadingKey = normalizeLocation(unloadingLocation);
  const route = (routeKmTable || []).find((row) => (
    normalizeLocation(row?.loadingLocation) === loadingKey &&
    normalizeLocation(row?.unloadingLocation) === unloadingKey
  ));
  if (route?.km == null || route.km === '') return null;
  const km = Number(route.km);
  return Number.isFinite(km) && km >= 0 ? km : null;
}

function oneWayToRoundTripKm(value) {
  if (value == null || value === '') return null;
  const km = Number(value);
  return Number.isFinite(km) && km >= 0 ? km * 2 : null;
}

function roundTripToOneWayKm(value) {
  if (value == null || value === '') return null;
  const km = Number(value);
  return Number.isFinite(km) && km >= 0 ? km / 2 : null;
}

export function getTurnReturnKmOneWay(trip, routeKmTable, fillingOrderLocation = trip.fillingOrderLocation) {
  const returnTargetLocation = trip.unloadingLocation;
  if (!normalizeLocation(fillingOrderLocation) || !normalizeLocation(returnTargetLocation)) return null;

  let returnKm = findRouteKm(routeKmTable, fillingOrderLocation, returnTargetLocation);
  if (returnKm == null
    && normalizeLocation(fillingOrderLocation) === normalizeLocation(trip.unloadingLocation)) {
    returnKm = 0;
  } else if (returnKm == null
    && normalizeLocation(fillingOrderLocation) === normalizeLocation(trip.loadingLocation)) {
    returnKm = trip.tripKmOverride
      ?? findRouteKm(routeKmTable, trip.loadingLocation, trip.unloadingLocation)
      ?? oneWayToRoundTripKm(trip.manualKm);
  }

  return roundTripToOneWayKm(returnKm);
}
