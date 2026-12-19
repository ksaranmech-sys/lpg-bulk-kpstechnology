const { routeKmTableForTrip } = require('./customerRouteKm');

function normalizeLocation(value) {
  return String(value || '')
    .trim()
    .replace(/\s*,\s*/g, ', ')
    .replace(/\s+/g, ' ')
    .toLocaleLowerCase();
}

function findRouteKm(routeKmTable, loadingLocation, unloadingLocation) {
  const route = routeKmTable.find((row) => (
    normalizeLocation(row.loadingLocation) === normalizeLocation(loadingLocation) &&
    normalizeLocation(row.unloadingLocation) === normalizeLocation(unloadingLocation)
  ));
  return Number.isFinite(Number(route?.km)) ? Number(route.km) : null;
}

function getCorporationKmDetails(trip, globalRouteKmTable) {
  const routeKmTable = routeKmTableForTrip(trip, globalRouteKmTable);
  const loadingLocation = String(trip.loadingLocation || '').trim();
  const unloadingLocation = String(trip.unloadingLocation || '').trim();
  const fillingOrderLocation = String(trip.fillingOrderLocation || '').trim();
  const divertUnloadingLocation = String(trip.divertUnloadingLocation || '').trim();
  const tripKmOverride = trip.tripKmOverride == null ? NaN : Number(trip.tripKmOverride);
  const hasTripKmOverride = Number.isFinite(tripKmOverride) && tripKmOverride >= 0;
  // Trip KM overrides are round-trip values; manual KM values are one-way fallbacks used only
  // when their specific route leg has no KM-table entry.
  // Number(null) is 0, not NaN, so check for null/undefined explicitly before coercing.
  // manualKm is the manual fallback for the loading->unloading leg; manualKmDivert is the
  // fallback for the unloading->divertUnloading leg (divert case only); manualKmReturn is the
  // fallback for the fillingOrder->unloading return leg. Each is used only
  // for its own leg when that leg has no exact match in the route KM table. Manual entries are
  // one-way distances while KM table values are round trip, so double each manual value before
  // it's combined with table values in the weighted formula below.
  const manualKm = trip.manualKm == null ? NaN : Number(trip.manualKm) * 2;
  const hasManualKm = Number.isFinite(manualKm) && manualKm >= 0;
  const manualKmDivert = trip.manualKmDivert == null ? NaN : Number(trip.manualKmDivert) * 2;
  const hasManualKmDivert = Number.isFinite(manualKmDivert) && manualKmDivert >= 0;
  const manualKmReturn = trip.manualKmReturn == null ? NaN : Number(trip.manualKmReturn) * 2;
  const hasManualKmReturn = Number.isFinite(manualKmReturn) && manualKmReturn >= 0;

  if (trip.isDiverted && divertUnloadingLocation) {
    const leg0 = findRouteKm(routeKmTable, loadingLocation, unloadingLocation);
    const leg1 = findRouteKm(routeKmTable, unloadingLocation, divertUnloadingLocation);
    const leg2 = findRouteKm(routeKmTable, fillingOrderLocation, unloadingLocation);
    const resolvedLeg0 = hasTripKmOverride ? tripKmOverride : (leg0 != null ? leg0 : (hasManualKm ? manualKm : null));
    const resolvedLeg1 = leg1 != null ? leg1 : (hasManualKmDivert ? manualKmDivert : null);
    let resolvedLeg2;
    if (leg2 != null) {
      resolvedLeg2 = leg2;
    } else if (fillingOrderLocation
      && normalizeLocation(fillingOrderLocation) === normalizeLocation(unloadingLocation)) {
      resolvedLeg2 = 0;
    } else if (
      fillingOrderLocation
      && normalizeLocation(fillingOrderLocation) === normalizeLocation(loadingLocation)
    ) {
      resolvedLeg2 = resolvedLeg0;
    } else {
      resolvedLeg2 = hasManualKmReturn ? manualKmReturn : null;
    }
    if (resolvedLeg0 != null && resolvedLeg1 != null && resolvedLeg2 != null) {
      const allFromTable = leg0 != null && leg1 != null && leg2 != null && !hasTripKmOverride;
      // Each leg is dated by when it was completed so KM can be attributed to whoever drove it.
      const legs = [
        { leg: 'load', km: resolvedLeg0 * 0.5, date: trip.unloadingDate || null },
        { leg: 'divert', km: resolvedLeg1 * 0.5, date: trip.divertDate || null },
        { leg: 'return', km: resolvedLeg2 * 0.5, date: trip.turnDate || null },
      ];
      return {
        value: (resolvedLeg0 * 0.5) + (resolvedLeg1 * 0.5) + (resolvedLeg2 * 0.5),
        source: hasTripKmOverride
          ? 'trip_km_override_divert_weighted'
          : allFromTable ? 'km_table_divert_weighted' : 'manual',
        legs,
      };
    }
    return { value: null, source: 'manual_required', legs: [] };
  }

  const leg0 = findRouteKm(routeKmTable, loadingLocation, unloadingLocation);
  const leg1 = findRouteKm(routeKmTable, fillingOrderLocation, unloadingLocation);
  const resolvedLeg0 = hasTripKmOverride ? tripKmOverride : (leg0 != null ? leg0 : (hasManualKm ? manualKm : null));
  // Non-diverted return leg targets the same unloading location as the load leg, so a
  // matching Turn Location makes it physically the same route - reuse the Load value.
  const returnUsesUnloadingLocation = fillingOrderLocation
    && normalizeLocation(fillingOrderLocation) === normalizeLocation(unloadingLocation);
  const returnUsesLoadRoute = !returnUsesUnloadingLocation && fillingOrderLocation
    && normalizeLocation(fillingOrderLocation) === normalizeLocation(loadingLocation);
  const resolvedLeg1 = returnUsesUnloadingLocation
    ? 0
    : returnUsesLoadRoute
    ? resolvedLeg0
    : leg1 != null
      ? leg1
      : (hasManualKmReturn ? manualKmReturn : null);
  if (leg1 == null && !hasManualKmReturn && !returnUsesUnloadingLocation && resolvedLeg0 != null) {
    const returnDate = trip.turnDate || trip.closedAt || trip.dieselEntries?.at(-1)?.filledAt || null;
    return {
      value: resolvedLeg0,
      source: hasTripKmOverride ? 'trip_km_override' : leg0 != null ? 'km_table_load_only' : 'manual',
      legs: [
        { leg: 'load', km: resolvedLeg0 * 0.5, date: trip.unloadingDate || null },
        { leg: 'return', km: resolvedLeg0 * 0.5, date: returnDate },
      ],
    };
  }
  if (resolvedLeg0 != null && resolvedLeg1 != null) {
    const allFromTable = leg0 != null && leg1 != null && !hasTripKmOverride;
    const legs = [
      { leg: 'load', km: resolvedLeg0 * 0.5, date: trip.unloadingDate || null },
      { leg: 'return', km: resolvedLeg1 * 0.5, date: trip.turnDate || null },
    ];
    return {
      value: (resolvedLeg0 * 0.5) + (resolvedLeg1 * 0.5),
      source: hasTripKmOverride
        ? 'trip_km_override_weighted'
        : allFromTable ? 'km_table_weighted' : 'manual',
      legs,
    };
  }
  return { value: null, source: 'manual_required', legs: [] };
}

function getTripCorporationKm(trip, routeKmTable) {
  const routeKm = getCorporationKmDetails(trip, routeKmTable).value;
  if (routeKm != null) return routeKm;

  const settlementKm = trip.settlement?.totalKm;
  if (settlementKm == null || settlementKm === '') return null;
  const parsedKm = Number(settlementKm);
  return Number.isFinite(parsedKm) && parsedKm >= 0 ? parsedKm : null;
}

module.exports = {
  findRouteKm,
  normalizeLocation,
  getCorporationKmDetails,
  getTripCorporationKm,
};
