import React, { useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { currentMonth, formatDate } from '@kps/shared';
import { AccordionCard, Button, ComboBox, Muted, NavRow, Select } from '../../ui';
import { spacing } from '../../theme';
import { MONTH_NUMBER_OPTIONS, driverWorkedInMonth, yearOptions } from '../salary/months';

// Port of the web Vehicle & Driver List: one row per driver - vehicles can carry several drivers
// (one per date range) and drivers without a vehicle are listed at the end.
// Selecting a vehicle narrows the list to that vehicle's drivers; an empty selection shows everything.
// The Month/Year selectors show only the drivers working in that month (web uses a month input).
export default function DriversList({ customerId, data, canAdd, embedded = false }) {
  const router = useRouter();
  const [selectedVehicleId, setSelectedVehicleId] = useState('');
  const [activeMonth, setActiveMonth] = useState(currentMonth);
  const [activeYear, activeMonthNumber] = activeMonth.split('-');
  const vehicles = data?.vehicles || [];
  // Deactivated accounts stay listed (tagged) - they were the vehicle's driver for earlier dates.
  const drivers = (data?.users || []).filter((item) => item.role === 'vehicle_user' && driverWorkedInMonth(item, activeMonth));
  const vehicleIds = new Set(vehicles.map((vehicle) => String(vehicle._id)));
  const unassignedDrivers = drivers.filter((entry) => !entry.vehicle || !vehicleIds.has(String(entry.vehicle)));
  const selectedVehicle = vehicles.find((vehicle) => String(vehicle._id) === selectedVehicleId);
  const visibleVehicles = selectedVehicle ? [selectedVehicle] : vehicles;
  const visibleUnassigned = selectedVehicle ? [] : unassignedDrivers;
  const driverLine = (driver) => {
    const dates = `${driver.joiningDate ? formatDate(driver.joiningDate) : 'Not set'}${driver.resigningDate ? ` - ${formatDate(driver.resigningDate)}` : ''}`;
    const name = `${driver.displayName || driver.name || 'Unnamed driver'}${driver.isActive === false ? ' (inactive)' : ''}`;
    return `${name} | ${driver.mobileNumber || 'No phone'}\n${driver.username} | Joining Date: ${dates}`;
  };

  const body = (
    <>
      <ComboBox
        label="Select Vehicle"
        value={selectedVehicleId}
        options={vehicles.map((vehicle) => ({ value: String(vehicle._id), label: vehicle.vehicleNumber }))}
        onChange={setSelectedVehicleId}
        placeholder="Type or select vehicle (blank = all)"
      />
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        <View style={{ flex: 1 }}>
          <Select
            label="Month"
            value={activeMonthNumber}
            options={MONTH_NUMBER_OPTIONS}
            onChange={(month) => { if (month) setActiveMonth(`${activeYear}-${month}`); }}
            placeholder="Select month"
            dropdown
          />
        </View>
        <View style={{ flex: 1 }}>
          <Select
            label="Year"
            value={activeYear}
            options={yearOptions()}
            onChange={(year) => { if (year) setActiveMonth(`${year}-${activeMonthNumber}`); }}
            placeholder="Select year"
            dropdown
          />
        </View>
      </View>
      {canAdd ? (
        <Button title="Add Driver" onPress={() => router.push(`/drivers/new?customerId=${customerId}`)} style={{ marginBottom: spacing.sm }} />
      ) : null}
      {vehicles.length === 0 && unassignedDrivers.length === 0 ? <Muted>No vehicles or drivers found.</Muted> : null}
      {visibleVehicles.map((vehicle) => {
        const vehicleDrivers = drivers
          .filter((entry) => String(entry.vehicle) === String(vehicle._id))
          .sort((a, b) => new Date(a.joiningDate || 0) - new Date(b.joiningDate || 0));
        if (!vehicleDrivers.length) {
          return <NavRow key={vehicle._id} title={`${vehicle.vehicleNumber} | ${vehicle.corporation || 'No corporation'}`} subtitle="Unassigned vehicle" />;
        }
        return vehicleDrivers.map((driver) => {
          const driverId = driver.id || driver._id;
          return (
            <NavRow
              key={`${vehicle._id}-${driverId}`}
              title={`${vehicle.vehicleNumber} | ${vehicle.corporation || 'No corporation'}`}
              subtitle={driverLine(driver)}
              onPress={() => router.push(`/drivers/${customerId}/${driverId}`)}
            />
          );
        });
      })}
      {visibleUnassigned.map((driver) => {
        const driverId = driver.id || driver._id;
        return (
          <NavRow
            key={`unassigned-${driverId}`}
            title="No vehicle"
            subtitle={driverLine(driver)}
            onPress={() => router.push(`/drivers/${customerId}/${driverId}`)}
          />
        );
      })}
      <Muted style={{ marginTop: spacing.sm }}>Tap a driver for the salary, trips, leaves, expenses and reminders.</Muted>
    </>
  );

  if (embedded) return body;
  return <AccordionCard title="Vehicle & Driver List">{body}</AccordionCard>;
}
