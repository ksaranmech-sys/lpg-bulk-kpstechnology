import { getMaintenanceReminderAlerts } from './maintenanceReminderAlerts';

test('alerts when remaining service kilometres are below the configured reminder buffer', () => {
  const vehicles = [{
    _id: 'vehicle-1',
    vehicleNumber: 'KA01AB1234',
    lastKnownOdometer: 14500,
    maintenanceComponents: [{
      name: 'Engine Oil',
      startingOdometerKm: 10000,
      expectedKm: 5000,
      reminderKm: 600,
    }],
  }];

  expect(getMaintenanceReminderAlerts(vehicles)).toEqual([{
    key: 'vehicle-1-Engine Oil',
    vehicleNumber: 'KA01AB1234',
    componentName: 'Engine Oil',
    measure: 'odo',
    remainingKm: 500,
    overdue: false,
  }]);
});

test('alerts on trip kilometres using the latest cumulative trip KM', () => {
  const vehicle = {
    _id: 'vehicle-1',
    vehicleNumber: 'KA01AB1234',
    lastKnownOdometer: null,
    maintenanceComponents: [{
      name: 'Tyre Rotation',
      startingTripKm: 1000,
      expectedKm: 5000,
      reminderKm: 600,
    }],
  };

  expect(getMaintenanceReminderAlerts([vehicle], { 'vehicle-1': 5500 })).toEqual([{
    key: 'vehicle-1-Tyre Rotation-trip',
    vehicleNumber: 'KA01AB1234',
    componentName: 'Tyre Rotation',
    measure: 'trip',
    remainingKm: 500,
    overdue: false,
  }]);
  expect(getMaintenanceReminderAlerts([vehicle], { 'vehicle-1': 5401 })[0]).toMatchObject({
    measure: 'trip',
    remainingKm: 599,
  });
});

test('raises no trip alert when the vehicle has no trip total or no starting trip KM', () => {
  const vehicle = {
    _id: 'vehicle-1',
    vehicleNumber: 'KA01AB1234',
    maintenanceComponents: [{
      name: 'Tyre Rotation',
      startingTripKm: null,
      expectedKm: 5000,
      reminderKm: 600,
    }],
  };

  expect(getMaintenanceReminderAlerts([vehicle], { 'vehicle-1': 9999 })).toEqual([]);
  vehicle.maintenanceComponents[0].startingTripKm = 1000;
  expect(getMaintenanceReminderAlerts([vehicle], {})).toEqual([]);
});

test('alerts only below the reminder threshold and keeps overdue components in the alert list', () => {
  const vehicle = {
    _id: 'vehicle-1',
    vehicleNumber: 'KA01AB1234',
    lastKnownOdometer: 14500,
    maintenanceComponents: [{
      name: 'Engine Oil',
      startingOdometerKm: 10000,
      expectedKm: 5000,
      reminderKm: 400,
    }],
  };
  expect(getMaintenanceReminderAlerts([vehicle])).toEqual([]);
  vehicle.lastKnownOdometer = 14600;
  expect(getMaintenanceReminderAlerts([vehicle])).toEqual([]);
  vehicle.lastKnownOdometer = 14601;
  expect(getMaintenanceReminderAlerts([vehicle])[0]).toMatchObject({
    remainingKm: 399,
    overdue: false,
  });
  vehicle.lastKnownOdometer = 15200;
  expect(getMaintenanceReminderAlerts([vehicle])[0]).toMatchObject({
    remainingKm: -200,
    overdue: true,
  });
});

test('uses a fresh odometer map even when the vehicle cache is stale', () => {
 const vehicle = {
   _id: 'vehicle-1',
   vehicleNumber: 'TN28BJ6378',
   lastKnownOdometer: null,
   maintenanceComponents: [{
     name: 'Engine Oil',
     startingOdometerKm: 110000,
     expectedKm: 80000,
     reminderKm: 5000,
   }],
 };

 expect(getMaintenanceReminderAlerts([vehicle], {}, {
   'vehicle-1': 1556575,
 })[0]).toMatchObject({
   measure: 'odo',
   remainingKm: -1366575,
   overdue: true,
 });
});

test('does not alert at the exact reminder threshold, including when both values are zero', () => {
  const vehicle = {
    _id: 'vehicle-1',
    vehicleNumber: 'KA01AB1234',
    lastKnownOdometer: 1000,
    maintenanceComponents: [{
      name: 'Engine Oil',
      startingOdometerKm: 1000,
      expectedKm: 0,
      reminderKm: 0,
    }],
  };

  expect(getMaintenanceReminderAlerts([vehicle])).toEqual([]);
});
