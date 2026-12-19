// Monthly Income endpoint: a customer's trips for one month with the applicable tax / Diesel / Amount split,
// grouped by corporation. Admin-only (super_admin or the customer's own admin).
const metaRoutes = require('../routes/metaRoutes');
const Trip = require('../models/Trip');
const Customer = require('../models/Customer');
const { loadCustomerRouteKmRows } = require('../utils/customerRouteKm');
const settings = require('../utils/settings');
const { CLOSED_TRIP_EDIT_ERROR, isClosedTripEditable } = require('../utils/tripEditPolicy');
const { loadTollChargeUploadsForCustomerMonths } = require('./tollChargeCalculationController');
const {
  validateIncomeMonth,
  defaultIncomeMonth,
  buildMonthlyIncome,
  loadTripsForMonth,
} = require('../utils/monthlyIncome');
const {
  getTollStatementMonths,
  buildTollChargesByTripId,
} = require('../utils/monthlyIncomeTolls');

// GET /api/v1/customers/:customerId/income?month=YYYY-MM
async function getCustomerMonthlyIncome(req, res) {
  const { customerId } = req.params;
  const month = req.query.month || defaultIncomeMonth();
  const monthError = validateIncomeMonth(month);
  if (monthError) return res.status(400).json({ error: monthError });

  const [customer, trips, customerRouteKm] = await Promise.all([
    Customer.findById(customerId).lean(),
    loadTripsForMonth(customerId, month),
    loadCustomerRouteKmRows(customerId),
  ]);
  if (!customer) return res.status(404).json({ error: 'Customer not found' });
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
  // The customer's uploaded Rate KM table is the master; the global table is the fallback.
  res.json(buildMonthlyIncome(trips, month, customerRouteKm || metaRoutes.loadRouteKmTable(), {
    shortageRatePerKg,
    tollChargesByTripId,
    customer,
  }));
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

module.exports = { getCustomerMonthlyIncome, updateCustomerMonthlyIncomeRow };
