import { daysUntil, reminderStatusText } from '@kps/shared';
import { getMaintenanceReminderAlerts } from './maintenanceReminderAlerts';

export function getVehicleReminderItems(vehicles = [], {
  includeExpiryReminders = true,
  includeMaintenanceReminders = true,
} = {}) {
  const expiryReminders = includeExpiryReminders
    ? vehicles.flatMap((vehicle) => (
      Object.entries(vehicle.documentReminders || {})
        .filter(([, reminder]) => reminder?.expiryDate && daysUntil(reminder.expiryDate) < 30)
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
    ? getMaintenanceReminderAlerts(vehicles).map((alert) => ({
      key: `maintenance-${alert.key}`,
      type: 'maintenance',
      vehicleNumber: alert.vehicleNumber,
      itemName: alert.componentName,
      statusText: alert.overdue
        ? `Overdue by ${Math.abs(alert.remainingKm).toLocaleString()} km`
        : `Due in ${alert.remainingKm.toLocaleString()} km`,
    }))
    : [];

  return [...expiryReminders, ...maintenanceReminders];
}
