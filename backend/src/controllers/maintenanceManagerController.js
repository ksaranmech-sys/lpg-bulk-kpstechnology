// Maintenance managers: customer-scoped logins limited to Vehicle Reminders & Maintenance for their assigned vehicles.
const User = require('../models/User');
const Vehicle = require('../models/Vehicle');
const { ROLES } = require('../config/constants');

// The manager's name doubles as the login name, so normalise it the same way login compares it.
function normalizeManagerName(name) {
  return String(name).trim().replace(/\s+/g, ' ').toLowerCase();
}

// GET /api/v1/customers/:customerId/maintenance-managers
async function listMaintenanceManagers(req, res) {
  const { customerId } = req.params;
  const managers = await User.find({ customer: customerId, role: ROLES.MAINTENANCE_MANAGER }).sort({ name: 1 });
  res.json({ users: managers.map((m) => m.toSafeJSON()) });
}

// Checks the vehicles belong to this customer and are not already given to another manager.
async function findVehicleAssignmentError(customerId, vehicleIds, excludeUserId) {
  const ownedCount = await Vehicle.countDocuments({ _id: { $in: vehicleIds }, customer: customerId });
  if (ownedCount !== vehicleIds.length) {
    return { status: 404, error: 'One or more vehicles were not found under this customer' };
  }
  const query = { customer: customerId, role: ROLES.MAINTENANCE_MANAGER, assignedVehicles: { $in: vehicleIds } };
  if (excludeUserId) query._id = { $ne: excludeUserId };
  const alreadyAssigned = await User.findOne(query).select('name').lean();
  if (alreadyAssigned) {
    return { status: 409, error: `A vehicle is already assigned to maintenance manager ${alreadyAssigned.name}` };
  }
  return null;
}

// POST /api/v1/customers/:customerId/maintenance-managers
// body: { name, password, vehicleIds: [vehicleId] }
async function createMaintenanceManager(req, res) {
  const { customerId } = req.params;
  const { name, password } = req.body;
  const vehicleIds = [...new Set(req.body.vehicleIds)];

  const username = normalizeManagerName(name);
  if (await User.exists({ username })) {
    return res.status(409).json({ error: 'A user with this name already exists' });
  }

  const assignmentError = await findVehicleAssignmentError(customerId, vehicleIds);
  if (assignmentError) return res.status(assignmentError.status).json({ error: assignmentError.error });

  const manager = new User({
    username,
    name: String(name).trim().replace(/\s+/g, ' '),
    role: ROLES.MAINTENANCE_MANAGER,
    customer: customerId,
    assignedVehicles: vehicleIds,
  });
  await manager.setPassword(password);
  await manager.save();

  res.status(201).json({ user: manager.toSafeJSON() });
}

// PUT /api/v1/customers/:customerId/maintenance-managers/:userId
// body: { vehicleIds: [vehicleId], password? } — the login name is fixed; a blank password keeps the current one.
async function updateMaintenanceManager(req, res) {
  const { customerId, userId } = req.params;
  const vehicleIds = [...new Set(req.body.vehicleIds)];
  const manager = await User.findOne({ _id: userId, customer: customerId, role: ROLES.MAINTENANCE_MANAGER });
  if (!manager) return res.status(404).json({ error: 'Maintenance manager not found' });

  const assignmentError = await findVehicleAssignmentError(customerId, vehicleIds, manager._id);
  if (assignmentError) return res.status(assignmentError.status).json({ error: assignmentError.error });

  manager.assignedVehicles = vehicleIds;
  if (req.body.password) await manager.setPassword(req.body.password);
  await manager.save();

  res.json({ user: manager.toSafeJSON() });
}

// DELETE /api/v1/customers/:customerId/maintenance-managers/:userId
async function deleteMaintenanceManager(req, res) {
  const { customerId, userId } = req.params;
  const manager = await User.findOne({ _id: userId, customer: customerId, role: ROLES.MAINTENANCE_MANAGER });
  if (!manager) return res.status(404).json({ error: 'Maintenance manager not found' });

  await manager.deleteOne();
  res.json({ message: 'Maintenance manager removed', userId });
}

module.exports = {
  listMaintenanceManagers,
  createMaintenanceManager,
  updateMaintenanceManager,
  deleteMaintenanceManager,
  normalizeManagerName,
};
