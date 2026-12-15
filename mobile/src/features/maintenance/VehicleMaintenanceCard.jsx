import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Button, Card, ComboBox, ErrorText, Field, Input, Muted } from '../../ui';
import { api, errorMessage } from '../../api';
import { spacing } from '../../theme';
import VehicleTyreDetails from '../expenses/VehicleTyreDetails';
import VehicleWarrantyDetails from './VehicleWarrantyDetails';
import { CumulativeTripKmBox, useVehicleMonthlyTripRows } from './TripKm';

const compactInputStyle = { paddingHorizontal: spacing.sm, paddingVertical: 6, fontSize: 14, minHeight: 36 };

const STANDARD_COMPONENTS = [
  'Engine Oil',
  'Gear Oil',
  'Clutch Oil',
  'Crown Oil',
  'Wheel Grease',
  'Tyre Powder',
];

function toText(value) {
  return value == null ? '' : String(value);
}

function componentRow(name, component, isStandard) {
  return {
    name,
    startingOdometerKm: toText(component.startingOdometerKm),
    startingTripKm: toText(component.startingTripKm),
    expectedKm: toText(component.expectedKm),
    reminderKm: toText(component.reminderKm),
    isStandard,
  };
}

function maintenanceRows(components = []) {
  const byName = new Map(components.map((component) => [String(component.name || '').trim().toLowerCase(), component]));
  byName.delete('battery');
  const standardRows = STANDARD_COMPONENTS.map((name) => {
    const component = byName.get(name.toLowerCase()) || {};
    byName.delete(name.toLowerCase());
    return componentRow(name, component, true);
  });
  const customRows = [...byName.values()].map((component) => componentRow(String(component.name || '').trim(), component, false));
  return [...standardRows, ...customRows];
}

function numberOrNull(value) {
  return value === '' ? null : Number(value);
}

function usedKm(component, currentOdometer) {
  if (component.startingOdometerKm === '' || currentOdometer == null) return null;
  const usage = Number(currentOdometer) - Number(component.startingOdometerKm);
  return Number.isFinite(usage) && usage >= 0 ? usage : null;
}

// Trip KM till now needs a starting trip KM value; until one is entered it shows the placeholder.
function tripKmTillNow(component, latestCumulativeTripKm) {
  if (latestCumulativeTripKm == null || component.startingTripKm === '') return null;
  const usage = Number(latestCumulativeTripKm) - Number(component.startingTripKm);
  return Number.isFinite(usage) && usage >= 0 ? usage : null;
}

function digitsOnly(value) {
  return value.replace(/\D/g, '');
}

function displayKm(value) {
  return value == null ? '' : String(Math.round(value));
}

export default function VehicleMaintenanceCard({ vehicles, onVehicleUpdated }) {
  const [selectedVehicleId, setSelectedVehicleId] = useState('');
  const vehicle = vehicles.find((entry) => String(entry._id) === selectedVehicleId);
  const [components, setComponents] = useState([]);
  const [newName, setNewName] = useState('');
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const { latestCumulativeTripKm } = useVehicleMonthlyTripRows(vehicle?._id);

  useEffect(() => {
    setSelectedVehicleId((currentId) => (
      vehicles.some((entry) => String(entry._id) === String(currentId))
        ? currentId
        : String(vehicles[0]?._id || '')
    ));
  }, [vehicles]);

  useEffect(() => {
    setComponents(maintenanceRows(vehicle?.maintenanceComponents));
    setNewName('');
    setEditing(false);
    setError('');
    setMessage('');
  }, [vehicle?._id, vehicle?.maintenanceComponents]);

  function updateComponent(index, field, value) {
    setComponents((current) => current.map((component, rowIndex) => (
      rowIndex === index ? { ...component, [field]: value } : component
    )));
  }

  function cancelEdit() {
    setComponents(maintenanceRows(vehicle?.maintenanceComponents));
    setNewName('');
    setEditing(false);
    setError('');
  }

  function addComponent() {
    const name = newName.trim();
    if (!name) return;
    if (name.toLowerCase() === 'battery') {
      setError('Battery is not available as a maintenance component.');
      return;
    }
    if (components.some((component) => component.name.toLowerCase() === name.toLowerCase())) {
      setError('That maintenance component is already listed.');
      return;
    }
    setComponents((current) => [...current, {
      name,
      startingOdometerKm: '',
      startingTripKm: '',
      expectedKm: '',
      reminderKm: '',
      isStandard: false,
    }]);
    setNewName('');
    setError('');
  }

  async function save() {
    if (!vehicle) return;
    const names = components.map((component) => component.name.trim().toLowerCase());
    if (names.some((name, index) => !name || names.indexOf(name) !== index)) {
      setError('Each maintenance component must have a unique name.');
      return;
    }
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const response = await api.updateVehicleMaintenance(vehicle._id, components.map((component) => ({
        name: component.name.trim(),
        startingOdometerKm: numberOrNull(component.startingOdometerKm),
        startingTripKm: numberOrNull(component.startingTripKm),
        expectedKm: numberOrNull(component.expectedKm),
        reminderKm: numberOrNull(component.reminderKm),
      })));
      onVehicleUpdated?.(response.data.vehicle);
      setEditing(false);
      setMessage('Vehicle maintenance reminders saved.');
    } catch (err) {
      setError(errorMessage(err, 'Failed to save vehicle maintenance.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Card title="Vehicle Maintenance">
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
      {!vehicle ? <Muted>Select a vehicle to view maintenance details.</Muted> : (
        <View>
          <CumulativeTripKmBox latestCumulativeTripKm={latestCumulativeTripKm} />
          <Muted style={{ marginBottom: spacing.md }}>
            Till now KM is calculated from the latest odometer reading and the latest cumulative trip KM.
          </Muted>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
            {components.map((component, index) => (
              <View
                key={`${component.name}-${index}`}
                style={{ width: '100%', padding: spacing.sm, borderWidth: 1, borderColor: '#d5e0e7', borderRadius: 8 }}
              >
                {component.isStandard ? (
                  <Muted style={{ color: '#152936', fontWeight: '700', marginBottom: spacing.xs }}>{component.name}</Muted>
                ) : (
                  <Field label="Component Name" style={styles.fullField}>
                    <Input
                      value={component.name}
                      editable={editing}
                      maxLength={50}
                      onChangeText={(value) => updateComponent(index, 'name', value)}
                      style={compactInputStyle}
                    />
                  </Field>
                )}
                <View style={styles.fieldRow}>
                  <Field label="Starting Odometer (km)" style={styles.rowField}>
                    <Input
                      value={component.startingOdometerKm}
                      editable={editing}
                      keyboardType="number-pad"
                      onChangeText={(value) => updateComponent(index, 'startingOdometerKm', digitsOnly(value))}
                      style={compactInputStyle}
                    />
                  </Field>
                  <Field label="Starting Trip KM" style={styles.rowField}>
                    <Input
                      value={component.startingTripKm}
                      editable={editing}
                      keyboardType="number-pad"
                      onChangeText={(value) => updateComponent(index, 'startingTripKm', digitsOnly(value))}
                      style={compactInputStyle}
                    />
                  </Field>
                </View>
                <View style={styles.fieldRow}>
                  <Field label="Till now KM (ODO)" style={styles.rowField}>
                    <Input
                      value={displayKm(usedKm(component, vehicle.lastKnownOdometer))}
                      editable={false}
                      placeholder="Calculated automatically"
                      style={compactInputStyle}
                    />
                  </Field>
                  <Field label="Till now Trip KM" style={styles.rowField}>
                    <Input
                      value={displayKm(tripKmTillNow(component, latestCumulativeTripKm))}
                      editable={false}
                      placeholder="Calculated automatically"
                      style={compactInputStyle}
                    />
                  </Field>
                </View>
                <View style={styles.fieldRow}>
                  <Field label="Expected KM" style={styles.rowField}>
                    <Input
                      value={component.expectedKm}
                      editable={editing}
                      keyboardType="number-pad"
                      onChangeText={(value) => updateComponent(index, 'expectedKm', value.replace(/\D/g, ''))}
                      style={compactInputStyle}
                    />
                  </Field>
                  <Field label="Reminder KM" style={styles.rowField}>
                    <Input
                      value={component.reminderKm}
                      editable={editing}
                      keyboardType="number-pad"
                      onChangeText={(value) => updateComponent(index, 'reminderKm', value.replace(/\D/g, ''))}
                      style={compactInputStyle}
                    />
                  </Field>
                </View>
              </View>
            ))}
          </View>
          {editing && (
            <Field label="Manual Entry" style={styles.fullField}>
              <Input
                value={newName}
                onChangeText={setNewName}
                placeholder="Enter component name"
                maxLength={50}
                style={compactInputStyle}
              />
            </Field>
          )}
          <ErrorText>{error}</ErrorText>
          {message ? <Muted style={{ marginVertical: spacing.sm, color: '#1a7f4b' }}>{message}</Muted> : null}
          <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm }}>
            {editing ? (
              <>
                <Button title="Add Component" variant="secondary" onPress={addComponent} style={{ flex: 1 }} />
                <Button title="Cancel" variant="secondary" onPress={cancelEdit} disabled={saving} style={{ flex: 1 }} />
                <Button title="Save" onPress={save} loading={saving} style={{ flex: 1 }} />
              </>
            ) : <Button title="Edit" onPress={() => { setMessage(''); setEditing(true); }} />}
          </View>
        </View>
      )}
      </Card>
      {vehicle ? <VehicleWarrantyDetails vehicle={vehicle} onVehicleUpdated={onVehicleUpdated} /> : null}
      {vehicle ? <VehicleTyreDetails vehicle={vehicle} onVehicleUpdated={onVehicleUpdated} /> : null}
    </>
  );
}

const styles = {
  fieldRow: { flexDirection: 'row', gap: spacing.sm },
  rowField: { flex: 1, marginBottom: spacing.sm },
  fullField: { marginBottom: spacing.sm },
};
