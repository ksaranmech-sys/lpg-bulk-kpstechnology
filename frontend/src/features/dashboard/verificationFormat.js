export function getCustomerId(vehicle) {
  const customer = vehicle?.customer;
  return String(customer?._id || customer || '');
}

export function requestError(error, fallback) {
  return error.response?.data?.error || fallback;
}

export function monthLabel(month) {
  const [year, monthNumber] = month.split('-').map(Number);
  return new Date(Date.UTC(year, monthNumber - 1, 1)).toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

// Newest first, counting back from the current month.
export function getRecentMonths(now = new Date(), count = 4) {
  return Array.from({ length: count }, (_, offset) => {
    const date = new Date(now.getFullYear(), now.getMonth() - offset, 1);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
  });
}
