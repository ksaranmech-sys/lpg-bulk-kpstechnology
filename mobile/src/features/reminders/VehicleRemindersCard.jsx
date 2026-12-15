import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { AccordionCard, Card, ComboBox, Muted } from '../../ui';
import { spacing } from '../../theme';
import { VehicleMonthlyTripKm } from '../maintenance/TripKm';
import ReminderEditor from './ReminderEditor';

export default function VehicleRemindersCard({ vehicles, onVehicleUpdated }) {
  const [selectedVehicleId, setSelectedVehicleId] = useState('');

  useEffect(() => {
    setSelectedVehicleId((currentId) => (
      vehicles.some((entry) => String(entry._id) === String(currentId))
        ? currentId
        : String(vehicles[0]?._id || '')
    ));
  }, [vehicles]);

  const vehicle = vehicles.find((entry) => String(entry._id) === selectedVehicleId);

  return (
    <Card title="Reminder / Expiry Dates">
      <ComboBox
        label="Select Vehicle"
        value={selectedVehicleId}
        options={vehicles.map((entry) => ({
          value: String(entry._id),
          label: `${entry.vehicleNumber}${entry.driverName ? ` | ${entry.driverName}` : ''}`,
        }))}
        onChange={setSelectedVehicleId}
        placeholder="Type or select vehicle"
      />
      {vehicle ? (
        <>
          <View style={{ marginTop: spacing.md }}>
            <ReminderEditor vehicle={vehicle} onSaved={onVehicleUpdated} variant="status" title="" />
          </View>
          <AccordionCard title="Monthly Trip KM" style={{ marginTop: spacing.md }}>
            <VehicleMonthlyTripKm vehicleId={vehicle._id} />
          </AccordionCard>
        </>
      ) : <Muted style={{ marginTop: spacing.sm }}>Select a vehicle to view reminder and expiry dates.</Muted>}
    </Card>
  );
}
