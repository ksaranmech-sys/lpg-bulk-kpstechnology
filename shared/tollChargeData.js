const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

function timestampValue(value) {
  if (value == null || value === '') return null;
  const timestamp = new Date(value).getTime();
  return Number.isNaN(timestamp) ? null : timestamp;
}

function orderedTollTrips(trips) {
  return [...trips].sort((a, b) => {
    const loadingDifference = (timestampValue(a.loadingDate) ?? Number.MAX_SAFE_INTEGER)
      - (timestampValue(b.loadingDate) ?? Number.MAX_SAFE_INTEGER);
    if (loadingDifference) return loadingDifference;
    return (timestampValue(a.createdAt || a.loadingDate || 0) ?? 0)
      - (timestampValue(b.createdAt || b.loadingDate || 0) ?? 0);
  });
}

function normalizeVehicleNumber(value) {
  return String(value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function monthKey(value) {
  const timestamp = timestampValue(value);
  if (timestamp == null) return '';
  const date = new Date(timestamp + IST_OFFSET_MS);
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

function hasLoadTurnInMonth(trip, month, getMonthKey) {
  return Boolean(trip.turnDate) && getMonthKey(trip.turnDate) === month;
}

function recordsForVehicle(records, vehicleNumber, defaultVehicleNumber) {
  const targetVehicleNumber = normalizeVehicleNumber(vehicleNumber);
  const uploadVehicleNumber = normalizeVehicleNumber(defaultVehicleNumber);
  return records.filter((record) => {
    const recordVehicleNumber = normalizeVehicleNumber(record.vehicleNumber) || uploadVehicleNumber;
    if (!recordVehicleNumber || !targetVehicleNumber) return false;
    return recordVehicleNumber === targetVehicleNumber
      || (/^\d{4}$/.test(recordVehicleNumber) && targetVehicleNumber.endsWith(recordVehicleNumber))
      || (/^\d{4}$/.test(targetVehicleNumber) && recordVehicleNumber.endsWith(targetVehicleNumber));
  });
}

export function buildTollVerificationRows(
  trips,
  month,
  documentRecords,
  vehicleNumber = '',
  defaultVehicleNumber = '',
  getMonthKey = monthKey
) {
  const records = recordsForVehicle(documentRecords, vehicleNumber, defaultVehicleNumber);
  const sortedTrips = orderedTollTrips(trips);
  const statementTimestamps = records.map((record) => timestampValue(record.date))
    .filter((timestamp) => timestamp != null);
  const earliestStatementTimestamp = statementTimestamps.length
    ? Math.min(...statementTimestamps)
    : null;
  const intervalsByTrip = new Map(
    sortedTrips
      .map((trip, index) => {
        if (!hasLoadTurnInMonth(trip, month, getMonthKey)) return null;
        const previousTurnDate = index === 0
          ? earliestStatementTimestamp
          : timestampValue(sortedTrips[index - 1].turnDate);
        const currentTurnDate = timestampValue(trip.turnDate);
        if (
          previousTurnDate == null
          || currentTurnDate == null
          || currentTurnDate <= previousTurnDate
        ) return null;
        return { trip, previousTurnDate, currentTurnDate };
      })
      .filter(Boolean)
      .map((interval) => [interval.trip._id, interval])
  );
  const countedStatementRecords = new Set();

  return sortedTrips
    .filter((trip) => hasLoadTurnInMonth(trip, month, getMonthKey))
    .map((trip) => {
      const interval = intervalsByTrip.get(trip._id);
      const matchingRecords = [];

      if (interval) {
        records.forEach((record, index) => {
          const recordDate = timestampValue(record.date);
          if (
            recordDate != null
            && recordDate >= interval.previousTurnDate
            && recordDate < interval.currentTurnDate
            && !countedStatementRecords.has(index)
          ) {
            matchingRecords.push({ record, index });
          }
        });
      }

      matchingRecords.forEach(({ index }) => countedStatementRecords.add(index));
      const amountCents = matchingRecords.reduce((sum, { record }) => {
        const amount = Number(record.amount);
        return Number.isFinite(amount) ? sum + Math.round(amount * 100) : sum;
      }, 0);

      const tollEntries = matchingRecords
        .map(({ record }) => ({
          name: record.tollPlazaName || record.tollRouteName || '',
          amount: Math.round(Number(record.amount) * 100) / 100 || 0,
        }))
        .filter((entry) => entry.name);

      return {
        id: trip._id,
        loading: trip.loadingLocation || '',
        unloading: trip.unloadingLocation || '',
        unloadingDate: trip.unloadingDate || null,
        fillingOrderLocation: trip.fillingOrderLocation || '',
        loadTurnDate: trip.turnDate || null,
        tollFromDocument: interval ? amountCents / 100 : null,
        tollEntries,
        tollNames: tollEntries.map((entry) => entry.name),
      };
    });
}
