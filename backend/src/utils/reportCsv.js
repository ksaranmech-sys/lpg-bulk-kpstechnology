// CSV versions of the server-side PDF reports. Each builder returns "sections" that mirror the
// PDF tables row for row: { title, header, rows }. Values use the same formatting as the PDF.
const { calculateTripKm } = require('./tripCalculations');
const settings = require('./settings');
const { getTripCorporationKm } = require('./corporationKm');
const {
  buildSalaryCalculationRows,
  buildSalaryTripRows,
  manualKmRows,
  formatKm,
  fmtMoney,
  fmtDate,
  formatMonth,
} = require('./pdfGenerator');

const KEY_VALUE_HEADER = ['Item', 'Value'];

function csvCell(value) {
  const text = value == null ? '' : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

// Sections are joined with a blank line. UTF-8 BOM and CRLF match the browser-side CSV downloads.
function sectionsToCsv(sections) {
  const lines = [];
  sections.forEach((section) => {
    if (section.title) lines.push([section.title]);
    if (section.header) lines.push(section.header);
    section.rows.forEach((row) => lines.push(row));
    lines.push([]);
  });
  return `\uFEFF${lines.map((cells) => cells.map(csvCell).join(',')).join('\r\n')}\r\n`;
}

function buildTripSettlementSections(trip, nextTrip = null, driverKmRate = null) {
  const advances = trip.driverAdvances || [];
  const dieselEntries = trip.dieselEntries || [];
  const rtoEntries = trip.rtoEntries || [];
  const otherExpenses = trip.otherExpenses || [];
  const salaryDriverKm = trip.corporationKm ?? getTripCorporationKm(trip, settings.getRouteKmTable());
  const odometerKm = trip.status === 'closed' && trip.settlement?.totalKm != null
    ? trip.settlement.totalKm
    : calculateTripKm(trip, nextTrip);

  const totalAdvance = advances.reduce((sum, a) => sum + Number(a.amount || 0), 0);
  const dieselCardTotal = dieselEntries
    .filter((entry) => entry.paymentMethod !== 'cash')
    .reduce((sum, entry) => sum + Number(entry.amount || 0), 0);
  const dieselCashTotal = dieselEntries
    .filter((entry) => entry.paymentMethod === 'cash')
    .reduce((sum, entry) => sum + Number(entry.amount || 0), 0);
  const totalDiesel = dieselEntries.reduce((sum, entry) => sum + Number(entry.amount || 0), 0);
  const loadingExpenseTotal = Number(trip.loadingExpense || 0);
  const turnExpenseTotal = Number(trip.turnExpense || 0);
  const parkingExpenseTotal = Number(trip.parkingExpense || 0);
  const unloadingExpenseTotal = Number(trip.unloadingExpense || 0);
  const rtoExpenseTotal = rtoEntries.reduce((sum, entry) => sum + Number(entry.amount || 0), 0);
  const otherExpenseTotal = otherExpenses.reduce((sum, entry) => sum + Number(entry.amount || 0), 0);
  const totalExpenses = dieselCashTotal + loadingExpenseTotal + turnExpenseTotal + parkingExpenseTotal + unloadingExpenseTotal + rtoExpenseTotal + otherExpenseTotal;
  const balance = totalAdvance - totalExpenses;

  return [
    {
      title: 'Trip Details',
      header: KEY_VALUE_HEADER,
      rows: [
        ['Customer', trip.customer?.companyName || '-'],
        ['Vehicle Number', trip.vehicle?.vehicleNumber || '-'],
        ['Loading Location', `${trip.loadingLocation || '-'} (${fmtDate(trip.loadingDate)})`],
        ['Unloading Location', `${trip.unloadingLocation || '-'} (${fmtDate(trip.unloadingDate)})`],
        ...(trip.isDiverted ? [['Divert Location', `${trip.divertUnloadingLocation ? `${trip.divertUnloadingLocation} (Divert)` : '-'} (${fmtDate(trip.divertDate)})`]] : []),
        ['Trip Status', trip.status || '-'],
      ],
    },
    {
      title: 'Odometer & Mileage',
      header: KEY_VALUE_HEADER,
      rows: [
        ['Odometer KM', formatKm(odometerKm)],
        ['Mileage', trip.settlement?.mileageKmPerLitre == null ? 'NA' : `${fmtMoney(trip.settlement.mileageKmPerLitre)} km/L`],
        ['Diesel for Trip', trip.settlement?.totalDieselLitres == null ? 'NA' : `${fmtMoney(trip.settlement.totalDieselLitres)} L`],
        ...(driverKmRate != null ? [['Driver KM', formatKm(salaryDriverKm)]] : []),
        ...manualKmRows(trip).map(([label, value, legText]) => [`${label} (${legText})`, value]),
      ],
    },
    {
      title: 'Driver Advance Details',
      header: ['Date', 'Advance'],
      rows: [
        ...(advances.length ? advances.map((a) => [fmtDate(a.date), `Rs ${fmtMoney(a.amount)}`]) : [['-', 'No advances added']]),
        ['Total', `Rs ${fmtMoney(totalAdvance)}`],
      ],
    },
    {
      title: 'Diesel Filled Details',
      header: ['Date', 'Purchase Type', 'Odometer KM', 'Litres', 'Tank Fill', 'Amount'],
      rows: [
        ...(dieselEntries.length ? dieselEntries.map((d) => [
          fmtDate(d.filledAt),
          d.paymentMethod === 'cash' ? 'Cash' : 'Diesel Card',
          d.odometerKm != null ? `${fmtMoney(d.odometerKm)} km` : '-',
          d.volumeLitres != null ? `${fmtMoney(d.volumeLitres)} L` : '-',
          d.loadingPointTankFill ? 'Yes' : 'No',
          `Rs ${fmtMoney(d.amount)}`,
        ]) : [['-', 'No diesel entries', '-', '-', '-', '-']]),
        ['Diesel Card', '', '', '', '', `Rs ${fmtMoney(dieselCardTotal)}`],
        ['Cash', '', '', '', '', `Rs ${fmtMoney(dieselCashTotal)}`],
        ['Total', '', '', '', '', `Rs ${fmtMoney(totalDiesel)}`],
      ],
    },
    {
      title: 'Expenses',
      header: ['Item', 'Date', 'Amount'],
      rows: [
        ['Cash Diesel', '-', `Rs ${fmtMoney(dieselCashTotal)}`],
        ['Cleaner Loading', fmtDate(trip.loadingDate), `Rs ${fmtMoney(loadingExpenseTotal)}`],
        ['Turn', fmtDate(trip.loadingDate), `Rs ${fmtMoney(turnExpenseTotal)}`],
        ['Parking', fmtDate(trip.loadingDate), `Rs ${fmtMoney(parkingExpenseTotal)}`],
        ...(unloadingExpenseTotal > 0 ? [['Unloading', fmtDate(trip.unloadingDate), `Rs ${fmtMoney(unloadingExpenseTotal)}`]] : []),
        ...rtoEntries.map((entry) => ['RTO', fmtDate(entry.date), `Rs ${fmtMoney(entry.amount)}`]),
        ...otherExpenses.map((entry) => [entry.description || 'Other', fmtDate(entry.date), `Rs ${fmtMoney(entry.amount)}`]),
        ['Total Expenses', '', `Rs ${fmtMoney(totalExpenses)}`],
      ],
    },
    {
      title: 'Balance',
      header: KEY_VALUE_HEADER,
      rows: [
        ['Trip Advance', `Rs ${fmtMoney(totalAdvance)}`],
        ['Total Expenses', `Rs ${fmtMoney(totalExpenses)}`],
        ['Trip Balance (Advance - Expenses)', `Rs ${fmtMoney(balance)}`],
      ],
    },
  ];
}

function buildTripSettlementCsv(trip, nextTrip = null, driverKmRate = null) {
  return sectionsToCsv(buildTripSettlementSections(trip, nextTrip, driverKmRate));
}

// Same layout as buildDriverMonthlySummaryPdf: the salary sheet first, then one settlement per trip.
function buildDriverMonthlySummaryCsv({ driver, vehicle, customer, summary, which = 'regular' }) {
  const temporaryDriver = summary.temporaryDriver;
  const isTemporary = which === 'temporary' && temporaryDriver;
  const sheetSummary = isTemporary ? temporaryDriver : summary;
  const trips = sheetSummary.trips || [];
  const basicSalaryLabel = isTemporary
    ? `Basic Salary Payable (Days covered: ${temporaryDriver.days || 0})`
    : `Basic Salary Payable (Payable days: ${summary.payableDays || 0}, Leaves taken: ${summary.unpaidLeaveDays || 0})`;
  const salarySummary = isTemporary ? temporaryDriver : summary;
  const driverName = isTemporary
    ? `Temporary Driver: ${temporaryDriver.name || '-'}`
    : `Driver: ${driver?.name || driver?.username || '-'}`;

  const sections = [
    {
      title: isTemporary ? 'Temporary Driver Salary Calculation' : 'Monthly Salary Calculation',
      header: KEY_VALUE_HEADER,
      rows: [
        ['Customer', customer?.companyName || '-'],
        ['Driver', driverName],
        ['Vehicle', vehicle?.vehicleNumber || '-'],
        ['Month', formatMonth(summary.month)],
        ['Closed trips', trips.length],
      ],
    },
    {
      title: 'Closed Trips & Amounts',
      header: ['Trip', 'Route', 'Unloading Date', 'Divert To', 'Diesel(Trip)', 'Odometer KM', 'Odo Mileage', 'Trip KM', 'Trip Mileage', 'Diesel L', 'Tank Fill', 'Diesel Amt', 'Advance', 'Expense', 'Balance'],
      rows: buildSalaryTripRows(trips).map((row) => row.map((cell) => (cell === true ? 'Yes' : cell === false || cell == null ? (cell === false ? 'No' : '-') : cell))),
    },
    {
      title: 'Salary Calculation',
      header: KEY_VALUE_HEADER,
      rows: buildSalaryCalculationRows(salarySummary, basicSalaryLabel),
    },
  ];

  trips.forEach((trip, index) => {
    const tripWithContext = { ...trip, customer, vehicle, driverKmRate: sheetSummary.kmCharges };
    sections.push({ title: `Single Trip ${index + 1} of ${trips.length}`, header: null, rows: [] });
    buildTripSettlementSections(tripWithContext, null, sheetSummary.kmCharges).forEach((section) => sections.push(section));
  });

  return sectionsToCsv(sections);
}

module.exports = {
  csvCell,
  sectionsToCsv,
  buildTripSettlementCsv,
  buildDriverMonthlySummaryCsv,
};
