// Mirrors frontend latestOdometerFromTrips: the newest trip with readings decides,
// and within that trip the latest-dated reading wins (diesel fill date, or trip date for the start reading).
// Trips must be sorted newest first.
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
  for (const trip of trips) {
    const tripTime = timeOf(trip.loadingDate) ?? timeOf(trip.createdAt) ?? 0;
    const readings = [
      { odometer: toReading(trip.startOdometerKm), time: tripTime },
      ...(trip.dieselEntries || []).map((entry) => ({
        odometer: toReading(entry.odometerKm),
        time: timeOf(entry.filledAt) ?? tripTime,
      })),
    ].filter((reading) => reading.odometer != null);
    if (!readings.length) continue;

    const latest = readings.reduce((best, reading) => (
      reading.time > best.time || (reading.time === best.time && reading.odometer > best.odometer) ? reading : best
    ));
    return latest.odometer;
  }
  return null;
}

module.exports = { latestOdometerFromTrips };
