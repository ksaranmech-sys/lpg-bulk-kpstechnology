const test = require('node:test');
const assert = require('node:assert/strict');
const User = require('../src/models/User');
const { ROLES } = require('../src/config/constants');
const { signAccessToken } = require('../src/utils/tokens');
const { scopeToVehicle, guardMaintenanceManagerRoutes } = require('../src/middleware/auth');
const { normalizeManagerName } = require('../src/controllers/maintenanceManagerController');

function fakeRes() {
  return {
    statusCode: undefined,
    body: undefined,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

test('maintenance manager name is normalised the same way login compares it', () => {
  assert.equal(normalizeManagerName('  Ravi   Kumar '), 'ravi kumar');
});

test('maintenance manager can only reach vehicles assigned to them', async () => {
  const originalFindOne = User.findOne;
  User.findOne = () => ({
    select: () => ({ lean: async () => ({ assignedVehicles: ['vehicle-1'] }) }),
  });
  try {
    const user = { id: 'manager-1', role: ROLES.MAINTENANCE_MANAGER, customer: 'customer-1' };
    const scope = scopeToVehicle(async () => ({}));

    let nextCalled = false;
    await scope({ params: { vehicleId: 'vehicle-1' }, body: {}, user }, fakeRes(), () => { nextCalled = true; });
    assert.equal(nextCalled, true);

    const res = fakeRes();
    nextCalled = false;
    await scope({ params: { vehicleId: 'vehicle-2' }, body: {}, user }, res, () => { nextCalled = true; });
    assert.equal(nextCalled, false);
    assert.equal(res.statusCode, 403);
  } finally {
    User.findOne = originalFindOne;
  }
});

test('maintenance manager is blocked from non-vehicle API routes such as trips', () => {
  const token = signAccessToken({ _id: 'manager-1', role: ROLES.MAINTENANCE_MANAGER, customer: 'customer-1', vehicle: null });
  const headers = { authorization: `Bearer ${token}` };

  const blockedRes = fakeRes();
  let nextCalled = false;
  guardMaintenanceManagerRoutes({ headers, originalUrl: '/api/v1/trips/abc' }, blockedRes, () => { nextCalled = true; });
  assert.equal(nextCalled, false);
  assert.equal(blockedRes.statusCode, 403);

  nextCalled = false;
  guardMaintenanceManagerRoutes({ headers, originalUrl: '/api/v1/vehicles/abc/maintenance' }, fakeRes(), () => { nextCalled = true; });
  assert.equal(nextCalled, true);
});

test('maintenance manager can use vehicle expenses; the controller limits them to assigned vehicles', () => {
  const token = signAccessToken({ _id: 'manager-1', role: ROLES.MAINTENANCE_MANAGER, customer: 'customer-1', vehicle: null });
  const headers = { authorization: `Bearer ${token}` };

  let nextCalled = false;
  guardMaintenanceManagerRoutes({ headers, method: 'GET', originalUrl: '/api/v1/vehicle-expenses?year=2025' }, fakeRes(), () => { nextCalled = true; });
  assert.equal(nextCalled, true);

  nextCalled = false;
  guardMaintenanceManagerRoutes({ headers, method: 'POST', originalUrl: '/api/v1/vehicle-expenses' }, fakeRes(), () => { nextCalled = true; });
  assert.equal(nextCalled, true);
});

test('maintenance manager cannot delete an expense for a vehicle not assigned to them', async () => {
  const VehicleExpense = require('../src/models/VehicleExpense');
  const { deleteVehicleExpense } = require('../src/controllers/vehicleExpenseController');
  const originalFindById = VehicleExpense.findById;
  const originalFindOne = User.findOne;
  let deleted = false;
  VehicleExpense.findById = async () => ({
    customer: 'customer-1',
    vehicle: 'vehicle-2',
    deleteOne: async () => { deleted = true; },
  });
  User.findOne = () => ({
    select: () => ({ lean: async () => ({ assignedVehicles: ['vehicle-1'] }) }),
  });
  try {
    const res = fakeRes();
    const user = { id: 'manager-1', role: ROLES.MAINTENANCE_MANAGER, customer: 'customer-1' };
    await deleteVehicleExpense({ params: { expenseId: 'expense-1' }, user }, res);
    assert.equal(res.statusCode, 403);
    assert.equal(deleted, false);
  } finally {
    VehicleExpense.findById = originalFindById;
    User.findOne = originalFindOne;
  }
});

test('invalid tokens pass through so requireAuth can return 401', () => {
  let nextCalled = false;
  guardMaintenanceManagerRoutes(
    { headers: { authorization: 'Bearer not-a-token' }, originalUrl: '/api/v1/trips' },
    fakeRes(),
    () => { nextCalled = true; },
  );
  assert.equal(nextCalled, true);
});
