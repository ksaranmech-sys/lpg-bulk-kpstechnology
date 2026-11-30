// Monthly Income endpoint: a customer's trips for one month with TDS / Diesel / Amount split,
// grouped by corporation. Admin-only (super_admin or the customer's own admin).
const metaRoutes = require('../routes/metaRoutes');
const Trip = require('../models/Trip');
const settings = require('../utils/settings');
const {
  validateIncomeMonth,
  defaultIncomeMonth,
  buildMonthlyIncome,
  loadTripsForMonth,
} = require('../utils/monthlyIncome');

// GET /api/v1/customers/:customerId/income?month=YYYY-MM
async function getCustomerMonthlyIncome(req, res) {
  const { customerId } = req.params;
  const month = req.query.month || defaultIncomeMonth();
  const monthError = validateIncomeMonth(month);
  if (monthError) return res.status(400).json({ error: monthError });

  const trips = await loadTripsForMonth(customerId, month);
  const shortageRatePerKg = settings.getShortageRates()[0]?.amountPerKg ?? null;
  res.json(buildMonthlyIncome(trips, month, metaRoutes.loadRouteKmTable(), { shortageRatePerKg }));
}

// PATCH /api/v1/customers/:customerId/income/:tripId
async function updateCustomerMonthlyIncomeRow(req, res) {
  const { customerId, tripId } = req.params;
  const { leg, loadingWeightTons, shortageOverride, recoveryExtra } = req.body;
  const trip = await Trip.findOne({ _id: tripId, customer: customerId });
  if (!trip) return res.status(404).json({ error: 'Trip not found' });
  if (leg === 'divert' && !(trip.isDiverted && trip.divertUnloadingLocation && trip.divertDate)) {
    return res.status(400).json({ error: 'Divert income adjustments require a diverted trip' });
  }

  if (loadingWeightTons !== undefined) trip.loadingWeightTons = Number(loadingWeightTons);
  if (shortageOverride !== undefined || recoveryExtra !== undefined) {
    let adjustment = trip.incomeAdjustments.find((entry) => entry.leg === leg);
    if (!adjustment) {
      trip.incomeAdjustments.push({ leg });
      adjustment = trip.incomeAdjustments.find((entry) => entry.leg === leg);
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
