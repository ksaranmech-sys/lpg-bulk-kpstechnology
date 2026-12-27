// Monthly Income endpoint: a customer's trips for one month with the applicable tax / Diesel / Amount split,
// grouped by corporation. Admin-only (super_admin or the customer's own admin).
const Trip = require('../models/Trip');
const Customer = require('../models/Customer');
const Vehicle = require('../models/Vehicle');
const { loadCustomerRouteKmRows } = require('../utils/customerRouteKm');
const settings = require('../utils/settings');
const dieselPrices = require('../utils/dieselPrices');
const { CLOSED_TRIP_EDIT_ERROR, isClosedTripEditable } = require('../utils/tripEditPolicy');
const { loadTollChargeUploadsForCustomerMonths } = require('./tollChargeCalculationController');
const {
  validateIncomeMonth,
  defaultIncomeMonth,
  buildMonthlyIncome,
  loadTripsForMonth,
  previousMonthKey,
} = require('../utils/monthlyIncome');
const {
  getTollStatementMonths,
  buildTollChargesByTripId,
} = require('../utils/monthlyIncomeTolls');
const { buildMonthlyIncomePdf } = require('../utils/monthlyIncomePdf');
const { buildMonthlyIncomeXlsx } = require('../utils/monthlyIncomeXlsx');
const { monthlyIncomeFileName } = require('../utils/monthlyIncomeLayout');

// Loads the customer and the month's income report. Returns null when the customer does not exist.
async function loadCustomerMonthlyIncome(customerId, month) {
  const [customer, trips, customerRouteKm] = await Promise.all([
    Customer.findById(customerId).lean(),
    loadTripsForMonth(customerId, month),
    loadCustomerRouteKmRows(customerId, `${month}-01`),
  ]);
  if (!customer) return null;
  const vehicleIds = [...new Set(trips.filter((trip) => trip.turnDate).map((trip) => String(trip.vehicle?._id || '')))]
    .filter(Boolean);
  let tollChargesByTripId = new Map();
  if (vehicleIds.length) {
    const allVehicleTrips = await Trip.find({ customer: customerId, vehicle: { $in: vehicleIds } })
      .populate('vehicle', 'vehicleNumber')
      .lean();
    const statementMonths = getTollStatementMonths(trips);
    const tollUploads = statementMonths.length
      ? await loadTollChargeUploadsForCustomerMonths(customerId, statementMonths)
      : [];
    tollChargesByTripId = buildTollChargesByTripId(trips, allVehicleTrips, tollUploads);
  }
  const shortageRatePerKg = settings.getShortageRates()[0]?.amountPerKg ?? null;
  // The customer's uploaded Rate KM table is the only source; customers without an upload get no route KM.
  const income = buildMonthlyIncome(trips, month, customerRouteKm || [], {
    shortageRatePerKg,
    tollChargesByTripId,
    customer,
  });
  return { customer, income };
}

// GET /api/v1/customers/:customerId/income?month=YYYY-MM
async function getCustomerMonthlyIncome(req, res) {
  const { customerId } = req.params;
  const month = req.query.month || defaultIncomeMonth();
  const monthError = validateIncomeMonth(month);
  if (monthError) return res.status(400).json({ error: monthError });

  const report = await loadCustomerMonthlyIncome(customerId, month);
  if (!report) return res.status(404).json({ error: 'Customer not found' });
  res.json(report.income);
}

// GET /api/v1/customers/:customerId/income/pdf?month=YYYY-MM: the same report as an A4 landscape PDF.
async function downloadCustomerMonthlyIncomePdf(req, res) {
  const { customerId } = req.params;
  const month = req.query.month || defaultIncomeMonth();
  const monthError = validateIncomeMonth(month);
  if (monthError) return res.status(400).json({ error: monthError });

  const report = await loadCustomerMonthlyIncome(customerId, month);
  if (!report) return res.status(404).json({ error: 'Customer not found' });
  const pdf = await buildMonthlyIncomePdf(report.income, report.customer);
  res.set({
    'Content-Type': 'application/pdf',
    'Content-Disposition': `attachment; filename="${monthlyIncomeFileName(month, 'pdf')}"`,
    'Content-Length': pdf.length,
  });
  res.send(pdf);
}

// GET /api/v1/customers/:customerId/income/xlsx?month=YYYY-MM: the same report as the PDF, as an Excel workbook.
async function downloadCustomerMonthlyIncomeXlsx(req, res) {
  const { customerId } = req.params;
  const month = req.query.month || defaultIncomeMonth();
  const monthError = validateIncomeMonth(month);
  if (monthError) return res.status(400).json({ error: monthError });

  const report = await loadCustomerMonthlyIncome(customerId, month);
  if (!report) return res.status(404).json({ error: 'Customer not found' });
  const xlsx = Buffer.from(await buildMonthlyIncomeXlsx(report.income));
  res.set({
    'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'Content-Disposition': `attachment; filename="${monthlyIncomeFileName(month, 'xlsx')}"`,
    'Content-Length': xlsx.length,
  });
  res.send(xlsx);
}

// PATCH /api/v1/customers/:customerId/income/:tripId
async function updateCustomerMonthlyIncomeRow(req, res) {
  const { customerId, tripId } = req.params;
  const {
    leg,
    loadingWeightTons,
    incomeKmOverride,
    incomeRateOverride,
    tdsOverride,
    shortageOverride,
    recoveryExtra,
  } = req.body;
  const trip = await Trip.findOne({ _id: tripId, customer: customerId });
  if (!trip) return res.status(404).json({ error: 'Trip not found' });
  if (!isClosedTripEditable(trip)) return res.status(403).json({ error: CLOSED_TRIP_EDIT_ERROR });
  if (leg === 'divert' && !(trip.isDiverted && trip.divertUnloadingLocation && trip.divertDate)) {
    return res.status(400).json({ error: 'Divert income adjustments require a diverted trip' });
  }

  if (loadingWeightTons !== undefined) trip.loadingWeightTons = Number(loadingWeightTons);
  if ([incomeKmOverride, incomeRateOverride, tdsOverride, shortageOverride, recoveryExtra].some((value) => value !== undefined)) {
    let adjustment = trip.incomeAdjustments.find((entry) => entry.leg === leg);
    if (!adjustment) {
      trip.incomeAdjustments.push({ leg });
      adjustment = trip.incomeAdjustments.find((entry) => entry.leg === leg);
    }
    if (incomeKmOverride !== undefined) {
      adjustment.incomeKmOverride = incomeKmOverride == null ? null : Number(incomeKmOverride);
    }
    if (incomeRateOverride !== undefined) {
      adjustment.incomeRateOverride = incomeRateOverride == null ? null : Number(incomeRateOverride);
    }
    if (tdsOverride !== undefined) {
      adjustment.tdsOverride = tdsOverride == null ? null : Number(tdsOverride);
    }
    if (shortageOverride !== undefined) {
      adjustment.shortageOverride = shortageOverride == null ? null : Number(shortageOverride);
    }
    if (recoveryExtra !== undefined) adjustment.recoveryExtra = Number(recoveryExtra);
  }

  await trip.save();
  res.json({ success: true });
}

function monthKeysBetween(from, to) {
  const keys = [];
  let [year, month] = from.split('-').map(Number);
  const [lastYear, lastMonth] = to.split('-').map(Number);
  while (year < lastYear || (year === lastYear && month <= lastMonth)) {
    keys.push(`${year}-${String(month).padStart(2, '0')}`);
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return keys;
}

// GET /api/v1/vehicles/:vehicleId/income-km
// Monthly KM for one vehicle, from the same income calculation as the Monthly Income report (billing month,
// cut-off, divert legs and the Rate KM table of each month). Returns contiguous months from the first trip month
// (one month earlier, to cover cut-off shifts) through the current month.
async function getVehicleMonthlyIncomeKm(req, res) {
  const vehicle = await Vehicle.findById(req.params.vehicleId).select('customer').lean();
  if (!vehicle) return res.status(404).json({ error: 'Vehicle not found' });
  const trips = await Trip.find({
    customer: vehicle.customer,
    vehicle: vehicle._id,
    $or: [{ unloadingDate: { $ne: null } }, { divertDate: { $ne: null } }],
  })
    .populate('vehicle', 'vehicleNumber corporation')
    .lean();

  const currentMonth = dieselPrices.currentMonthKey();
  const legDates = trips.flatMap((trip) => [trip.unloadingDate, trip.divertDate])
    .filter(Boolean)
    .map((date) => new Date(date).getTime());
  const firstMonth = legDates.length
    ? previousMonthKey(dieselPrices.istDayKey(new Date(Math.min(...legDates))).slice(0, 7))
    : currentMonth;

  const months = await Promise.all(monthKeysBetween(firstMonth, currentMonth).map(async (monthKey) => {
    const routeKmRows = await loadCustomerRouteKmRows(vehicle.customer, `${monthKey}-01`);
    const income = buildMonthlyIncome(trips, monthKey, routeKmRows || []);
    const rows = income.groups.flatMap((group) => group.periods.flatMap((period) => period.states.flatMap((state) => state.rows)));
    const km = rows.reduce((sum, row) => sum + (Number.isFinite(row.incomeKm) ? row.incomeKm : 0), 0);
    const tripCount = new Set(rows.map((row) => row.tripId)).size;
    return { monthKey, km, tripCount };
  }));
  res.json({ months });
}

module.exports = {
  getCustomerMonthlyIncome,
  downloadCustomerMonthlyIncomePdf,
  downloadCustomerMonthlyIncomeXlsx,
  updateCustomerMonthlyIncomeRow,
  getVehicleMonthlyIncomeKm,
};
