const { isDeepStrictEqual } = require('node:util');
const VehicleHistory = require('../models/VehicleHistory');

function captureVehicleSnapshot(vehicle, fields) {
  const values = vehicle.toObject({ depopulate: true });
  return Object.fromEntries(fields.map((field) => [field, values[field]]));
}

async function saveVehicleWithHistory(vehicle, before, changedBy, category) {
  const after = captureVehicleSnapshot(vehicle, Object.keys(before));
  if (isDeepStrictEqual(before, after)) {
    await vehicle.save();
    return;
  }

  const history = await VehicleHistory.create({
    customer: vehicle.customer,
    vehicles: [vehicle._id],
    category,
    before,
    after,
    changedBy: changedBy || null,
    eventDate: new Date(),
  });

  try {
    await vehicle.save();
  } catch (saveError) {
    await history.deleteOne();
    throw saveError;
  }
}

module.exports = { captureVehicleSnapshot, saveVehicleWithHistory };
