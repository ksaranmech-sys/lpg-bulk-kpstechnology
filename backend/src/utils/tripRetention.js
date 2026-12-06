const Trip = require('../models/Trip');
const Leave = require('../models/Leave');
const VehicleExpense = require('../models/VehicleExpense');
const VehicleHistory = require('../models/VehicleHistory');
const DieselVerification = require('../models/DieselVerification');
const AdvanceVerification = require('../models/AdvanceVerification');
const TollChargeCalculation = require('../models/TollChargeCalculation');
const { TRIP_STATUS } = require('../config/constants');
const verificationArchive = require('./verificationArchive');

function getYearsAgo(now, years) {
  const cutoff = new Date(now);
  cutoff.setUTCFullYear(cutoff.getUTCFullYear() - years);
  return cutoff;
}

function getTripRetentionCutoff(now = new Date()) {
  return getYearsAgo(now, 1);
}

async function removeExpiredClosedTrips(now = new Date()) {
  const cutoff = getTripRetentionCutoff(now);
  const result = await Trip.deleteMany({
    status: TRIP_STATUS.CLOSED,
    $or: [
      { loadingDate: { $lt: cutoff } },
      { loadingDate: null, createdAt: { $lt: cutoff } },
    ],
  });
  return result.deletedCount || 0;
}

function getMonthCutoff(cutoff) {
  return `${cutoff.getUTCFullYear()}-${String(cutoff.getUTCMonth() + 1).padStart(2, '0')}`;
}

async function removeExpiredFleetData(now = new Date()) {
  const oneYearCutoff = getTripRetentionCutoff(now);
  const twentyYearCutoff = getYearsAgo(now, 20);
  const oldStatementMonth = getMonthCutoff(oneYearCutoff);
  let canRemoveVerificationSources = true;

  try {
    await verificationArchive.archiveCompletedVerificationMonths(now);
  } catch (error) {
    canRemoveVerificationSources = false;
    console.error(
      '[retention] Verification archives could not be saved; preserving trip and statement records for retry.',
      error
    );
  }

  const [
    trips,
    dieselVerifications,
    advanceVerifications,
    tollVerifications,
    leaves,
    vehicleExpenses,
    vehicleHistory,
  ] = await Promise.all([
    canRemoveVerificationSources ? removeExpiredClosedTrips(now) : Promise.resolve(0),
    canRemoveVerificationSources
      ? DieselVerification.deleteMany({ month: { $lt: oldStatementMonth } })
      : Promise.resolve({ deletedCount: 0 }),
    canRemoveVerificationSources
      ? AdvanceVerification.deleteMany({ month: { $lt: oldStatementMonth } })
      : Promise.resolve({ deletedCount: 0 }),
    canRemoveVerificationSources
      ? TollChargeCalculation.deleteMany({ month: { $lt: oldStatementMonth } })
      : Promise.resolve({ deletedCount: 0 }),
    Leave.deleteMany({ endDate: { $lt: twentyYearCutoff } }),
    VehicleExpense.deleteMany({ date: { $lt: twentyYearCutoff } }),
    VehicleHistory.deleteMany({ eventDate: { $lt: twentyYearCutoff } }),
  ]);

  return {
    trips,
    dieselVerifications: dieselVerifications.deletedCount || 0,
    advanceVerifications: advanceVerifications.deletedCount || 0,
    tollVerifications: tollVerifications.deletedCount || 0,
    leaves: leaves.deletedCount || 0,
    vehicleExpenses: vehicleExpenses.deletedCount || 0,
    vehicleHistory: vehicleHistory.deletedCount || 0,
  };
}

let retentionTimer;
const RETENTION_INTERVAL_MS = 24 * 60 * 60 * 1000;

function startRetentionScheduler() {
  if (retentionTimer) return;
  retentionTimer = setInterval(async () => {
    try {
      const removed = await removeExpiredFleetData();
      const total = Object.values(removed).reduce((sum, count) => sum + count, 0);
      if (total > 0) console.log('[retention] Scheduled cleanup removed records:', removed);
    } catch (error) {
      console.error('[retention] Scheduled cleanup failed:', error);
    }
  }, RETENTION_INTERVAL_MS);
  if (typeof retentionTimer.unref === 'function') retentionTimer.unref();
}

module.exports = {
  getTripRetentionCutoff,
  removeExpiredClosedTrips,
  removeExpiredFleetData,
  startRetentionScheduler,
};
