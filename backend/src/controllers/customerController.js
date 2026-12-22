// Customer CRUD handlers; also re-exports salary helpers and user/salary handlers for existing importers.
const Customer = require('../models/Customer');
const User = require('../models/User');
const Vehicle = require('../models/Vehicle');
const Trip = require('../models/Trip');
const VehicleExpense = require('../models/VehicleExpense');
const Leave = require('../models/Leave');
const DieselVerification = require('../models/DieselVerification');
const AdvanceVerification = require('../models/AdvanceVerification');
const TollChargeCalculation = require('../models/TollChargeCalculation');
const MonthlyVerificationArchive = require('../models/MonthlyVerificationArchive');
const VehicleHistory = require('../models/VehicleHistory');
const { ROLES, VEHICLE_CORPORATIONS } = require('../config/constants');
const { pickCurrentDriver } = require('../utils/driverAssignment');
const { withTyreExpenseNumbers } = require('../utils/vehicleTyres');

// POST /api/v1/customers   (super_admin only - onboards a new customer/subgroup)
// body: { companyName, mobileNumber, email, address, gstRegistered, proprietor, partnership, adminUsername, adminPassword }
async function createCustomer(req, res) {
  const { companyName, mobileNumber, email, address, gstRegistered, proprietor, partnership, adminUsername, adminPassword } = req.body;
  if (!companyName || !mobileNumber || !email || !adminUsername || !adminPassword) {
    return res.status(400).json({ error: 'companyName, mobileNumber, email, adminUsername, adminPassword are required' });
  }
  if ([gstRegistered, proprietor, partnership].filter((selected) => selected === true).length > 1) {
    return res.status(400).json({ error: 'Only one of Company(GST), Proprietor, or Partnership can be selected' });
  }

  const customer = await Customer.create({ companyName, mobileNumber, email, address, gstRegistered, proprietor, partnership });

  const adminUser = new User({
    username: adminUsername,
    name: `${companyName} Admin`,
    mobileNumber,
    role: ROLES.CUSTOMER_ADMIN,
    customer: customer._id,
  });
  await adminUser.setPassword(adminPassword);
  await adminUser.save();

  res.status(201).json({ customer, adminUser: adminUser.toSafeJSON() });
}

// GET /api/v1/customers  (super_admin only)
async function listCustomers(req, res) {
  const customers = await Customer.find().sort('-createdAt');
  const adminUsers = await User.find({
    customer: { $in: customers.map((customer) => customer._id) },
    role: ROLES.CUSTOMER_ADMIN,
  }).select('customer username').lean();
  const usernamesByCustomer = new Map(adminUsers.map((adminUser) => [String(adminUser.customer), adminUser.username]));
  res.json({
    customers: customers.map((customer) => ({
      ...customer.toObject(),
      adminUsername: usernamesByCustomer.get(String(customer._id)) || '',
    })),
  });
}

// GET /api/v1/customers/:customerId (super_admin only)
async function getCustomer(req, res) {
  const customer = await Customer.findById(req.params.customerId);
  if (!customer) return res.status(404).json({ error: 'Customer not found' });

  const [vehicles, users] = await Promise.all([
    Vehicle.find({ customer: customer._id }).sort('vehicleNumber'),
    User.find({ customer: customer._id }).sort('username'),
  ]);
  const tyreExpenses = await VehicleExpense.find({
    vehicle: { $in: vehicles.map((vehicle) => vehicle._id) },
    tyrePosition: { $exists: true, $ne: '' },
  }).select('vehicle category tyrePosition tyreNumber tyreNumber2 date createdAt').sort('-date -createdAt').lean();
  const safeUsers = users.map((user) => user.toSafeJSON());
  const driversByVehicle = new Map();
  safeUsers
    .filter((user) => user.role === ROLES.VEHICLE_USER && user.isActive !== false && user.vehicle)
    .forEach((user) => {
      const key = String(user.vehicle);
      driversByVehicle.set(key, [...(driversByVehicle.get(key) || []), user]);
    });
  const vehicleDetails = vehicles.map((vehicle) => {
    const driver = pickCurrentDriver(driversByVehicle.get(String(vehicle._id)));
    return {
      ...vehicle.toObject(),
      tyres: withTyreExpenseNumbers(vehicle.tyres, vehicle._id, tyreExpenses),
      driverName: driver?.displayName || driver?.name || null,
      driverMobile: driver?.mobileNumber || null,
    };
  });

  res.json({
    customer,
    vehicles: vehicleDetails,
    users: safeUsers,
  });
}

// PATCH /api/v1/customers/:customerId (super_admin only)
// The customer admin's name and mobile number are derived from the customer record,
// so there are no separate adminName / adminMobileNumber fields.
async function updateCustomer(req, res) {
  const { customerId } = req.params;
  const {
    companyName,
    mobileNumber,
    email,
    address,
    isActive,
    gstRegistered,
    proprietor,
    partnership,
    adminUsername,
    adminPassword,
  } = req.body;

  const customer = await Customer.findById(customerId);
  if (!customer) return res.status(404).json({ error: 'Customer not found' });
  if ([gstRegistered, proprietor, partnership].filter((selected) => selected === true).length > 1) {
    return res.status(400).json({ error: 'Only one of Company(GST), Proprietor, or Partnership can be selected' });
  }

  if (companyName) customer.companyName = companyName.trim();
  if (mobileNumber) customer.mobileNumber = mobileNumber.trim();
  if (email) customer.email = email.trim().toLowerCase();
  if (address !== undefined) customer.address = address.trim();
  if (typeof isActive === 'boolean') customer.isActive = isActive;
  const selectedBusinessType = [
    ['gstRegistered', gstRegistered],
    ['proprietor', proprietor],
    ['partnership', partnership],
  ].find(([, selected]) => selected === true)?.[0];
  if (selectedBusinessType) {
    customer.gstRegistered = selectedBusinessType === 'gstRegistered';
    customer.proprietor = selectedBusinessType === 'proprietor';
    customer.partnership = selectedBusinessType === 'partnership';
  } else {
    if (typeof gstRegistered === 'boolean') customer.gstRegistered = gstRegistered;
    if (typeof proprietor === 'boolean') customer.proprietor = proprietor;
    if (typeof partnership === 'boolean') customer.partnership = partnership;

    if (customer.gstRegistered) {
      customer.proprietor = false;
      customer.partnership = false;
    } else if (customer.proprietor) {
      customer.partnership = false;
    }
  }

  const adminUser = await User.findOne({ customer: customerId, role: ROLES.CUSTOMER_ADMIN });
  if (!adminUser && (adminUsername || adminPassword)) {
    return res.status(404).json({ error: 'Customer admin account not found' });
  }
  if (adminUser) {
    if (adminUsername) {
      const existing = await User.findOne({ username: adminUsername.trim().toLowerCase(), _id: { $ne: adminUser._id } });
      if (existing) {
        return res.status(409).json({ error: 'Admin username is already in use' });
      }
      adminUser.username = adminUsername.trim().toLowerCase();
    }
    if (companyName) adminUser.name = `${customer.companyName} Admin`;
    if (mobileNumber) adminUser.mobileNumber = customer.mobileNumber;
    if (adminPassword) await adminUser.setPassword(adminPassword);
    await adminUser.save();
  }

  await customer.save();
  res.json({ customer, adminUser: adminUser ? adminUser.toSafeJSON() : null });
}

// PATCH /api/v1/customers/:customerId/status (super_admin only)
async function updateCustomerReminderDays(req, res) {
  const reminderDays = Number(req.body?.reminderDays);
  if (!Number.isInteger(reminderDays) || reminderDays < 0 || reminderDays > 365) {
    return res.status(400).json({ error: 'Reminder days must be a whole number from 0 to 365' });
  }
  const customer = await Customer.findByIdAndUpdate(
    req.params.customerId,
    { reminderDays },
    { new: true, runValidators: true }
  );
  if (!customer) return res.status(404).json({ error: 'Customer not found' });
  return res.json({ customer });
}

async function setCustomerStatus(req, res) {
  const { isActive } = req.body;
  if (typeof isActive !== 'boolean') {
    return res.status(400).json({ error: 'isActive must be a boolean' });
  }

  const customer = await Customer.findByIdAndUpdate(
    req.params.customerId,
    { isActive },
    { new: true, runValidators: true }
  );
  if (!customer) return res.status(404).json({ error: 'Customer not found' });

  res.json({ customer });
}

// DELETE /api/v1/customers/:customerId (super_admin only)
// Customer-owned users, vehicles, and trips are removed with the customer.
async function deleteCustomer(req, res) {
  const { customerId } = req.params;
  const customer = await Customer.findById(customerId);
  if (!customer) return res.status(404).json({ error: 'Customer not found' });

  const vehicles = await Vehicle.find({ customer: customerId }).select('_id').lean();
  const vehicleIds = vehicles.map((vehicle) => vehicle._id);
  const customerOrVehicle = () => ({
    $or: [{ customer: customerId }, { vehicle: { $in: vehicleIds } }],
  });
  await Promise.all([
    User.deleteMany(customerOrVehicle()),
    Vehicle.deleteMany({ customer: customerId }),
    Trip.deleteMany(customerOrVehicle()),
    VehicleExpense.deleteMany(customerOrVehicle()),
    Leave.deleteMany(customerOrVehicle()),
    DieselVerification.deleteMany(customerOrVehicle()),
    AdvanceVerification.deleteMany(customerOrVehicle()),
    TollChargeCalculation.deleteMany(customerOrVehicle()),
    MonthlyVerificationArchive.deleteMany({ customer: customerId }),
    VehicleHistory.deleteMany({
      $or: [{ customer: customerId }, { vehicles: { $in: vehicleIds } }],
    }),
  ]);
  await customer.deleteOne();

  res.json({ message: 'Customer deleted successfully', customerId });
}

// POST /api/v1/customers/:customerId/vehicles  (customer_admin, or super_admin)
// body: { vehicleNumber, corporation }
async function addVehicle(req, res) {
  const { customerId } = req.params;
  const { vehicleNumber, corporation } = req.body;
  if (!vehicleNumber) return res.status(400).json({ error: 'vehicleNumber is required' });
  if (!VEHICLE_CORPORATIONS.includes(corporation)) {
    return res.status(400).json({ error: `corporation must be one of ${VEHICLE_CORPORATIONS.join(', ')}` });
  }

  const vehicle = await Vehicle.create({
    customer: customerId,
    vehicleNumber: String(vehicleNumber).trim().toUpperCase(),
    corporation,
  });

  res.status(201).json({ vehicle });
}

module.exports = {
  ...require('../utils/salary'),
  createCustomer,
  listCustomers,
  getCustomer,
  updateCustomer,
  updateCustomerReminderDays,
  setCustomerStatus,
  deleteCustomer,
  addVehicle,
  ...require('./salaryController'),
  ...require('./incomeController'),
  ...require('./customerUsersController'),
};
