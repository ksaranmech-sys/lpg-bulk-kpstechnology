// The 12 'YYYY-MM' keys ending with the current month, oldest first.
export function lastTwelveMonthKeys(now = new Date()) {
  return Array.from({ length: 12 }, (_, index) => {
    const date = new Date(now.getFullYear(), now.getMonth() - (11 - index), 1);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
  });
}

// Adds the running total to the per-month KM from the server (`/vehicles/:id/income-km`), oldest first.
export function buildMonthlyTripKmRows(months) {
  let cumulativeKm = 0;
  return months.map((month) => {
    cumulativeKm += month.km;
    return { monthKey: month.monthKey, tripCount: month.tripCount, km: month.km, cumulativeKm };
  });
}

