const { getTripClosedDate } = require('./tripSalaryDate');

const EDIT_WINDOW_DAYS = 60;
// Entries from the last 30 days stay editable by drivers and admins, even after the trip is closed.
const RECENT_EDIT_WINDOW_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

const CLOSED_TRIP_EDIT_ERROR =
  `Trip entries can only be edited within ${EDIT_WINDOW_DAYS} days of their trip date.`;
const STATEMENT_EDIT_ERROR =
  `Statements for a month can only be added or deleted within ${EDIT_WINDOW_DAYS} days after the month ends.`;

function validDate(value) {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? date : null;
}

// Latest trip date that is not after `now`, so a mistyped future date cannot lock a recent trip.
function latestTripDateUpTo(trip, now) {
  return [getTripClosedDate(trip), trip?.loadingDate, trip?.unloadingDate, trip?.unTurnDate, trip?.turnDate]
    .map(validDate)
    .filter((date) => date && date.getTime() <= now.getTime())
    .reduce((latest, date) => (!latest || date > latest ? date : latest), null);
}

function isWithinEditWindow(trip, days, now = new Date()) {
  const tripDate = latestTripDateUpTo(trip, now) || validDate(trip?.createdAt);
  if (!tripDate || tripDate.getTime() > now.getTime()) return false;

  const elapsed = now.getTime() - tripDate.getTime();
  return elapsed <= days * DAY_MS;
}

function isClosedTripEditable(trip, now = new Date()) {
  return isWithinEditWindow(trip, EDIT_WINDOW_DAYS, now);
}

function isRecentTripEditable(trip, now = new Date()) {
  return isWithinEditWindow(trip, RECENT_EDIT_WINDOW_DAYS, now);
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
  return now.getTime() <= monthEnd + EDIT_WINDOW_DAYS * DAY_MS;
}

module.exports = {
  CLOSED_TRIP_EDIT_ERROR,
  STATEMENT_EDIT_ERROR,
  isClosedTripEditable,
  isRecentTripEditable,
  isStatementMonthEditable,
};
