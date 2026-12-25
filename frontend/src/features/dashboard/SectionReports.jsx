import React from 'react';
import { daysUntil, formatMonthLabel } from '@kps/shared';
import { ALL_PERIODS } from './SectionReport';
import { getMaintenanceReminderAlerts } from './maintenanceReminderAlerts';

// Reminders due within 30 days (or overdue) and maintenance that is due or overdue print in red.
const DUE_ROW_STYLE = { color: '#c62828', fontWeight: 700 };

function formatDate(value) {
  return value ? new Date(value).toLocaleDateString('en-IN') : '-';
}

function formatNumber(value) {
  return value == null || value === '' ? '-' : Number(value).toLocaleString('en-IN');
}

function usedOdometerKm(component, currentOdometer) {
  if (component.startingOdometerKm == null || currentOdometer == null) return null;
  const usage = Number(currentOdometer) - Number(component.startingOdometerKm);
  return Number.isFinite(usage) && usage >= 0 ? usage : null;
}

function usedTripKm(component, latestTripKm) {
  if (component.startingTripKm == null || latestTripKm == null) return null;
  const usage = Number(latestTripKm) - Number(component.startingTripKm);
  return Number.isFinite(usage) && usage >= 0 ? usage : null;
}

function splitStartingValues(component) {
  const odometer = formatNumber(component.startingOdometerKm);
  const trip = formatNumber(component.startingTripKm);
  return `${odometer} / ${trip}`;
}

function splitTillNowValues(component, vehicle, latestTripKm, latestOdometer) {
  const odometer = formatNumber(usedOdometerKm(
    component,
    latestOdometer ?? vehicle.lastKnownOdometer
  ));
  const trip = formatNumber(usedTripKm(component, latestTripKm));
  return `${odometer} / ${trip}`;
}

function VehicleHeading({ vehicle }) {
  return <h3 style={{ margin: '0 0 6px' }}>{vehicle.vehicleNumber}</h3>;
}

function EmptyLine() {
  return <p style={{ margin: '0 0 12px', color: '#666' }}>No details recorded.</p>;
}

export function filterTripRowsByPeriod(rows, year, month) {
  return rows.filter((row) => (
    row.monthKey.startsWith(`${year}-`) && (month === ALL_PERIODS || row.monthKey === `${year}-${month}`)
  ));
}

export function WarrantyReport({ vehicles }) {
  return vehicles.map((vehicle) => (
    <section key={String(vehicle._id)} className="kps-section-report-vehicle">
      <VehicleHeading vehicle={vehicle} />
      {(vehicle.warrantyDetails || []).length === 0 ? <EmptyLine /> : (
        <table>
          <thead>
            <tr><th>Name</th><th>Installation Date</th><th>Warranty Period</th><th>Odometer Reading</th></tr>
          </thead>
          <tbody>
            {vehicle.warrantyDetails.map((detail, index) => (
              <tr key={`${detail.name}-${index}`}>
                <td>{detail.name || '-'}</td>
                <td>{formatDate(detail.installationDate)}</td>
                <td>{detail.warrantyPeriod || '-'}</td>
                <td>{formatNumber(detail.odometerReading)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  ));
}

export function ReminderReport({ vehicles, dueOnly = false }) {
  return vehicles.map((vehicle) => {
    const customer = vehicle.customer;
    const configuredDays = Number(customer?.reminderDays ?? vehicle.customerReminderDays);
    const reminderThreshold = Number.isInteger(configuredDays) && configuredDays >= 0
      ? configuredDays
      : 30;
    const reminders = Object.entries(vehicle.documentReminders || {})
      .filter(([, reminder]) => {
        if (!reminder?.expiryDate) return false;
        if (!dueOnly) return true;
        return daysUntil(reminder.expiryDate) <= reminderThreshold;
      });
    return (
      <section key={String(vehicle._id)} className="kps-section-report-vehicle">
        <VehicleHeading vehicle={vehicle} />
        {reminders.length === 0 ? <EmptyLine /> : (
          <table>
            <thead>
              <tr><th>Document</th><th>Expiry Date</th></tr>
            </thead>
            <tbody>
              {reminders.map(([key, reminder]) => (
                <tr
                  key={key}
                  style={daysUntil(reminder.expiryDate) <= (dueOnly ? reminderThreshold : 30)
                    ? DUE_ROW_STYLE
                    : undefined}
                >
                  <td>{reminder.label || key}</td>
                  <td>{formatDate(reminder.expiryDate)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      );
  });
}

export function MaintenanceReport({
  vehicles,
  latestTripKmByVehicle = {},
  latestOdometerByVehicle = {},
  dueOnly = false,
}) {
  const alertKeys = new Set(getMaintenanceReminderAlerts(
    vehicles,
    latestTripKmByVehicle,
    latestOdometerByVehicle
  ).map((alert) => alert.key));
  return vehicles.map((vehicle) => {
    const components = dueOnly
      ? (vehicle.maintenanceComponents || []).filter((component) => {
        const base = `${vehicle._id}-${component.name}`;
        return alertKeys.has(base) || alertKeys.has(`${base}-trip`);
      })
      : (vehicle.maintenanceComponents || []);
    return (
    <section key={String(vehicle._id)} className="kps-section-report-vehicle">
      <VehicleHeading vehicle={vehicle} />
      {components.length === 0 ? <EmptyLine /> : (
        <table>
          <thead>
            <tr>
              <th>Component</th>
              <th>Starting Odo (KM) / Starting Cumulative Trip KM</th>
              <th>Till now KM (ODO) / Trip KM</th>
              <th>Expected KM</th>
              <th>Reminder KM</th>
            </tr>
          </thead>
          <tbody>
            {components.map((component, index) => {
              const base = `${vehicle._id}-${component.name}`;
              const isDue = alertKeys.has(base) || alertKeys.has(`${base}-trip`);
              const latestTripKm = latestTripKmByVehicle[vehicle._id];
              const latestOdometer = latestOdometerByVehicle[vehicle._id];
              return (
                <tr key={`${component.name}-${index}`} style={isDue ? DUE_ROW_STYLE : undefined}>
                  <td>{component.name || '-'}</td>
                  <td>{splitStartingValues(component)}</td>
                  <td>{splitTillNowValues(component, vehicle, latestTripKm, latestOdometer)}</td>
                  <td>{formatNumber(component.expectedKm)}</td>
                  <td>{formatNumber(component.reminderKm)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
    );
  });
}

export function TyreReport({ vehicles }) {
  return vehicles.map((vehicle) => {
    const tyres = [...(vehicle.tyres || [])]
      .filter((tyre) => tyre.tyreNumber || tyre.tyreNumber2)
      .sort((a, b) => Number(a.position) - Number(b.position));
    return (
      <section key={String(vehicle._id)} className="kps-section-report-vehicle">
        <VehicleHeading vehicle={vehicle} />
        {tyres.length === 0 ? <EmptyLine /> : (
          <table>
            <thead>
              <tr><th>Position</th><th>Tyre Number</th><th>Second Tyre Number</th><th>Installed Odometer (km)</th><th>Expected Mileage (km)</th></tr>
            </thead>
            <tbody>
              {tyres.map((tyre) => (
                <tr key={tyre.position}>
                  <td>{tyre.position}</td>
                  <td>{tyre.tyreNumber || '-'}</td>
                  <td>{tyre.tyreNumber2 || '-'}</td>
                  <td>{formatNumber(tyre.installedOdometerKm ?? tyre.odometerKm)}</td>
                  <td>{formatNumber(tyre.expectedMileageKm)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    );
  });
}

// tripRowsByVehicle: [{ vehicle, rows }] where rows are buildMonthlyTripKmRows output.
// monthKeys: the 'YYYY-MM' months to include, in any order.
export function TripKmReport({ tripRowsByVehicle, monthKeys }) {
  return tripRowsByVehicle.map(({ vehicle, rows }) => {
    const filtered = rows.filter((row) => monthKeys.includes(row.monthKey));
    return (
      <section key={String(vehicle._id)} className="kps-section-report-vehicle">
        <VehicleHeading vehicle={vehicle} />
        {filtered.length === 0 ? <EmptyLine /> : (
          <table>
            <thead>
              <tr><th>Month</th><th>Trips</th><th>Monthly Trip KM</th><th>Cumulative Trip KM</th></tr>
            </thead>
            <tbody>
              {[...filtered].reverse().map((row) => (
                <tr key={row.monthKey}>
                  <td>{formatMonthLabel(row.monthKey)}</td>
                  <td>{row.tripCount}</td>
                  <td>{Math.round(row.km)} km</td>
                  <td>{Math.round(row.cumulativeKm)} km</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    );
  });
}
