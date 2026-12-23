// Mirrors frontend latestOdometerFromTrips: the latest-dated reading across all trips wins
// (diesel fill date, or trip date for the start reading). Trips arrive newest first; a tie between
// trips keeps the newer trip, and within one trip the higher reading wins.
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

function latestOdometerFromTrips(trips = []) {
  let latest = null;
  for (const trip of trips) {
    const tripTime = timeOf(trip.loadingDate) ?? timeOf(trip.createdAt) ?? 0;
    const readings = [
      { odometer: toReading(trip.startOdometerKm), time: tripTime },
      ...(trip.dieselEntries || []).map((entry) => ({
        odometer: toReading(entry.odometerKm),
        time: timeOf(entry.filledAt) ?? tripTime,
      })),
    ].filter((reading) => reading.odometer != null);
    const tripLatest = readings.reduce((best, reading) => (
      !best || reading.time > best.time || (reading.time === best.time && reading.odometer > best.odometer) ? reading : best
    ), null);
    if (tripLatest && (!latest || tripLatest.time > latest.time)) latest = tripLatest;
  }
  return latest ? latest.odometer : null;
}

module.exports = { latestOdometerFromTrips };
