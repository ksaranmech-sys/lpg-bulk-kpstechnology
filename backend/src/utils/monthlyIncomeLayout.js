// Content of the Monthly Income report, shared by the PDF and CSV downloads so both carry the same details.
// The layout is an ordered list of blocks: heading, note, table (state rows) and totals.
const money = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const weight = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });
const dateFormat = new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });

const formatMoney = (value) => (Number.isFinite(value) ? money.format(value) : 'NA');
const formatOptionalMoney = (value) => (Number.isFinite(value) ? money.format(value) : '-');
const formatDate = (value) => (value ? dateFormat.format(new Date(value)) : '-');
const formatWeight = (value) => (Number.isFinite(value) ? `${weight.format(value)} t` : '-');
const formatPercent = (rate) => `${Number((rate * 100).toFixed(2))}%`;

// Number of leading columns that a totals row label spans (S.No .. Rate used). Values start after them.
const TOTALS_LABEL_SPAN = 9;

// "2026-12" -> "December 2026" (matches the on-screen month label).
function formatMonthText(month) {
  const [year, monthNumber] = String(month).split('-').map(Number);
  const name = new Date(Date.UTC(year, monthNumber - 1, 1)).toLocaleString('en-GB', { month: 'long', timeZone: 'UTC' });
  return `${name} ${year}`;
}

// File name used for the download: "Monthly-Income_December-2026.pdf" / ".csv".
function monthlyIncomeFileName(month, extension) {
  return `Monthly-Income_${formatMonthText(month).replace(/\s+/g, '-')}.${extension}`;
}

// Column weights are scaled to the printable width by the renderer.
function buildColumns(taxLabel) {
  return [
    { label: 'S.No', weight: 3, align: 'right', value: (row) => String(row.sNo) },
    { label: 'Vehicle Number', weight: 7, value: (row) => `${row.vehicleNumber || '-'}${row.status && row.status !== 'closed' ? ` (${row.status === 'open' ? 'Open' : 'Closing'})` : ''}` },
    { label: 'Loading location', weight: 8, value: (row) => row.loadingLocation || '-' },
    { label: 'Unloading location', weight: 9, value: (row) => `${row.unloadingLocation || '-'}${row.leg === 'divert' ? ' (Divert)' : ''}` },
    { label: 'Loading date', weight: 6.5, value: (row) => formatDate(row.loadingDate) },
    { label: 'Load weight', weight: 5, align: 'right', value: (row) => formatWeight(row.loadingWeightTons) },
    { label: 'Unloading date', weight: 6.5, value: (row) => formatDate(row.unloadingDate) },
    { label: 'KM for income', weight: 5, align: 'right', value: (row) => formatOptionalMoney(row.incomeKm) },
    { label: 'Rate used', weight: 5, align: 'right', value: (row) => formatOptionalMoney(row.incomeRate) },
    { label: 'Trip Income', weight: 7, align: 'right', value: (row) => formatMoney(row.tripIncome) },
    { label: 'Shortage', weight: 6, align: 'right', value: (row) => formatOptionalMoney(row.shortage) },
    { label: 'Recovery', weight: 5.5, align: 'right', value: (row) => formatMoney(row.recoveryExtra ?? 0) },
    { label: taxLabel, weight: 6, align: 'right', value: (row) => formatMoney(row.tds) },
    { label: 'Diesel', weight: 6.5, align: 'right', value: (row) => formatMoney(row.diesel) },
    { label: 'Amount', weight: 7, align: 'right', value: (row) => formatMoney(row.amount) },
    { label: 'Toll (Document)', weight: 6, align: 'right', value: (row) => formatOptionalMoney(row.tollFromDocument) },
  ];
}

// Totals values in column order after the label span: trip income, shortage, recovery, tax, diesel, amount, toll.
function totalsValues(totals) {
  return [
    formatMoney(totals.tripIncome),
    formatOptionalMoney(totals.shortage),
    formatMoney(totals.recoveryExtra ?? 0),
    formatMoney(totals.tds),
    formatMoney(totals.diesel),
    formatMoney(totals.amount),
    Number.isFinite(totals.tollFromDocument) ? formatMoney(totals.tollFromDocument) : '-',
  ];
}

const pricedText = (totals) => `${totals.pricedTrips} of ${totals.trips} unloadings priced`;
const countText = (count) => `${count} unloading${count === 1 ? '' : 's'}`;

function buildMonthlyIncomeLayout(income, customer) {
  const taxLabel = income.taxLabel || 'TDS';
  const columns = buildColumns(taxLabel);
  const monthLabel = formatMonthText(income.month);
  const taxRate = income.taxType === 'igst' ? income.rates?.igst : income.rates?.tds;
  const transporter = customer?.companyName || '';
  const meta = [
    `${taxLabel} ${formatPercent(taxRate || 0)}`,
    `Diesel ${formatPercent(income.rates?.diesel ?? 0)}`,
    `Amount ${formatPercent(income.rates?.amount ?? 0)}`,
    `Printed on ${dateFormat.format(new Date())}`,
  ].filter(Boolean).join('  |  ');

  const blocks = [];
  if (income.groups.length === 0) {
    blocks.push({ kind: 'note', size: 10, text: 'No unloadings in this month.' });
  }
  income.groups.forEach((group) => {
    const cutoff = group.cutoffDay > 0 ? `cut-off: up to the ${group.cutoffDay}th of the next month` : 'cut-off: calendar month';
    const billing = group.halfMonth ? 'billed per half month' : 'billed once a month';
    blocks.push({ kind: 'heading', level: 'corporation', text: `${group.vehicleCorporation} - ${countText(group.totals.trips)} - ${billing} - ${cutoff}` });

    group.periods.forEach((period) => {
      blocks.push({ kind: 'heading', level: 'period', text: `${group.vehicleCorporation} - ${period.label} ${monthLabel}` });
      if (period.states.length === 0) {
        blocks.push({ kind: 'note', text: 'No unloadings in this period.' });
        return;
      }
      period.states.forEach((state) => {
        blocks.push({ kind: 'heading', level: 'state', text: `${state.state} - ${countText(state.totals.trips)}` });
        blocks.push({ kind: 'table', rows: state.rows.map((row) => columns.map((column) => column.value(row))) });
        blocks.push({ kind: 'totals', label: `Total ${state.corporation || state.state}`, sub: pricedText(state.totals), values: totalsValues(state.totals) });
      });
      if (period.states.length > 1) {
        blocks.push({ kind: 'totals', label: `Total ${group.vehicleCorporation} - ${period.label} ${monthLabel}`, sub: pricedText(period.totals), values: totalsValues(period.totals) });
      }
    });

    if (group.periods.length > 1) {
      blocks.push({ kind: 'totals', label: `Total ${group.vehicleCorporation} - ${monthLabel}`, sub: pricedText(group.totals), values: totalsValues(group.totals) });
    }
  });

  if (income.groups.length > 1) {
    blocks.push({ kind: 'totals', label: `Grand total - ${monthLabel}`, sub: pricedText(income.totals), values: totalsValues(income.totals) });
  }

  const title = `${transporter ? `${transporter} - ` : ''}Monthly Income - ${monthLabel}`;
  return { title, meta, columns, blocks };
}

module.exports = {
  TOTALS_LABEL_SPAN,
  buildMonthlyIncomeLayout,
  monthlyIncomeFileName,
  formatMonthText,
};
