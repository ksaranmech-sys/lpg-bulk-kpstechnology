import { getVehicleReminderItems } from './getVehicleReminderItems';

function dateOffsetByDays(days) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
}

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

test('includes expired documents and those expiring in under 30 days, but excludes day 30', () => {
  const reminders = getVehicleReminderItems([{
    _id: 'vehicle-3',
    vehicleNumber: 'KA03EF9012',
    customerReminderDays: 29,
    documentReminders: {
      expired: { label: 'Expired Permit', expiryDate: dateOffsetByDays(-1) },
      in29Days: { label: 'Permit', expiryDate: dateOffsetByDays(29) },
      in30Days: { label: 'Insurance', expiryDate: dateOffsetByDays(30) },
    },
  }], { includeMaintenanceReminders: false });

  expect(reminders.map((reminder) => reminder.itemName)).toEqual(['Expired Permit', 'Permit']);
});

test('uses the customer-configured popup reminder days', () => {
  const reminders = getVehicleReminderItems([{
    _id: 'vehicle-4',
    vehicleNumber: 'KA04GH3456',
    customerReminderDays: 10,
    documentReminders: {
      in10Days: { label: 'Fitness', expiryDate: dateOffsetByDays(10) },
      in11Days: { label: 'Permit', expiryDate: dateOffsetByDays(11) },
    },
  }], { includeMaintenanceReminders: false });

  expect(reminders.map((reminder) => reminder.itemName)).toEqual(['Fitness']);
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
