const { getTripSalaryDate } = require('./tripSalaryDate');

const CLOSED_TRIP_EDIT_ERROR =
  'Trip entries can only be edited during their salary month and through the 10th of the following month.';
const STATEMENT_EDIT_WINDOW_DAYS = 60;
const DAY_MS = 24 * 60 * 60 * 1000;
const STATEMENT_EDIT_ERROR =
  `Statements for a month can only be added or deleted within ${STATEMENT_EDIT_WINDOW_DAYS} days after the month ends.`;

const indiaDateParts = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
});

function getIndiaCalendarParts(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;

  const parts = Object.fromEntries(
    indiaDateParts.formatToParts(date).map(({ type, value: partValue }) => [type, Number(partValue)])
  );
  return { year: parts.year, month: parts.month, day: parts.day };
}

function isClosedTripEditable(trip, now = new Date()) {
  const tripSalaryDate = getTripSalaryDate(trip) || trip?.createdAt;
  const tripParts = getIndiaCalendarParts(tripSalaryDate);
  const todayParts = getIndiaCalendarParts(now);
  if (!tripParts || !todayParts) return false;

  const tripMonth = tripParts.year * 12 + tripParts.month;
  const currentMonth = todayParts.year * 12 + todayParts.month;
  return tripMonth === currentMonth ||
    (tripMonth === currentMonth - 1 && todayParts.day <= 10);
}

// Statements belong to a calendar month (YYYY-MM). The window closes 60 days after the month ends (IST).
function isStatementMonthEditable(month, now = new Date()) {
  const match = /^(\d{4})-(\d{2})$/.exec(String(month || ''));
  if (!match) return false;

  const year = Number(match[1]);
  const monthIndex = Number(match[2]);
  const nextYear = monthIndex === 12 ? year + 1 : year;
  const nextMonth = monthIndex === 12 ? 1 : monthIndex + 1;
  const monthEnd = Date.parse(
    `${nextYear}-${String(nextMonth).padStart(2, '0')}-01T00:00:00+05:30`
  );
  return now.getTime() <= monthEnd + STATEMENT_EDIT_WINDOW_DAYS * DAY_MS;
}

module.exports = {
  CLOSED_TRIP_EDIT_ERROR,
  STATEMENT_EDIT_ERROR,
  isClosedTripEditable,
  isStatementMonthEditable,
};
