function buildAlert(vehicle, component, measure, usedKm, expectedKm, reminderKm) {
  const remainingKm = expectedKm - usedKm;
  if (remainingKm >= reminderKm) return null;
  return {
    key: measure === 'trip' ? `${vehicle._id}-${component.name}-trip` : `${vehicle._id}-${component.name}`,
    vehicleNumber: vehicle.vehicleNumber,
    componentName: component.name,
    measure,
    remainingKm,
    overdue: remainingKm < 0,
  };
}

// latestTripKmByVehicle maps vehicle id to its latest cumulative trip KM.
export function getMaintenanceReminderAlerts(
  vehicles = [],
  latestTripKmByVehicle = {},
  latestOdometerByVehicle = {}
) {
  return vehicles.flatMap((vehicle) => (
    (vehicle.maintenanceComponents || []).flatMap((component) => {
      const expectedKm = Number(component.expectedKm);
      const reminderKm = Number(component.reminderKm);
      if (
        component.expectedKm == null
        || component.reminderKm == null
        || ![expectedKm, reminderKm].every(Number.isFinite)
        || expectedKm < 0
        || reminderKm < 0
      ) return [];

      const alerts = [];
      const currentOdometer = Number(
        latestOdometerByVehicle[vehicle._id] ?? vehicle.lastKnownOdometer
      );
      const startingOdometer = Number(component.startingOdometerKm);
      if (
        vehicle.lastKnownOdometer != null
        && component.startingOdometerKm != null
        && [currentOdometer, startingOdometer].every(Number.isFinite)
        && currentOdometer >= startingOdometer
      ) {
        alerts.push(buildAlert(vehicle, component, 'odo', currentOdometer - startingOdometer, expectedKm, reminderKm));
      }

      const latestTripKm = latestTripKmByVehicle[vehicle._id];
      const startingTripKm = Number(component.startingTripKm);
      if (
        latestTripKm != null
        && component.startingTripKm != null
        && [Number(latestTripKm), startingTripKm].every(Number.isFinite)
        && Number(latestTripKm) >= startingTripKm
      ) {
        alerts.push(buildAlert(vehicle, component, 'trip', Number(latestTripKm) - startingTripKm, expectedKm, reminderKm));
      }

      return alerts.filter(Boolean);
    })
  ));
}
