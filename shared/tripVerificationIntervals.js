const DAY_MS = 24 * 60 * 60 * 1000;

function dateValue(value) {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? date : null;
}

export function monthOf(value) {
  const date = dateValue(value);
  return date ? `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}` : '';
}

function validDate(value) {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? date : null;
}

function tripClosedDate(trip) {
  return validDate(trip.turnDate)
    || validDate(trip.dieselEntries?.[trip.dieselEntries.length - 1]?.filledAt)
    || validDate(trip.closedAt)
    || validDate(trip.loadingDate);
}

// Also covers running trips, which have no salary month yet.
export function latestMonthOfTrip(trip) {
  const latestDate = [
    tripClosedDate(trip),
    validDate(trip.loadingDate),
    validDate(trip.unloadingDate),
    validDate(trip.unTurnDate),
    validDate(trip.turnDate),
  ].filter(Boolean).reduce((latest, date) => (!latest || date > latest ? date : latest), null);
  return latestDate ? monthOf(latestDate) : '';
}

export function salaryMonthOfTrip(trip) {
  const isReady = ['pending_close', 'closed'].includes(trip.status) || Boolean(validDate(trip.turnDate));
  return isReady ? latestMonthOfTrip(trip) : '';
}

export function dateKey(value) {
  const date = dateValue(value);
  return date ? Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) : null;
}

export function orderedTrips(trips) {
  return [...trips].sort((a, b) => {
    const loadingDateDifference = (dateKey(a.loadingDate) ?? Number.MAX_SAFE_INTEGER)
      - (dateKey(b.loadingDate) ?? Number.MAX_SAFE_INTEGER);
    return loadingDateDifference
      || new Date(a.createdAt || a.loadingDate || 0).getTime()
        - new Date(b.createdAt || b.loadingDate || 0).getTime();
  });
}

export function previousLoadTurnDates(trips) {
  const sortedTrips = orderedTrips(trips);
  return new Map(sortedTrips.map((trip, index) => [
    trip._id,
    index > 0 ? sortedTrips[index - 1].turnDate || null : null,
  ]));
}

// A trip owns fuel from its start until the day before the next trip starts.
// The latest trip has no next trip, so it takes everything filled so far.
export function buildTripFuelIntervals(trips, month, records) {
  const sortedTrips = orderedTrips(trips);
  const statementDates = records.map((record) => dateKey(record.date))
    .filter((date) => date != null);

  return sortedTrips
    .map((trip, index) => {
      if (latestMonthOfTrip(trip) !== month) return null;
      const previousTurnDate = index === 0
        ? (statementDates.length ? Math.min(...statementDates) : null)
        : dateKey(sortedTrips[index - 1].turnDate) ?? dateKey(trip.loadingDate);
      const nextTrip = sortedTrips[index + 1];
      const nextStartDate = dateKey(trip.turnDate) ?? dateKey(nextTrip?.loadingDate);
      const dayBeforeNextStart = nextStartDate == null ? null : nextStartDate - DAY_MS;
      const includedDates = (nextTrip ? [dayBeforeNextStart] : [dayBeforeNextStart, ...statementDates])
        .filter((date) => date != null);
      const lastIncludedDate = includedDates.length ? Math.max(...includedDates) : null;
      if (previousTurnDate == null || lastIncludedDate == null || lastIncludedDate < previousTurnDate) return null;
      return { trip, previousTurnDate, lastIncludedDate };
    })
    .filter(Boolean);
}

export function buildTripVerificationIntervals(trips, month, records) {
  const sortedTrips = orderedTrips(trips);
  const statementDates = records.map((record) => dateKey(record.date))
    .filter((date) => date != null);
  const earliestStatementDate = statementDates.length ? Math.min(...statementDates) : null;

  return sortedTrips
    .map((trip, index) => {
      if (salaryMonthOfTrip(trip) !== month) return null;
      const previousTurnDate = index === 0
        ? earliestStatementDate
        : dateKey(sortedTrips[index - 1].turnDate);
      const currentTurnDate = dateKey(trip.turnDate);
      const lastIncludedDate = currentTurnDate == null ? null : currentTurnDate - DAY_MS;
      if (previousTurnDate == null || lastIncludedDate == null || lastIncludedDate < previousTurnDate) return null;
      return { trip, previousTurnDate, lastIncludedDate };
    })
    .filter(Boolean);
}
