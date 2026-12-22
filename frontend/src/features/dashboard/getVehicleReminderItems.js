import { daysUntil, reminderStatusText } from '@kps/shared';
import { getMaintenanceReminderAlerts } from './maintenanceReminderAlerts';

export function getVehicleReminderItems(vehicles = [], {
  includeExpiryReminders = true,
  includeMaintenanceReminders = true,
  latestTripKmByVehicle = {},
  latestOdometerByVehicle = {},
} = {}) {
  const expiryReminders = includeExpiryReminders
    ? vehicles.flatMap((vehicle) => (
      Object.entries(vehicle.documentReminders || {})
        .filter(([, reminder]) => {
          if (!reminder?.expiryDate) return false;
          const remaining = daysUntil(reminder.expiryDate);
          const customer = vehicle.customer;
          const reminderDays = Number(customer?.reminderDays ?? vehicle.customerReminderDays);
          const threshold = Number.isInteger(reminderDays) && reminderDays >= 0 ? reminderDays : 30;
          return remaining <= threshold;
        })
        .map(([key, reminder]) => ({
          key: `document-${vehicle._id}-${key}`,
          type: 'document',
          vehicleNumber: vehicle.vehicleNumber,
          itemName: reminder.label || key,
          statusText: `${new Date(reminder.expiryDate).toLocaleDateString('en-IN')} (${reminderStatusText(reminder.expiryDate)})`,
        }))
    ))
    : [];
  const maintenanceReminders = includeMaintenanceReminders
    ? getMaintenanceReminderAlerts(
      vehicles,
      latestTripKmByVehicle,
      latestOdometerByVehicle
    ).map((alert) => {
      const unit = alert.measure === 'trip' ? ' (Trip KM)' : '';
      return {
        key: `maintenance-${alert.key}`,
        type: 'maintenance',
        vehicleNumber: alert.vehicleNumber,
        itemName: alert.componentName,
        statusText: alert.overdue
          ? `Overdue by ${Math.abs(alert.remainingKm).toLocaleString()} km${unit}`
          : `Due in ${alert.remainingKm.toLocaleString()} km${unit}`,
      };
    })
    : [];

  return [...expiryReminders, ...maintenanceReminders];
}
