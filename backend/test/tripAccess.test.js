const test = require('node:test');
const assert = require('node:assert/strict');
const Trip = require('../src/models/Trip');
const User = require('../src/models/User');
const { ROLES, TRIP_STATUS } = require('../src/config/constants');
const { scopeToOpenTripForUser } = require('../src/middleware/tripAccess');

async function runScope(user, trip, driver = null) {
  const originalFindById = Trip.findById;
  const originalUserFindById = User.findById;
  let nextCalled = false;
  let responseStatus;
  let responseBody;
  Trip.findById = async () => trip;
  User.findById = () => ({ select: async () => driver });

  try {
    await scopeToOpenTripForUser(
      { params: { tripId: 'trip-1' }, user },
      {
        status(status) {
          responseStatus = status;
          return this;
        },
        json(body) {
          responseBody = body;
          return this;
        },
      },
      () => { nextCalled = true; },
    );
  } finally {
    Trip.findById = originalFindById;
    User.findById = originalUserFindById;
  }

  return { nextCalled, responseStatus, responseBody };
}

test('driver can edit entries on a closed trip within 30 days', async () => {
  const driverUser = { id: 'driver-1', role: ROLES.VEHICLE_USER, vehicle: 'vehicle-1' };
  const driver = { role: ROLES.VEHICLE_USER, vehicle: 'vehicle-1', isActive: true };
  const result = await runScope(driverUser, {
    customer: 'customer-1',
    vehicle: 'vehicle-1',
    status: TRIP_STATUS.CLOSED,
    loadingDate: new Date(),
  }, driver);

  assert.equal(result.nextCalled, true);
});

test('driver cannot edit entries on a closed trip older than 30 days', async () => {
  const driverUser = { id: 'driver-1', role: ROLES.VEHICLE_USER, vehicle: 'vehicle-1' };
  const driver = { role: ROLES.VEHICLE_USER, vehicle: 'vehicle-1', isActive: true };
  const result = await runScope(driverUser, {
    customer: 'customer-1',
    vehicle: 'vehicle-1',
    status: TRIP_STATUS.CLOSED,
    loadingDate: new Date(Date.now() - 45 * 24 * 60 * 60 * 1000),
  }, driver);

  assert.equal(result.nextCalled, false);
  assert.equal(result.responseStatus, 403);
});


test('customer admin can edit their own customer trip during its trip month', async () => {
  const now = new Date();
  const trip = {
    customer: 'customer-1',
    vehicle: 'vehicle-1',
    status: TRIP_STATUS.CLOSED,
    loadingDate: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)),
  };
  const result = await runScope(
    { id: 'admin-1', role: ROLES.CUSTOMER_ADMIN, customer: 'customer-1' },
    trip,
  );

  assert.equal(result.nextCalled, true);
  assert.equal(result.responseStatus, undefined);
});

test('customer admin can edit a cross-month trip during its salary month', async () => {
  const monthParts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: 'numeric',
    }).formatToParts(new Date())
      .map(({ type, value }) => [type, Number(value)])
  );
  const previousMonthEnd = new Date(Date.UTC(monthParts.year, monthParts.month - 1, 0, 6));
  const currentMonthStart = new Date(Date.UTC(monthParts.year, monthParts.month - 1, 1, 6));
  const result = await runScope(
    { id: 'admin-1', role: ROLES.CUSTOMER_ADMIN, customer: 'customer-1' },
    {
      customer: 'customer-1',
      vehicle: 'vehicle-1',
      status: TRIP_STATUS.CLOSED,
      loadingDate: previousMonthEnd,
      unloadingDate: currentMonthStart,
      turnDate: currentMonthStart,
    },
  );

  assert.equal(result.nextCalled, true);
  assert.equal(result.responseStatus, undefined);
});

test('customer admin cannot edit another customer trip', async () => {
  const result = await runScope(
    { id: 'admin-1', role: ROLES.CUSTOMER_ADMIN, customer: 'customer-1' },
    { customer: 'customer-2', loadingDate: new Date() },
  );

  assert.equal(result.nextCalled, false);
  assert.equal(result.responseStatus, 403);
  assert.match(result.responseBody.error, /does not belong/);
});

test('super admin cannot edit trip entries after the salary edit window', async () => {
  const result = await runScope(
    { id: 'admin-1', role: ROLES.SUPER_ADMIN },
    { customer: 'customer-1', loadingDate: '2020-01-15T00:00:00.000Z' },
  );

  assert.equal(result.nextCalled, false);
  assert.equal(result.responseStatus, 403);
  assert.match(result.responseBody.error, /within 60 days/);
});
