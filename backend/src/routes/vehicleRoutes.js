const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/vehicleController');
const tripCtrl = require('../controllers/tripController');
const incomeCtrl = require('../controllers/incomeController');
const { requireAuth, scopeToVehicle, denyMaintenanceManager } = require('../middleware/auth');
const { upload } = require('../middleware/upload');
const { rules } = require('../middleware/validate');
const Vehicle = require('../models/Vehicle');

router.use(requireAuth);

const vehicleScope = scopeToVehicle(async (vehicleId) => {
  const v = await Vehicle.findById(vehicleId);
  if (!v) throw Object.assign(new Error('Vehicle not found'), { status: 404 });
  return { customerId: v.customer };
});

router.get('/', ctrl.listVehicles);
router.get('/:vehicleId', vehicleScope, ctrl.getVehicle);
router.patch('/:vehicleId', denyMaintenanceManager, vehicleScope, ctrl.updateVehicle);
router.patch('/:vehicleId/tyres', denyMaintenanceManager, vehicleScope, rules.updateVehicleTyres, ctrl.updateVehicleTyres);
router.patch('/:vehicleId/maintenance', vehicleScope, rules.updateVehicleMaintenance, ctrl.updateVehicleMaintenance);
router.patch('/:vehicleId/warranties', denyMaintenanceManager, vehicleScope, rules.updateVehicleWarranties, ctrl.updateVehicleWarranties);
router.delete('/:vehicleId', denyMaintenanceManager, vehicleScope, ctrl.deleteVehicle);
router.patch('/:vehicleId/document-reminders', vehicleScope, ctrl.updateVehicleReminderDates);
router.get('/:vehicleId/history', denyMaintenanceManager, vehicleScope, ctrl.listVehicleHistory);
router.post('/:vehicleId/reminders/send', vehicleScope, ctrl.sendVehicleReminder);

// Trips nested under vehicle
router.post('/:vehicleId/trips', denyMaintenanceManager, vehicleScope, rules.createTrip, tripCtrl.createTrip);
router.get('/:vehicleId/trips', vehicleScope, tripCtrl.listTripsForVehicle);
router.get('/:vehicleId/income-km', denyMaintenanceManager, vehicleScope, incomeCtrl.getVehicleMonthlyIncomeKm);

module.exports = router;
