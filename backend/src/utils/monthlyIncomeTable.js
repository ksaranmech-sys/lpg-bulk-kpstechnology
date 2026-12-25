// Monthly Income as a flat table (one row per unloading), shared by the CSV and Excel exports.
// Values are raw: numbers stay numbers (null when missing) and dates are the calendar day in India, stored at UTC midnight.
const { formatMonthText } = require('./monthlyIncomeLayout');

const dayFormat = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Asia/Kolkata' });

const toDay = (value) => (value ? new Date(`${dayFormat.format(new Date(value))}T00:00:00Z`) : null);
const toNumber = (value) => (Number.isFinite(value) ? value : null);

// Column definitions; `type` tells the exporters how to format each value.
function monthlyIncomeColumns(taxLabel = 'TDS') {
  return [
    { header: 'Corporation', key: 'corporation', type: 'plain', width: 14 },
    { header: 'Period', key: 'period', type: 'plain', width: 24 },
    { header: 'State', key: 'state', type: 'plain', width: 8 },
    { header: 'S.No', key: 'sNo', type: 'plain', width: 7 },
    { header: 'Vehicle Number', key: 'vehicleNumber', type: 'plain', width: 16 },
    { header: 'Loading location', key: 'loadingLocation', type: 'plain', width: 22 },
    { header: 'Unloading location', key: 'unloadingLocation', type: 'plain', width: 24 },
    { header: 'Loading date', key: 'loadingDate', type: 'date', width: 14 },
    { header: 'Load weight (t)', key: 'loadWeight', type: 'number', width: 14 },
    { header: 'Unloading date', key: 'unloadingDate', type: 'date', width: 14 },
    { header: 'KM for income', key: 'kmForIncome', type: 'number', width: 14 },
    { header: 'Rate used', key: 'rateUsed', type: 'number', width: 12 },
    { header: 'Trip Income', key: 'tripIncome', type: 'number', width: 14 },
    { header: 'Shortage', key: 'shortage', type: 'number', width: 12 },
    { header: 'Recovery', key: 'recovery', type: 'number', width: 12 },
    { header: taxLabel, key: 'tax', type: 'number', width: 12 },
    { header: 'Diesel', key: 'diesel', type: 'number', width: 14 },
    { header: 'Amount', key: 'amount', type: 'number', width: 14 },
    { header: 'Toll (Document)', key: 'toll', type: 'number', width: 16 },
  ];
}

// One record per unloading, keyed by the column keys above, in report order.
function monthlyIncomeRecords(income) {
  const monthLabel = formatMonthText(income.month);
  const records = [];
  income.groups.forEach((group) => {
    group.periods.forEach((period) => {
      period.states.forEach((state) => {
        state.rows.forEach((row) => {
          records.push({
            corporation: group.vehicleCorporation,
            period: `${period.label} ${monthLabel}`,
            state: state.state,
            sNo: row.sNo,
            vehicleNumber: row.vehicleNumber || '',
            loadingLocation: row.loadingLocation || '',
            unloadingLocation: `${row.unloadingLocation || ''}${row.leg === 'divert' ? ' (Divert)' : ''}`,
            loadingDate: toDay(row.loadingDate),
            loadWeight: toNumber(row.loadingWeightTons),
            unloadingDate: toDay(row.unloadingDate),
            kmForIncome: toNumber(row.incomeKm),
            rateUsed: toNumber(row.incomeRate),
            tripIncome: toNumber(row.tripIncome),
            shortage: toNumber(row.shortage),
            recovery: toNumber(row.recoveryExtra ?? 0),
            tax: toNumber(row.tds),
            diesel: toNumber(row.diesel),
            amount: toNumber(row.amount),
            toll: toNumber(row.tollFromDocument),
          });
        });
      });
    });
  });
  return records;
}

module.exports = { monthlyIncomeColumns, monthlyIncomeRecords };
