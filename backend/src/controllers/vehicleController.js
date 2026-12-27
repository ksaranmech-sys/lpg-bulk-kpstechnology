const Vehicle = require('../models/Vehicle');
const Customer = require('../models/Customer');
const User = require('../models/User');
const Trip = require('../models/Trip');
const VehicleExpense = require('../models/VehicleExpense');
const Leave = require('../models/Leave');
const DieselVerification = require('../models/DieselVerification');
const AdvanceVerification = require('../models/AdvanceVerification');
const TollChargeCalculation = require('../models/TollChargeCalculation');
const VehicleHistory = require('../models/VehicleHistory');
const { ROLES, VEHICLE_CORPORATIONS } = require('../config/constants');
const { sendVehicleReminderEmail } = require('../utils/mailer');
const { pickCurrentDriver } = require('../utils/driverAssignment');
const { withTyreExpenseNumbers } = require('../utils/vehicleTyres');
const { latestOdometerFromTrips } = require('../utils/latestOdometer');
const { captureVehicleSnapshot, saveVehicleWithHistory } = require('../utils/vehicleHistory');

const REMINDER_DEFINITIONS = {
  qTax: { label: 'QTax', reminderDays: 0 },
  fitness: { label: 'Fitness', reminderDays: 15 },
  permitOneYear: { label: '1 year permit', reminderDays: 15 },
  permitFiveYear: { label: '5 year permit', reminderDays: 15 },
  purging: { label: 'Purging', reminderDays: 15 },
  explosive: { label: 'Explosive', reminderDays: 15 },
  pli: { label: 'PLI', reminderDays: 15 },
  vehicleInsurance: { label: 'Vehicle Insurance', reminderDays: 15 },
  cllInsurance: { label: 'CLL Insurance', reminderDays: 15 },
  hydroCertificate: { label: 'Hydro certificate', reminderDays: 15 },
};

function withTyreMileage(tyres = [], currentOdometer) {
  return tyres.map((tyre) => {
    const installedOdometerKm = tyre.installedOdometerKm ?? tyre.odometerKm ?? null;
    const mileageKm = tyre.manualMileageKm ?? (
      installedOdometerKm == null || currentOdometer == null || currentOdometer < installedOdometerKm
        ? null
        : currentOdometer - installedOdometerKm
    );
    return { ...tyre, installedOdometerKm, mileageKm };
  });
}

function getDocumentReminderStatus(doc, key, reminderDays) {
  if (!doc || !doc.expiryDate) return { due: false, status: 'Not set' };

  const expiry = new Date(doc.expiryDate);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  expiry.setHours(0, 0, 0, 0);

  const diffDays = Math.ceil((expiry - today) / (1000 * 60 * 60 * 24));
  const threshold = Number.isInteger(reminderDays) && reminderDays >= 0
    ? reminderDays
    : (REMINDER_DEFINITIONS[key]?.reminderDays ?? 15);

  if (diffDays < 0) return { due: true, status: `Expired ${Math.abs(diffDays)} day(s) ago` };
  if (diffDays <= threshold) return { due: true, status: `${diffDays} day(s) remaining` };
  return { due: false, status: `${diffDays} day(s) remaining` };
}

async function withVehicleDetails(vehicles) {
  const vehicleIds = vehicles.map((vehicle) => vehicle._id);
  const customerIds = [...new Set(vehicles.map((vehicle) => String(vehicle.customer?._id || vehicle.customer)).filter(Boolean))];
  const [drivers, tyreExpenses, customers, trips] = await Promise.all([
    User.find({ role: ROLES.VEHICLE_USER, isActive: true, vehicle: { $in: vehicleIds } })
      .select('name mobileNumber vehicle joiningDate resigningDate isActive'),
    VehicleExpense.find({ vehicle: { $in: vehicleIds }, tyrePosition: { $exists: true, $ne: '' } })
      .select('vehicle category tyrePosition tyreNumber tyreNumber2 date createdAt')
      .sort('-date -createdAt')
      .lean(),
    Customer.find({ _id: { $in: customerIds } }).select('reminderDays').lean(),
    Trip.find({ vehicle: { $in: vehicleIds } })
      .select('vehicle loadingDate createdAt startOdometerKm dieselEntries.odometerKm dieselEntries.filledAt')
      .sort('-createdAt')
      .lean(),
  ]);
  const tripsByVehicle = new Map();
  trips.forEach((trip) => {
    const vehicleId = String(trip.vehicle);
    tripsByVehicle.set(vehicleId, [...(tripsByVehicle.get(vehicleId) || []), trip]);
  });
  const reminderDaysByCustomer = new Map(customers.map((customer) => [
    String(customer._id),
    Number.isInteger(customer.reminderDays) && customer.reminderDays >= 0 ? customer.reminderDays : 30,
  ]));
  const driversByVehicle = new Map();
  drivers.forEach((driver) => {
    const key = String(driver.vehicle);
    driversByVehicle.set(key, [...(driversByVehicle.get(key) || []), driver]);
  });

  return vehicles.map((vehicle) => {
    const result = vehicle.toObject();
    const customerId = String(result.customer?._id || result.customer || '');
    const reminderDays = reminderDaysByCustomer.get(customerId) ?? 30;
    const freshOdometer = latestOdometerFromTrips(tripsByVehicle.get(String(vehicle._id)) || []);
    if (freshOdometer != null) result.lastKnownOdometer = freshOdometer;
    const driver = pickCurrentDriver(driversByVehicle.get(String(vehicle._id)));
    const documentReminders = {};
    Object.entries(REMINDER_DEFINITIONS).forEach(([key, def]) => {
      const doc = result.documentReminders?.[key] || {};
      documentReminders[key] = {
        ...doc,
        label: def.label,
        reminderDays: def.reminderDays,
        ...getDocumentReminderStatus(doc, key, reminderDays),
      };
    });
    return {
      ...result,
      customerReminderDays: reminderDays,
      tyres: withTyreMileage(
        withTyreExpenseNumbers(result.tyres, result._id, tyreExpenses),
        result.lastKnownOdometer,
      ),
      documentReminders,
      customerName: result.customer?.companyName || null,
      driverName: driver?.name || null,
      driverMobile: driver?.mobileNumber || null,
    };
  });
}

// GET /api/v1/vehicles
// customer_admin -> all vehicles under their customer
// vehicle_user   -> just their single assigned vehicle
// super_admin    -> all vehicles (optionally filter by ?customerId=)
async function listVehicles(req, res) {
  const { user } = req;
  let filter = {};

  if (user.role === ROLES.CUSTOMER_ADMIN) {
    filter.customer = user.customer;
  } else if (user.role === ROLES.VEHICLE_USER) {
    filter._id = user.vehicle;
  } else if (user.role === ROLES.MAINTENANCE_MANAGER) {
    const manager = await User.findById(user.id).select('assignedVehicles').lean();
    filter._id = { $in: manager?.assignedVehicles || [] };
  } else if (user.role === ROLES.SUPER_ADMIN && req.query.customerId) {
    filter.customer = req.query.customerId;
  }

  const vehicles = await Vehicle.find(filter).populate('customer', 'companyName reminderDays').sort('vehicleNumber');
  res.json({ vehicles: await withVehicleDetails(vehicles) });
}

// GET /api/v1/vehicles/:vehicleId
async function getVehicle(req, res) {
  const vehicle = await Vehicle.findById(req.params.vehicleId).populate('customer', 'companyName reminderDays');
  if (!vehicle) return res.status(404).json({ error: 'Vehicle not found' });
  res.json({ vehicle: (await withVehicleDetails([vehicle]))[0] });
}

async function updateVehicle(req, res) {
  const { vehicleId } = req.params;
  const { vehicleNumber, customerId, isActive, corporation, engineNumber, chassisNumber } = req.body || {};

  const vehicle = await Vehicle.findById(vehicleId);
  if (!vehicle) return res.status(404).json({ error: 'Vehicle not found' });
  const before = captureVehicleSnapshot(vehicle, ['vehicleNumber', 'corporation', 'isActive', 'customer']);

  for (const [field, value] of [['engineNumber', engineNumber], ['chassisNumber', chassisNumber]]) {
    if (value === undefined) continue;
    if (value !== null && typeof value !== 'string') return res.status(400).json({ error: `${field} must be text` });
    if (String(value || '').trim().length > 50) return res.status(400).json({ error: `${field} must be 50 characters or fewer` });
    vehicle[field] = String(value || '').trim().toUpperCase();
  }

  if (corporation !== undefined) {
    if (!VEHICLE_CORPORATIONS.includes(corporation)) {
      return res.status(400).json({ error: `corporation must be one of ${VEHICLE_CORPORATIONS.join(', ')}` });
    }
    vehicle.corporation = corporation;
  }

  if (vehicleNumber !== undefined) {
    const trimmed = String(vehicleNumber).trim();
    if (!trimmed) return res.status(400).json({ error: 'vehicleNumber is required' });
    if (!/^[A-Za-z]{2}/.test(trimmed)) {
      return res.status(400).json({ error: 'vehicleNumber must start with 2 letters' });
    }

    const normalized = trimmed.toUpperCase();
    const existing = await Vehicle.findOne({ _id: { $ne: vehicleId }, customer: vehicle.customer, vehicleNumber: normalized });
    if (existing) return res.status(409).json({ error: 'Vehicle number is already in use for this customer' });
    vehicle.vehicleNumber = normalized;
  }

  if (typeof isActive === 'boolean') {
    vehicle.isActive = isActive;
  }

  if (customerId && req.user?.role === ROLES.SUPER_ADMIN) {
    const targetCustomer = await Customer.findById(customerId).select('_id');
    if (!targetCustomer) return res.status(404).json({ error: 'Customer not found' });
    vehicle.customer = customerId;
  }

  await saveVehicleWithHistory(vehicle, before, req.user?.id, 'profile');
  res.json({ vehicle: (await withVehicleDetails([vehicle]))[0] });
}

async function updateVehicleTyres(req, res) {
  const vehicle = await Vehicle.findById(req.params.vehicleId);
  if (!vehicle) return res.status(404).json({ error: 'Vehicle not found' });

  const before = captureVehicleSnapshot(vehicle, ['tyres']);
  vehicle.tyres = req.body.tyres
    .map((tyre) => ({
      position: Number(tyre.position),
      tyreNumber: String(tyre.tyreNumber || '').trim(),
      tyreNumber2: String(tyre.tyreNumber2 || '').trim(),
      tyreMakeModel: String(tyre.tyreMakeModel || '').trim(),
      storeName: String(tyre.storeName || '').trim(),
      installedOdometerKm: tyre.installedOdometerKm == null || tyre.installedOdometerKm === ''
        ? null
        : Number(tyre.installedOdometerKm),
      startingTripKm: tyre.startingTripKm == null || tyre.startingTripKm === ''
        ? null
        : Number(tyre.startingTripKm),
      manualMileageKm: tyre.manualMileageKm == null || tyre.manualMileageKm === ''
        ? null
        : Number(tyre.manualMileageKm),
      manualTripMileageKm: tyre.manualTripMileageKm == null || tyre.manualTripMileageKm === ''
        ? null
        : Number(tyre.manualTripMileageKm),
      expectedMileageKm: tyre.expectedMileageKm == null || tyre.expectedMileageKm === ''
        ? null
        : Number(tyre.expectedMileageKm),
    }))
    .sort((a, b) => a.position - b.position);
  await saveVehicleWithHistory(vehicle, before, req.user?.id, 'tyres');
  res.json({ vehicle: (await withVehicleDetails([vehicle]))[0] });
}

async function updateVehicleMaintenance(req, res) {
  const vehicle = await Vehicle.findById(req.params.vehicleId);
  if (!vehicle) return res.status(404).json({ error: 'Vehicle not found' });

  const before = captureVehicleSnapshot(vehicle, ['maintenanceComponents']);
  vehicle.maintenanceComponents = req.body.maintenanceComponents.map((component) => ({
    name: component.name.trim(),
    startingOdometerKm: component.startingOdometerKm == null || component.startingOdometerKm === ''
      ? null
      : Number(component.startingOdometerKm),
    startingTripKm: component.startingTripKm == null || component.startingTripKm === ''
      ? null
      : Number(component.startingTripKm),
    expectedKm: component.expectedKm == null || component.expectedKm === ''
      ? null
      : Number(component.expectedKm),
    reminderKm: component.reminderKm == null || component.reminderKm === ''
      ? null
      : Number(component.reminderKm),
  }));
  await saveVehicleWithHistory(vehicle, before, req.user?.id, 'maintenance');
  res.json({ vehicle: (await withVehicleDetails([vehicle]))[0] });
}

async function updateVehicleWarranties(req, res) {
  const vehicle = await Vehicle.findById(req.params.vehicleId);
  if (!vehicle) return res.status(404).json({ error: 'Vehicle not found' });

  const before = captureVehicleSnapshot(vehicle, ['warrantyDetails']);
  vehicle.warrantyDetails = req.body.warrantyDetails.map((detail) => ({
    name: detail.name.trim(),
    installationDate: detail.installationDate ? new Date(detail.installationDate) : null,
    warrantyPeriod: String(detail.warrantyPeriod || '').trim(),
    odometerReading: detail.odometerReading == null || detail.odometerReading === ''
      ? null
      : Number(detail.odometerReading),
  }));
  await saveVehicleWithHistory(vehicle, before, req.user?.id, 'warranty');
  res.json({ vehicle: (await withVehicleDetails([vehicle]))[0] });
}

async function deleteVehicle(req, res) {
  const { vehicleId } = req.params;
  const vehicle = await Vehicle.findById(vehicleId);
  if (!vehicle) return res.status(404).json({ error: 'Vehicle not found' });

  const drivers = await User.find({ vehicle: vehicleId, role: ROLES.VEHICLE_USER }).select('_id').lean();
  const driverIds = drivers.map((driver) => driver._id);
  await Promise.all([
    User.deleteMany({ _id: { $in: driverIds } }),
    Leave.deleteMany({ $or: [{ vehicle: vehicleId }, { driver: { $in: driverIds } }] }),
    Trip.deleteMany({ vehicle: vehicleId }),
    VehicleExpense.deleteMany({ vehicle: vehicleId }),
    DieselVerification.deleteMany({ vehicle: vehicleId }),
    AdvanceVerification.deleteMany({ vehicle: vehicleId }),
    TollChargeCalculation.deleteMany({ vehicle: vehicleId }),
    VehicleHistory.deleteMany({ vehicles: vehicleId }),
  ]);
  await vehicle.deleteOne();

  res.json({ message: 'Vehicle deleted successfully', vehicleId });
}

async function updateVehicleReminderDates(req, res) {
  const vehicle = await Vehicle.findById(req.params.vehicleId);
  if (!vehicle) return res.status(404).json({ error: 'Vehicle not found' });

  const before = captureVehicleSnapshot(vehicle, ['documentReminders']);
  const updates = req.body?.documentReminders || {};
  const nextDocumentReminders = { ...vehicle.documentReminders?.toObject ? vehicle.documentReminders.toObject() : (vehicle.documentReminders || {}) };

  Object.entries(REMINDER_DEFINITIONS).forEach(([key]) => {
    const rawValue = updates[key]?.expiryDate;
    const current = nextDocumentReminders[key] || {};
    current.expiryDate = rawValue ? new Date(rawValue) : null;
    current.lastReminderSentAt = current.lastReminderSentAt || null;
    nextDocumentReminders[key] = current;
  });

  vehicle.documentReminders = nextDocumentReminders;
  await saveVehicleWithHistory(vehicle, before, req.user?.id, 'document_reminders');

  res.json({ vehicle: (await withVehicleDetails([vehicle]))[0] });
}

async function listVehicleHistory(req, res) {
  const history = await VehicleHistory.find({ vehicles: req.params.vehicleId })
    .populate('changedBy', 'name username')
    .sort({ eventDate: -1, _id: -1 })
    .lean();
  res.json({ history });
}

async function sendVehicleReminder(req, res) {
  const vehicle = await Vehicle.findById(req.params.vehicleId).populate('customer', 'companyName email');
  if (!vehicle) return res.status(404).json({ error: 'Vehicle not found' });

  const type = req.body?.type;
  const config = REMINDER_DEFINITIONS[type];
  if (!config) return res.status(400).json({ error: 'Invalid reminder type' });

  const reminder = vehicle.documentReminders?.[type];
  if (!reminder || !reminder.expiryDate) {
    return res.status(400).json({ error: 'Expiry date not set for this reminder' });
  }

  const to = process.env.COMPANY_EMAIL || vehicle.customer?.email;
  if (!to) return res.status(400).json({ error: 'No email address available for reminder delivery' });

  await sendVehicleReminderEmail({
    vehicleNumber: vehicle.vehicleNumber,
    documentLabel: config.label,
    expiryDate: reminder.expiryDate,
    to,
    cc: vehicle.customer?.email,
  });

  reminder.lastReminderSentAt = new Date();
  await vehicle.save();

  res.json({ message: 'Reminder email sent successfully', reminder: type, sentAt: reminder.lastReminderSentAt });
}

module.exports = {
  listVehicles,
  getVehicle,
  updateVehicle,
  updateVehicleTyres,
  updateVehicleMaintenance,
  updateVehicleWarranties,
  deleteVehicle,
  updateVehicleReminderDates,
  sendVehicleReminder,
  listVehicleHistory,
  withTyreMileage,
};
