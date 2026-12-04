const { buildTollVerificationRows } = require('../../../shared/tollChargeData.cjs');
const dieselPrices = require('./dieselPrices');

function previousMonthKey(month) {
  const [year, monthNumber] = month.split('-').map(Number);
  const date = new Date(Date.UTC(year, monthNumber - 2, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

function getTollStatementMonths(trips) {
  const months = new Set();
  trips.forEach((trip) => {
    const turnDay = trip.turnDate && dieselPrices.istDayKey(trip.turnDate);
    if (!turnDay) return;
    const turnMonth = turnDay.slice(0, 7);
    months.add(turnMonth);
    months.add(previousMonthKey(turnMonth));
  });
  return [...months];
}

function vehicleId(trip) {
  return String(trip.vehicle?._id || trip.vehicle || '');
}

function buildTollChargesByTripId(incomeTrips, allTrips, uploads) {
  const targetTripsByVehicle = new Map();
  incomeTrips.forEach((trip) => {
    if (!trip.turnDate || !vehicleId(trip)) return;
    const id = vehicleId(trip);
    if (!targetTripsByVehicle.has(id)) targetTripsByVehicle.set(id, { trips: [], months: new Set() });
    const target = targetTripsByVehicle.get(id);
    target.trips.push(trip);
    const turnDay = dieselPrices.istDayKey(trip.turnDate);
    if (turnDay) target.months.add(turnDay.slice(0, 7));
  });

  const tollChargesByTripId = new Map();
  targetTripsByVehicle.forEach((target, id) => {
    const vehicleTrips = allTrips.filter((trip) => vehicleId(trip) === id);
    const vehicleNumber = target.trips[0].vehicle?.vehicleNumber || '';
    target.months.forEach((month) => {
      const statementMonths = new Set([month, previousMonthKey(month)]);
      const records = uploads
        .filter((upload) => statementMonths.has(upload.month))
        .flatMap((upload) => (upload.tollRecords || []).map((record) => ({
          ...record,
          vehicleNumber: record.vehicleNumber || upload.vehicle?.vehicleNumber || '',
        })));
      const tollRows = buildTollVerificationRows(
        vehicleTrips,
        month,
        records,
        vehicleNumber,
        '',
        (value) => dieselPrices.istDayKey(value)?.slice(0, 7) || ''
      );
      tollRows.forEach((row) => {
        if (row.tollFromDocument != null) {
          tollChargesByTripId.set(String(row.id), row.tollFromDocument);
        }
      });
    });
  });
  return tollChargesByTripId;
}

module.exports = { getTollStatementMonths, buildTollChargesByTripId };
