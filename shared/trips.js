import { formatDate, monthKey, isCurrentOrPreviousMonth } from './dates.js';

export function formatTripRoute(trip) {
  const dateOrPending = (value) => (value ? formatDate(value) : 'Date pending');
  return `${trip.loadingLocation || 'Loading pending'} (${dateOrPending(trip.loadingDate)}) -> ${trip.unloadingLocation || 'Unloading pending'} (${dateOrPending(trip.unloadingDate)})`;
}

function validDate(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function tripClosedDate(trip) {
  const turnDate = validDate(trip.turnDate);
  if (turnDate) return turnDate;

  const dieselEntries = trip.dieselEntries || [];
  const filledAt = validDate(dieselEntries[dieselEntries.length - 1]?.filledAt);
  if (filledAt) return filledAt;

  return validDate(trip.closedAt) || validDate(trip.loadingDate);
}

// Keep trip history month assignment aligned with backend getTripSalaryDate.
export function tripHistoryDate(trip) {
  const loadTurnDate = validDate(trip.turnDate);
  if (loadTurnDate) return loadTurnDate;

  const candidates = [
    tripClosedDate(trip),
    trip.loadingDate,
    trip.unloadingDate,
    trip.unTurnDate,
  ]
    .filter(Boolean)
    .map((value) => (value instanceof Date ? value : validDate(value)))
    .filter(Boolean);
  if (!candidates.length) return new Date(trip.createdAt);
  return candidates.reduce((latest, date) => (date > latest ? date : latest));
}

export function tripHistoryMonthKey(trip) {
  return monthKey(tripHistoryDate(trip));
}

// Month a trip is filed under in the vehicle Trip History: the server's billingMonth (Monthly Income cut-off),
// else the trip history month.
export function tripBillingMonthKey(trip) {
  return trip.billingMonth || tripHistoryMonthKey(trip);
}

// Mirrors backend isWithinEditWindow: latest trip date not after `now`, falling back to createdAt.
export function isTripWithinEditWindow(trip, days, now = new Date()) {
  const nowTime = now.getTime();
  const tripDate = [tripClosedDate(trip), trip.loadingDate, trip.unloadingDate, trip.unTurnDate, trip.turnDate]
    .map(validDate)
    .filter((date) => date && date.getTime() <= nowTime)
    .reduce((latest, date) => (!latest || date > latest ? date : latest), null)
    || validDate(trip.createdAt);
  if (!tripDate || tripDate.getTime() > nowTime) return false;
  return nowTime - tripDate.getTime() <= days * 24 * 60 * 60 * 1000;
}

// Closed trips older than the current/previous month are hidden behind "show archived".
export function isArchivedTrip(trip) {
  return trip.status === 'closed' && !isCurrentOrPreviousMonth(tripBillingMonthKey(trip));
}

// Groups trips into [{ monthKey, monthTrips }], newest month first and newest trip first within each month.
export function groupTripsByMonth(trips) {
  const groups = new Map();
  trips.forEach((trip) => {
    const key = tripBillingMonthKey(trip);
    if (!key) return;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(trip);
  });
  const timeOf = (trip) => tripHistoryDate(trip).getTime() || 0;
  return Array.from(groups.entries())
    .sort(([left], [right]) => (left < right ? 1 : -1))
    .map(([key, monthTrips]) => ({
      monthKey: key,
      monthTrips: [...monthTrips].sort((left, right) => timeOf(right) - timeOf(left)),
    }));
}
