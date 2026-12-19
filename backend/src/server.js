const config = require('./config/env');
const app = require('./app');
const connectDB = require('./config/db');
const { removeExpiredFleetData, startRetentionScheduler } = require('./utils/tripRetention');
const { ensureSeed } = require('./utils/seed');
const { initSettings } = require('./utils/settings');
const { loadAppliedRevisions } = require('./utils/rateRevisions');
const { loadCustomerRouteKmCache } = require('./utils/customerRouteKm');
const { startDieselPriceScheduler } = require('./utils/dieselPrices');

// Runs after every successful DB (re)connect.
async function onConnected() {
  await initSettings();
  await loadAppliedRevisions();
  await loadCustomerRouteKmCache();
  if (config.autoSeed) await ensureSeed();
  const removed = await removeExpiredFleetData();
  if (Object.values(removed).some((count) => count > 0)) {
    console.log('[retention] Startup cleanup removed records:', removed);
  }
  startRetentionScheduler();
  // Fire-and-forget: records today's city diesel prices and recalculates monthly averages if
  // stale, then daily.
  startDieselPriceScheduler();
}

(async () => {
  try {
    await connectDB({ onConnected });
    app.listen(config.port, () => {
      console.log(`[server] KPS Fleet API listening on port ${config.port}`);
    });
  } catch (err) {
    console.error('[server] Failed to start:', err);
    process.exit(1);
  }
})();
