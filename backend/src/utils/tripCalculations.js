/**
 * Trip settlement math.
 *
 * How the business actually works (per spec):
 * - A trip "opens" when a diesel fill happens at the loading location.
 * - It becomes ready to close when diesel is filled again at the loading location for
 *   the NEXT trip. So consecutive trips share a diesel-fill boundary.
 * - Diesel consumed DURING a trip is not simply sum(dieselEntries) for that
 *   trip, because the trip's first fill is really "topping off" left over
 *   from the previous trip and doesn't represent this trip's consumption.
 *   Instead:
 *
 *     dieselForTrip = sum(trip.dieselEntries[1..end].volume)   // skip index 0
 *                    + nextTrip's first filling group
 *
 *   A first filling group normally contains one entry. When its entries carry GPS, all
 *   next-trip fills on that date within 100 m of the first fill are grouped together, up to
 *   and including the Tank Fill entry - once the tank is full, later fills belong to the next trip.
 *
 * - KM for the trip = nextTrip first Tank Fill odometerKm - trip first Tank Fill odometerKm
 *   (distance between this trip's Tank Fill at the loading point and the next trip's; if a
 *   trip has no Tank Fill entry its first fill's odometer is used).
 *
 * - Mileage = KM / dieselForTrip (km per litre).
 *
 * - Expense total = loadingExpense + turnExpense + parkingExpense + unloadingExpense
 *                   + sum(otherExpenses) + sum(rtoEntries)   <-- RTO IS included; only diesel is excluded.
 *
 * - Balance = totalAdvance - totalExpense
 *   (positive => driver has money left / must return it,
 *    negative => company owes the driver additional money)
 */

function sum(arr, pick) {
  return arr.reduce((acc, item) => acc + (pick ? pick(item) : item), 0);
}

function getDieselGps(entry) {
  const gps = entry?.gps || entry?.photo?.gps;
  const lat = Number(gps?.lat);
  const lng = Number(gps?.lng);
  return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
}

function isSameFillDate(firstEntry, entry) {
  const firstDate = new Date(firstEntry?.filledAt);
  const entryDate = new Date(entry?.filledAt);
  return !Number.isNaN(firstDate.getTime()) && !Number.isNaN(entryDate.getTime())
    && firstDate.toISOString().slice(0, 10) === entryDate.toISOString().slice(0, 10);
}

function isSameGpsLocation(firstEntry, entry) {
  const firstGps = getDieselGps(firstEntry);
  const entryGps = getDieselGps(entry);
  if (!firstGps || !entryGps) return false;

  const earthRadiusMetres = 6371000;
  const toRadians = (value) => value * Math.PI / 180;
  const latitudeDelta = toRadians(entryGps.lat - firstGps.lat);
  const longitudeDelta = toRadians(entryGps.lng - firstGps.lng);
  const haversine = Math.sin(latitudeDelta / 2) ** 2
    + Math.cos(toRadians(firstGps.lat)) * Math.cos(toRadians(entryGps.lat)) * Math.sin(longitudeDelta / 2) ** 2;
  const distanceMetres = 2 * earthRadiusMetres * Math.asin(Math.sqrt(haversine));
  return distanceMetres <= 100;
}

function getNextTripFirstFills(nextTrip) {
  const firstFill = nextTrip?.dieselEntries?.[0];
  if (!firstFill) return [];

  // GPS is optional. Without it, the first fill alone is the boundary; with it, same-day fills
  // at the same pump are grouped into the boundary until the tank is marked full.
  if (!getDieselGps(firstFill)) return [firstFill];
  const group = [];
  for (const entry of nextTrip.dieselEntries) {
    if (!isSameFillDate(firstFill, entry) || !isSameGpsLocation(firstFill, entry)) continue;
    group.push(entry);
    if (entry.loadingPointTankFill === true) break;
  }
  return group;
}

function getFirstTankFill(entries) {
  return (entries || []).find((entry) => entry.loadingPointTankFill === true) || null;
}

// Trip KM = next trip's first Tank Fill odometer - this trip's first Tank Fill odometer.
// Either side falls back to its opening fill when Tank Fill isn't ticked; this trip's side then
// falls back to its Start Odometer KM for trips with no fill odometer. Null until both exist.
function calculateTripKm(currentTrip, nextTrip) {
  const currentEntries = currentTrip?.dieselEntries || [];
  const nextEntries = nextTrip?.dieselEntries || [];
  const currentFill = getFirstTankFill(currentEntries) || currentEntries[0] || null;
  const nextFill = getFirstTankFill(nextEntries) || nextEntries[0] || null;
  const currentOdometerValue = currentFill?.odometerKm ?? currentTrip?.startOdometerKm;
  const nextOdometerValue = nextFill?.odometerKm;
  if (
    currentOdometerValue === null || currentOdometerValue === undefined || currentOdometerValue === ''
    || nextOdometerValue === null || nextOdometerValue === undefined || nextOdometerValue === ''
  ) return null;
  const currentOdometerKm = Number(currentOdometerValue);
  const nextOdometerKm = Number(nextOdometerValue);
  if (!Number.isFinite(currentOdometerKm) || !Number.isFinite(nextOdometerKm)) return null;
  return nextOdometerKm - currentOdometerKm;
}

/**
 * @param {Trip} trip - the trip being closed/settled (mongoose doc or plain object)
 * @param {Trip|null} nextTrip - the following trip for this vehicle, if it exists yet.
 *   Settlement can be finalized once nextTrip has a first diesel fill, Load Turn, Unload Turn,
 *   or completed unloading. Without diesel fills on both trips, the diesel/KM/mileage figures
 *   stay null until they're entered.
 * @returns {{ ready: boolean, reason?: string, settlement?: object }}
 */
// Litres charged to this trip: its fills after the first, plus the next trip's first fills.
// Null until the next trip's first fill exists; a trip with no fills of its own is charged only
// with the next trip's first fills.
function calculateDieselForTripLitres(trip, nextTrip) {
  const dieselEntries = trip?.dieselEntries || [];
  const nextTripFirstFills = getNextTripFirstFills(nextTrip);
  if (!nextTripFirstFills[0]) return null;
  return sum(dieselEntries.slice(1), (e) => e.volumeLitres) + sum(nextTripFirstFills, (e) => e.volumeLitres);
}

function computeTripSettlement(trip, nextTrip) {
  const dieselEntries = trip.dieselEntries || [];

  const nextTripHasDiesel = Boolean(nextTrip?.dieselEntries?.length);
  const nextTripHasLoadTurn = Boolean(nextTrip?.turnDate);
  const nextTripHasUnloadTurn = Boolean(nextTrip?.unTurnDate);
  const nextTripUnloadingDone = Boolean(nextTrip?.unloadingLocation && nextTrip?.unloadingDate);
  if (!nextTrip || (!nextTripHasDiesel && !nextTripHasLoadTurn && !nextTripHasUnloadTurn && !nextTripUnloadingDone)) {
    return {
      ready: false,
      reason: 'Trip cannot be finalized until the next trip starts with a diesel fill, Load Turn, Unload Turn, or unloading details.',
    };
  }

  const firstFill = dieselEntries[0] || null;
  const remainingFills = dieselEntries.slice(1); // everything except the first fill
  const nextTripFirstFills = nextTripHasDiesel ? getNextTripFirstFills(nextTrip) : [];
  const nextTripFirstFill = nextTripFirstFills[0] || null;

  const totalKm = calculateTripKm(trip, nextTrip);

  if (totalKm != null && totalKm < 0) {
    return {
      ready: false,
      reason: 'Next trip\'s odometer reading is lower than this trip\'s opening reading - check entries.',
    };
  }

  // Diesel-derived figures are only computable once both this trip and the next trip have their
  // fills recorded - if either is missing (closed via a turn/unloading instead), they stay
  // null and get filled in later once the diesel entries exist (refreshRelatedSettlements
  // recomputes this trip's settlement whenever diesel entries change).
  const dieselForTripLitres = calculateDieselForTripLitres(trip, nextTrip);

  // Cost of diesel is informational (not subtracted from advance per spec),
  // but useful for the printable report.
  const dieselForTripCost = (firstFill && nextTripFirstFill)
    ? sum(remainingFills, (e) => e.amount) + sum(nextTripFirstFills, (e) => e.amount)
    : null;

  const mileageKmPerLitre = totalKm != null && dieselForTripLitres > 0 ? totalKm / dieselForTripLitres : null;

  const rtoTotal = sum(trip.rtoEntries || [], (e) => e.amount);
  const otherTotal = sum(trip.otherExpenses || [], (e) => e.amount);
  const totalExpense =
    (trip.loadingExpense || 0) + (trip.turnExpense || 0) + (trip.parkingExpense || 0)
    + (trip.unloadingExpense || 0) + rtoTotal + otherTotal;

  const totalAdvance = sum(trip.driverAdvances || [], (e) => e.amount);

  const balance = totalAdvance - totalExpense;

  return {
    ready: true,
    settlement: {
      totalDieselLitres: dieselForTripLitres != null ? round2(dieselForTripLitres) : null,
      totalDieselCost: dieselForTripCost != null ? round2(dieselForTripCost) : null,
      totalKm: totalKm != null ? round2(totalKm) : null,
      mileageKmPerLitre: mileageKmPerLitre != null ? round2(mileageKmPerLitre) : null,
      totalExpense: round2(totalExpense),
      totalAdvance: round2(totalAdvance),
      balance: round2(balance),
      calculatedAt: new Date(),
    },
  };
}

function round2(n) {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

module.exports = { computeTripSettlement, calculateTripKm, calculateDieselForTripLitres };
