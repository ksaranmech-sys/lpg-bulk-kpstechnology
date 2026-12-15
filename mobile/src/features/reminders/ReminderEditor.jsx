import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { expiresWithin30Days, isExpired, reminderStatusText, toDateInputValue } from '@kps/shared';
import { api, errorMessage } from '../../api';
import { Button, Card, DateField, ErrorText, Muted } from '../../ui';
import { colors, spacing } from '../../theme';
import { ReminderDaySummary, ReminderSummary, reminderDayStatus } from './ReminderSummary';

// variant="status" mirrors web VehicleReminderEditor; variant="days" mirrors the admin driver page.
// An empty title renders the body without its own Card so callers can supply the container.
// Saves { documentReminders: { key: { expiryDate } } }.
export default function ReminderEditor({ vehicle, onSaved, variant = 'status', title = 'Reminder / Expiry Dates' }) {
  const [reminderDates, setReminderDates] = useState({});
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!vehicle) return;
    setReminderDates(Object.fromEntries(
      Object.entries(vehicle.documentReminders || {}).map(([key, reminder]) => [
        key,
        reminder.expiryDate ? toDateInputValue(reminder.expiryDate) : '',
      ])
    ));
    setDirty(false);
  }, [vehicle]);

  async function save() {
    if (!vehicle) return;
    setSaving(true);
    setMessage('');
    setError('');
    try {
      const res = await api.updateVehicleReminderDates(vehicle._id, {
        documentReminders: Object.fromEntries(
          Object.entries(reminderDates).map(([key, value]) => [key, { expiryDate: value || null }])
        ),
      });
      onSaved(res.data.vehicle);
      setDirty(false);
      setMessage('Reminder dates saved.');
    } catch (err) {
      setError(errorMessage(err, 'Failed to save reminder dates'));
    } finally {
      setSaving(false);
    }
  }

  if (!vehicle) return null;
  const statusFor = variant === 'days' ? reminderDayStatus : reminderStatusText;

  const body = (
    <>
      {variant === 'days'
        ? <ReminderDaySummary reminders={vehicle.documentReminders} />
        : <ReminderSummary reminders={vehicle.documentReminders} />}
      {Object.entries(vehicle.documentReminders || {}).map(([key, reminder]) => {
        const expired = isExpired(reminder.expiryDate);
        const soon = !expired && expiresWithin30Days(reminder.expiryDate);
        return (
          <View key={key} style={[styles.row, expired && styles.rowExpired, soon && styles.rowSoon]}>
            <View style={styles.inputRow}>
              <Text style={styles.rowTitle}>{reminder.label || key}</Text>
              <View style={styles.dateField}>
                <DateField
                  value={reminderDates[key] || ''}
                  onChange={(value) => {
                    setReminderDates((current) => ({ ...current, [key]: value }));
                    setDirty(true);
                    setMessage('');
                  }}
                  fieldStyle={styles.compactField}
                  inputStyle={styles.compactDateInput}
                  textStyle={styles.compactDateText}
                />
              </View>
            </View>
            <Text style={{ color: expired ? colors.danger : colors.muted, fontSize: 13, marginTop: spacing.xs }}>
              {statusFor(reminder.expiryDate)}
            </Text>
          </View>
        );
      })}
      <ErrorText>{error}</ErrorText>
      {message ? <Muted style={{ color: colors.success, marginTop: spacing.sm }}>{message}</Muted> : null}
      {dirty && (
        <Button title="Save Reminder Dates" onPress={save} loading={saving} style={{ marginTop: spacing.md }} />
      )}
    </>
  );

  return title ? <Card title={title}>{body}</Card> : <View>{body}</View>;
}

const styles = StyleSheet.create({
  row: {
    padding: spacing.sm,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.sm,
    backgroundColor: '#fff',
  },
  rowExpired: { backgroundColor: '#ffe5e5' },
  rowSoon: { backgroundColor: '#fff4bf' },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  rowTitle: { flex: 1, fontWeight: '700', color: colors.ink },
  dateField: { width: '48%' },
  compactField: { marginBottom: 0 },
  compactDateInput: { paddingHorizontal: spacing.sm, paddingVertical: spacing.sm },
  compactDateText: { fontSize: 13 },
});
