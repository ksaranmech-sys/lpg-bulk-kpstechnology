import { currentMonth, formatMonthLabel, monthKey } from '@kps/shared';

// Last `count` calculable months (newest first) as Select options - replaces <input type="month">.
export function calculableMonthOptions(count = 12) {
  const latest = currentMonth();
  const [year, month] = latest.split('-').map(Number);
  return Array.from({ length: count }, (_, index) => {
    const key = monthKey(new Date(year, month - 1 - index, 1));
    return { value: key, label: formatMonthLabel(key) };
  });
}

export const MONTH_NUMBER_OPTIONS = Object.freeze([
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
].map((label, index) => ({ value: String(index + 1).padStart(2, '0'), label })));

// Years from the current year back to `fromYear` (newest first).
export function yearOptions(fromYear = 2020) {
  const currentYear = Number(currentMonth().split('-')[0]);
  return Array.from({ length: currentYear - fromYear + 1 }, (_, index) => {
    const year = String(currentYear - index);
    return { value: year, label: year };
  });
}

// Same rule as the web DriverList: a driver is listed for a month when their joining/resigning dates overlap it.
export function driverWorkedInMonth(driver, month) {
  const monthStart = new Date(`${month}-01T00:00:00.000Z`);
  const monthEnd = new Date(Date.UTC(monthStart.getUTCFullYear(), monthStart.getUTCMonth() + 1, 0, 23, 59, 59, 999));
  const joiningDate = driver.joiningDate ? new Date(driver.joiningDate) : null;
  const resigningDate = driver.resigningDate ? new Date(driver.resigningDate) : null;
  if ((joiningDate && Number.isNaN(joiningDate.getTime())) || (resigningDate && Number.isNaN(resigningDate.getTime()))) return false;
  return (!joiningDate || joiningDate <= monthEnd) && (!resigningDate || resigningDate >= monthStart);
}

// Same arithmetic as the web SalarySection: days of the driver's leaves that fall inside `month`.
export function leavesTakenInMonth(leaves, driverId, month) {
  return (leaves || []).reduce((totalDays, leave) => {
    if (String(leave.driver?._id || leave.driver?.id || leave.driver) !== String(driverId)) return totalDays;
    const startDate = new Date(leave.startDate);
    const monthStart = new Date(`${month}-01T00:00:00`);
    const monthEnd = new Date(monthStart.getFullYear(), monthStart.getMonth() + 1, 0, 23, 59, 59, 999);
    // No endDate yet means the leave is still ongoing - treat it as open through month end.
    const endDate = leave.endDate ? new Date(leave.endDate) : monthEnd;
    if (startDate > monthEnd || endDate < monthStart) return totalDays;
    const leaveStart = startDate > monthStart ? startDate : monthStart;
    const leaveEnd = endDate < monthEnd ? endDate : monthEnd;
    const days = Math.floor((leaveEnd - leaveStart) / (1000 * 60 * 60 * 24)) + 1;
    return totalDays + Math.max(days, 0);
  }, 0);
}
