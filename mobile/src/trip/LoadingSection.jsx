import React, { useEffect, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import {
  formatDateTime,
  toDateInputValue,
  toDateTimeLocalInputValue,
  toTimeInputValue,
} from '@kps/shared';
import { api, assetToUploadFile, errorMessage } from '../api';
import { Button, Card, DateField, ErrorText, Field, Muted, NumberInput, PhotoPicker } from '../ui';
import { spacing } from '../theme';
import { ButtonRow, LocationPicker, SummaryChips } from './common';

function LoadingForm({ trip, meta, onSaved, onCancel }) {
  const [loadingLocation, setLocation] = useState(trip.loadingLocation || '');
  const [loadingDate, setDate] = useState(toDateInputValue(trip.loadingDate) || '');
  const [loadingWeightTons, setLoadingWeightTons] = useState(trip.loadingWeightTons != null ? String(trip.loadingWeightTons) : '');
  const [cleanerExpense, setCleanerExpense] = useState(trip.loadingExpense ? String(trip.loadingExpense) : '');
  const [turn, setTurn] = useState(trip.turnExpense ? String(trip.turnExpense) : '');
  const [parking, setParking] = useState(trip.parkingExpense ? String(trip.parkingExpense) : '');
  const [photo, setPhoto] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const entryMinDateTime = toDateTimeLocalInputValue(trip.entryMinDate);
  const entryMinDate = entryMinDateTime.slice(0, 10);
  const loadingOptions = Array.from(new Set((meta.routeKmTable || []).map((row) => row.loadingLocation).filter(Boolean)));

  async function submit() {
    setBusy(true);
    setError('');
    if (loadingWeightTons === '' || !Number.isFinite(Number(loadingWeightTons)) || Number(loadingWeightTons) <= 0) {
      setError('Loading weight is required and must be greater than 0.');
      setBusy(false);
      return;
    }
    if (!loadingDate) {
      setError('Loading date is required.');
      setBusy(false);
      return;
    }
    // Time of loading is optional: keep the saved time when the date is unchanged, otherwise
    // fall back to the entry time (same day as entry) or midnight.
    const savedDate = toDateInputValue(trip.loadingDate);
    const effectiveLoadingTime = (savedDate && loadingDate === savedDate && toTimeInputValue(trip.loadingDate))
      || (loadingDate === entryMinDate ? entryMinDateTime.slice(11, 16) : '00:00');
    try {
      await api.setLoadingDetailsWithPhoto(
        trip._id,
        {
          loadingLocation,
          loadingDate: new Date(`${loadingDate}T${effectiveLoadingTime}`).toISOString(),
          loadingWeightTons: loadingWeightTons === '' ? null : Number(loadingWeightTons),
          loadingExpense: Number(cleanerExpense || 0),
          turnExpense: Number(turn || 0),
          parkingExpense: Number(parking || 0),
        },
        assetToUploadFile(photo)
      );
      setPhoto(null);
      await onSaved();
    } catch (err) {
      setError(errorMessage(err, 'Failed to save loading details.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View>
      <ErrorText>{error}</ErrorText>
      <LocationPicker
        label="Loading Location"
        value={loadingLocation}
        onChange={setLocation}
        options={loadingOptions}
        placeholder="Select or enter loading location"
      />
      <DateField label="Date of Loading" value={loadingDate} onChange={setDate} min={toDateInputValue(trip.entryMinDate)} />
      <Field label="Loading Weight (tons) *"><NumberInput value={loadingWeightTons} onChangeText={setLoadingWeightTons} placeholder="e.g. 17.8" /></Field>
      <Field label="Loading Cleaner Expense (Rs)"><NumberInput value={cleanerExpense} onChangeText={setCleanerExpense} /></Field>
      <Field label="Turn (Rs)"><NumberInput value={turn} onChangeText={setTurn} /></Field>
      <Field label="Parking (Rs)"><NumberInput value={parking} onChangeText={setParking} /></Field>
      <PhotoPicker label="Parking Photo" asset={photo} onChange={setPhoto} />
      <ButtonRow>
        <Button title="Save" onPress={submit} loading={busy} disabled={!loadingDate} style={{ flex: 1 }} />
        {onCancel && <Button title="Cancel" variant="secondary" onPress={onCancel} disabled={busy} style={{ flex: 1 }} />}
      </ButtonRow>
    </View>
  );
}

function LoadingSummary({ trip, onEdit }) {
  return (
    <View>
      <SummaryChips
        items={[
          { value: trip.loadingLocation || '-' },
          { value: trip.loadingDate ? formatDateTime(trip.loadingDate) : '-', muted: true },
          { label: 'Cleaner', value: `Rs ${trip.loadingExpense || 0}` },
          { label: 'Turn', value: `Rs ${trip.turnExpense || 0}` },
          { label: 'Parking', value: `Rs ${trip.parkingExpense || 0}` },
        ]}
      />
      {trip.parkingPhoto?.url ? (
        <View style={styles.photoRow}>
          <Image source={{ uri: trip.parkingPhoto.url }} style={styles.thumb} />
          <Muted>Parking photo</Muted>
        </View>
      ) : null}
      {onEdit && <Button title="Edit" variant="secondary" onPress={onEdit} style={{ marginTop: spacing.md }} />}
    </View>
  );
}

// Start odometer is shared with the web and reminders/maintenance, so it can be corrected here too.
function StartOdometerField({ trip, reload, locked }) {
  const current = trip.startOdometerKm != null ? String(trip.startOdometerKm) : '';
  const [value, setValue] = useState(current);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => { setValue(current); }, [current]);

  async function save() {
    const number = Number(value);
    if (value === '' || !Number.isFinite(number) || number < 0) {
      setError('Start odometer must be a non-negative number.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await api.setStartOdometer(trip._id, number);
      await reload();
    } catch (err) {
      setError(errorMessage(err, 'Failed to save start odometer.'));
    } finally {
      setBusy(false);
    }
  }

  if (locked) {
    return <Muted>Start Odometer: {current ? `${current} km` : 'Not entered'}</Muted>;
  }
  return (
    <View style={{ marginBottom: spacing.md }}>
      <ErrorText>{error}</ErrorText>
      <Field label="Start Odometer (km)"><NumberInput value={value} onChangeText={setValue} placeholder="e.g. 166575" /></Field>
      <Button title="Save Start Odometer" variant="secondary" onPress={save} loading={busy} />
    </View>
  );
}

export default function LoadingSection({ trip, meta, reload, locked, onAdded = reload }) {
  const [editing, setEditing] = useState(false);
  const hasLoadingDetails = Boolean(trip.loadingLocation && trip.loadingDate);
  const showForm = !locked && (!hasLoadingDetails || editing);

  return (
    <Card title="Loading Details & Expenses">
      <StartOdometerField trip={trip} reload={reload} locked={locked} />
      {hasLoadingDetails && !showForm && (
        <LoadingSummary trip={trip} onEdit={locked ? null : () => setEditing(true)} />
      )}
      {showForm && (
        <LoadingForm
          trip={trip}
          meta={meta}
          onSaved={async () => { setEditing(false); await (hasLoadingDetails ? reload() : onAdded()); }}
          onCancel={hasLoadingDetails ? () => setEditing(false) : null}
        />
      )}
      {locked && !hasLoadingDetails && <Muted>No loading details added.</Muted>}
    </Card>
  );
}

const styles = StyleSheet.create({
  photoRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.md },
  thumb: { width: 56, height: 56, borderRadius: 8, backgroundColor: '#e2e8f0' },
});
