import { getVehicleReminderItems } from './getVehicleReminderItems';

const vehicles = [{
  _id: 'vehicle-1',
  vehicleNumber: 'KA01AB1234',
  documentReminders: {
    insurance: { label: 'Insurance', expiryDate: '2000-01-01' },
  },
  lastKnownOdometer: 14501,
  maintenanceComponents: [{
    name: 'Engine Oil',
    startingOdometerKm: 10000,
    expectedKm: 5000,
    reminderKm: 500,
  }],
}];

test('combines expiring document and maintenance reminders for the reminder center', () => {
  const reminders = getVehicleReminderItems(vehicles);

  expect(reminders).toHaveLength(2);
  expect(reminders[0]).toMatchObject({
    type: 'document',
    vehicleNumber: 'KA01AB1234',
    itemName: 'Insurance',
  });
  expect(reminders[1]).toMatchObject({
    type: 'maintenance',
    vehicleNumber: 'KA01AB1234',
    itemName: 'Engine Oil',
    statusText: 'Due in 499 km',
  });
});

test('can exclude document reminders when the current view only exposes maintenance alerts', () => {
  const reminders = getVehicleReminderItems(vehicles, { includeExpiryReminders: false });

  expect(reminders).toHaveLength(1);
  expect(reminders[0].type).toBe('maintenance');
});

test('shows component details when the configured reminder threshold is reached', () => {
  const [reminder] = getVehicleReminderItems([{
    _id: 'vehicle-2',
    vehicleNumber: 'KA02CD5678',
    lastKnownOdometer: 1800,
    maintenanceComponents: [{
      name: 'Engine Oil',
      startingOdometerKm: 799,
      expectedKm: 2000,
      reminderKm: 1000,
    }],
  }], { includeExpiryReminders: false });

  expect(reminder).toMatchObject({
    type: 'maintenance',
    vehicleNumber: 'KA02CD5678',
    itemName: 'Engine Oil',
    statusText: 'Due in 999 km',
  });
});
