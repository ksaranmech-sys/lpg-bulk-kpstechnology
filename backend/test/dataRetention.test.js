const test = require('node:test');
const assert = require('node:assert/strict');

const Trip = require('../src/models/Trip');
const Leave = require('../src/models/Leave');
const VehicleExpense = require('../src/models/VehicleExpense');
const VehicleHistory = require('../src/models/VehicleHistory');
const DieselVerification = require('../src/models/DieselVerification');
const AdvanceVerification = require('../src/models/AdvanceVerification');
const TollChargeCalculation = require('../src/models/TollChargeCalculation');
const MonthlyVerificationArchive = require('../src/models/MonthlyVerificationArchive');
const User = require('../src/models/User');
const Vehicle = require('../src/models/Vehicle');
const Customer = require('../src/models/Customer');
const customerController = require('../src/controllers/customerController');
const vehicleController = require('../src/controllers/vehicleController');
const { removeExpiredFleetData } = require('../src/utils/tripRetention');
const verificationArchive = require('../src/utils/verificationArchive');
const { captureVehicleSnapshot, saveVehicleWithHistory } = require('../src/utils/vehicleHistory');

test('retention cleanup uses trip and leave event dates and retains the current statement month', async () => {
  const originalArchiveCompletedMonths = verificationArchive.archiveCompletedVerificationMonths;
  verificationArchive.archiveCompletedVerificationMonths = async () => 0;
  const models = [
    [Trip, 2],
    [DieselVerification, 3],
    [AdvanceVerification, 4],
    [TollChargeCalculation, 5],
    [Leave, 6],
    [VehicleExpense, 7],
    [VehicleHistory, 8],
  ];
  const originals = models.map(([model]) => model.deleteMany);
  const filters = new Map();
  models.forEach(([model, deletedCount]) => {
    model.deleteMany = async (filter) => {
      filters.set(model, filter);
      return { deletedCount };
    };
  });

  try {
    const removed = await removeExpiredFleetData(new Date('2026-03-15T12:00:00.000Z'));

    assert.deepEqual(removed, {
      trips: 2,
      dieselVerifications: 3,
      advanceVerifications: 4,
      tollVerifications: 5,
      leaves: 6,
      vehicleExpenses: 7,
      vehicleHistory: 8,
    });
    assert.deepEqual(filters.get(Trip), {
      status: 'closed',
      $or: [
        { loadingDate: { $lt: new Date('2025-03-15T12:00:00.000Z') } },
        { loadingDate: null, createdAt: { $lt: new Date('2025-03-15T12:00:00.000Z') } },
      ],
    });
    assert.deepEqual(filters.get(DieselVerification), { month: { $lt: '2025-03' } });
    assert.deepEqual(filters.get(AdvanceVerification), { month: { $lt: '2025-03' } });
    assert.deepEqual(filters.get(TollChargeCalculation), { month: { $lt: '2025-03' } });
    assert.deepEqual(filters.get(Leave), { endDate: { $lt: new Date('2006-03-15T12:00:00.000Z') } });
    assert.deepEqual(filters.get(VehicleExpense), { date: { $lt: new Date('2006-03-15T12:00:00.000Z') } });
    assert.deepEqual(filters.get(VehicleHistory), { eventDate: { $lt: new Date('2006-03-15T12:00:00.000Z') } });
  } finally {
    models.forEach(([model], index) => {
      model.deleteMany = originals[index];
    });
    verificationArchive.archiveCompletedVerificationMonths = originalArchiveCompletedMonths;
  }
});

test('retention preserves trips and statements when completed-month archiving fails', async () => {
  const originalArchiveCompletedMonths = verificationArchive.archiveCompletedVerificationMonths;
  const models = [Trip, DieselVerification, AdvanceVerification, TollChargeCalculation, Leave, VehicleExpense, VehicleHistory];
  const originals = models.map((model) => model.deleteMany);
  const originalConsoleError = console.error;
  const deletedModels = [];
  verificationArchive.archiveCompletedVerificationMonths = async () => {
    throw new Error('Archive storage unavailable');
  };
  console.error = () => {};
  models.forEach((model) => {
    model.deleteMany = async () => {
      deletedModels.push(model);
      return { deletedCount: 1 };
    };
  });

  try {
    const removed = await removeExpiredFleetData(new Date('2026-03-15T12:00:00.000Z'));

    assert.equal(removed.trips, 0);
    assert.equal(removed.dieselVerifications, 0);
    assert.equal(removed.advanceVerifications, 0);
    assert.equal(removed.tollVerifications, 0);
    assert.equal(deletedModels.includes(Trip), false);
    assert.equal(deletedModels.includes(DieselVerification), false);
    assert.equal(deletedModels.includes(AdvanceVerification), false);
    assert.equal(deletedModels.includes(TollChargeCalculation), false);
    assert.ok(deletedModels.includes(Leave));
  } finally {
    models.forEach((model, index) => {
      model.deleteMany = originals[index];
    });
    verificationArchive.archiveCompletedVerificationMonths = originalArchiveCompletedMonths;
    console.error = originalConsoleError;
  }
});

test('vehicle changes are recorded before the vehicle is saved', async () => {
  const originalCreate = VehicleHistory.create;
  const vehicle = {
    _id: 'vehicle-1',
    customer: 'customer-1',
    tyres: [{ position: 1, tyreNumber: 'OLD' }],
    toObject() {
      return { tyres: this.tyres };
    },
    async save() {
      this.saved = true;
    },
  };
  const before = captureVehicleSnapshot(vehicle, ['tyres']);
  vehicle.tyres = [{ position: 1, tyreNumber: 'NEW' }];
  let created;
  VehicleHistory.create = async (record) => {
    created = record;
    return { deleteOne: async () => {} };
  };

  try {
    await saveVehicleWithHistory(vehicle, before, 'user-1', 'tyres');
  } finally {
    VehicleHistory.create = originalCreate;
  }

  assert.equal(vehicle.saved, true);
  assert.equal(created.customer, 'customer-1');
  assert.deepEqual(created.vehicles, ['vehicle-1']);
  assert.equal(created.category, 'tyres');
  assert.deepEqual(created.before, { tyres: [{ position: 1, tyreNumber: 'OLD' }] });
  assert.deepEqual(created.after, { tyres: [{ position: 1, tyreNumber: 'NEW' }] });
  assert.equal(created.changedBy, 'user-1');
});

test('vehicle deletion removes all dependent records before deleting the vehicle', async () => {
  const historyModels = [User, Trip, VehicleExpense, Leave, DieselVerification, AdvanceVerification, TollChargeCalculation, VehicleHistory];
  const originalMethods = historyModels.map((model) => model.deleteMany);
  const originalFindById = Vehicle.findById;
  const originalUserFind = User.find;
  const deleted = [];
  let response;
  const vehicle = {
    async deleteOne() {
      deleted.push('vehicle');
    },
  };

  Vehicle.findById = async () => vehicle;
  User.find = () => ({
    select: () => ({
      lean: async () => [{ _id: 'driver-1' }],
    }),
  });
  historyModels.forEach((model) => {
    model.deleteMany = async (filter) => {
      deleted.push([model.modelName, filter]);
      return { deletedCount: 1 };
    };
  });

  try {
    await vehicleController.deleteVehicle(
      { params: { vehicleId: 'vehicle-1' } },
      { json: (body) => { response = body; } },
    );
  } finally {
    historyModels.forEach((model, index) => {
      model.deleteMany = originalMethods[index];
    });
    Vehicle.findById = originalFindById;
    User.find = originalUserFind;
  }

  assert.deepEqual(response, { message: 'Vehicle deleted successfully', vehicleId: 'vehicle-1' });
  const leaveDeletion = deleted.find((entry) => Array.isArray(entry) && entry[0] === 'Leave');
  assert.deepEqual(leaveDeletion[1], {
    $or: [{ vehicle: 'vehicle-1' }, { driver: { $in: ['driver-1'] } }],
  });
  assert.ok(deleted.some((entry) => Array.isArray(entry) && entry[0] === 'DieselVerification'));
  assert.ok(deleted.some((entry) => Array.isArray(entry) && entry[0] === 'AdvanceVerification'));
  assert.ok(deleted.some((entry) => Array.isArray(entry) && entry[0] === 'TollChargeCalculation'));
  assert.ok(deleted.some((entry) => Array.isArray(entry) && entry[0] === 'VehicleHistory'));
  assert.equal(deleted.at(-1), 'vehicle');
});

test('customer deletion removes all records attached to its vehicles', async () => {
  const models = [
    User,
    Vehicle,
    Trip,
    VehicleExpense,
    Leave,
    DieselVerification,
    AdvanceVerification,
    TollChargeCalculation,
    MonthlyVerificationArchive,
    VehicleHistory,
  ];
  const originalDeleteMethods = models.map((model) => model.deleteMany);
  const originalCustomerFindById = Customer.findById;
  const originalVehicleFind = Vehicle.find;
  const queries = new Map();
  let response;
  const customer = { deleteOne: async () => {} };

  Customer.findById = async () => customer;
  Vehicle.find = () => ({
    select: () => ({
      lean: async () => [{ _id: 'vehicle-1' }],
    }),
  });
  models.forEach((model) => {
    model.deleteMany = async (filter) => {
      queries.set(model, filter);
      return { deletedCount: 1 };
    };
  });

  try {
    await customerController.deleteCustomer(
      { params: { customerId: 'customer-1' } },
      { json: (body) => { response = body; } },
    );
  } finally {
    models.forEach((model, index) => {
      model.deleteMany = originalDeleteMethods[index];
    });
    Customer.findById = originalCustomerFindById;
    Vehicle.find = originalVehicleFind;
  }

  assert.deepEqual(response, { message: 'Customer deleted successfully', customerId: 'customer-1' });
  assert.deepEqual(queries.get(Trip), {
    $or: [
      { customer: 'customer-1' },
      { vehicle: { $in: ['vehicle-1'] } },
    ],
  });
  assert.deepEqual(queries.get(Leave), {
    $or: [
      { customer: 'customer-1' },
      { vehicle: { $in: ['vehicle-1'] } },
    ],
  });
  assert.deepEqual(queries.get(VehicleHistory), {
    $or: [
      { customer: 'customer-1' },
      { vehicles: { $in: ['vehicle-1'] } },
    ],
  });
  assert.deepEqual(queries.get(MonthlyVerificationArchive), { customer: 'customer-1' });
});
