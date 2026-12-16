import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Platform, Text, View } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { useRouter } from 'expo-router';
import { currentMonth, formatMonthLabel, monthKey } from '@kps/shared';
import { api, errorMessage } from '../../api';
import { Button, Card, ComboBox, ErrorText, Loading, Muted, Select } from '../../ui';
import { colors, spacing } from '../../theme';
import { STATEMENT_FILE_TYPES, downloadStatementFile, statementMimeType } from './statementFiles';

// Same window as the web form: the current month and the last three months.
const MONTH_COUNT = 4;

function recentMonths(today = new Date()) {
  return Array.from({ length: MONTH_COUNT }, (_, index) => (
    monthKey(new Date(today.getFullYear(), today.getMonth() - index, 1))
  ));
}

async function fetchStatements(vehicleId, month) {
  const res = await api.listTripStatements({ vehicleId, month });
  return res.data.uploads || [];
}

// Port of the web "Trip Statement Upload" form: upload a statement, then create trips from it.
export default function TripStatementUploadCard({ vehicles, loading: vehiclesLoading }) {
  const router = useRouter();
  const months = useMemo(() => recentMonths(), []);
  const [selectedVehicleId, setSelectedVehicleId] = useState('');
  const [month, setMonth] = useState(currentMonth());
  const [file, setFile] = useState(null);
  const [statements, setStatements] = useState([]);
  const [loadingStatements, setLoadingStatements] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const vehicleId = vehicles.some((vehicle) => String(vehicle._id) === String(selectedVehicleId))
    ? String(selectedVehicleId)
    : String(vehicles[0]?._id || '');
  const busy = Boolean(saving || busyId);

  useEffect(() => {
    setSelectedVehicleId((currentId) => (
      vehicles.some((vehicle) => String(vehicle._id) === String(currentId))
        ? currentId
        : String(vehicles[0]?._id || '')
    ));
  }, [vehicles]);

  useEffect(() => {
    let active = true;
    setFile(null);
    setStatements([]);
    setError('');
    setMessage('');
    if (!vehicleId || !month) return undefined;
    setLoadingStatements(true);
    fetchStatements(vehicleId, month)
      .then((uploads) => { if (active) setStatements(uploads); })
      .catch((err) => { if (active) setError(errorMessage(err, 'Failed to load trip statements.')); })
      .finally(() => { if (active) setLoadingStatements(false); });
    return () => { active = false; };
  }, [vehicleId, month]);

  async function reloadStatements() {
    setStatements(await fetchStatements(vehicleId, month));
  }

  async function pickStatement() {
    setError('');
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: STATEMENT_FILE_TYPES,
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      const uploadFile = Platform.OS === 'web'
        ? asset.file
        : { uri: asset.uri, name: asset.name || 'trip-statement', type: statementMimeType(asset.name, asset.mimeType) };
      if (!uploadFile) throw new Error('The selected statement could not be opened.');
      setFile(uploadFile);
      setMessage('');
    } catch (pickerError) {
      setError(errorMessage(pickerError, 'Failed to select a trip statement.'));
    }
  }

  async function uploadStatement() {
    if (!file || !vehicleId) return;
    setSaving(true);
    setError('');
    setMessage('');
    try {
      await api.uploadTripStatement({ vehicleId, month }, file);
      setFile(null);
      setMessage('Trip statement uploaded successfully. Press Create trip to create trips.');
      await reloadStatements();
    } catch (uploadError) {
      setError(errorMessage(uploadError, 'Failed to upload the trip statement.'));
    } finally {
      setSaving(false);
    }
  }

  async function createTrips(statement) {
    setBusyId(String(statement._id));
    setError('');
    setMessage('');
    try {
      const res = await api.createTripsFromTripStatement(statement._id);
      const created = res.data?.created || [];
      const skipped = res.data?.skipped || [];
      if (created.length === 0) {
        const reasons = skipped.map((item) => `${item.vehicleNumber}: ${item.reason}`).join('; ');
        setError(reasons ? `No trips created. ${reasons}.` : 'No trips were created.');
        return;
      }
      const createdCount = created.filter((item) => item.action === 'created').length;
      const updatedCount = created.filter((item) => item.action === 'updated').length;
      const labels = [];
      if (createdCount) labels.push(`${createdCount} trip${createdCount === 1 ? '' : 's'} created`);
      if (updatedCount) labels.push(`${updatedCount} open trip${updatedCount === 1 ? '' : 's'} updated`);
      setMessage(`${labels.join(' and ')} for ${created.map((item) => item.vehicleNumber).join(', ')}.`);
      router.push(`/trips/${created[0].tripId}`);
    } catch (createError) {
      setError(errorMessage(createError, 'Failed to create the trip.'));
    } finally {
      setBusyId('');
    }
  }

  async function download(statement) {
    setBusyId(String(statement._id));
    setError('');
    try {
      await downloadStatementFile({
        path: `/meta/trip-statements/${statement._id}/file`,
        fileName: statement.originalName,
        failureMessage: 'Failed to download the trip statement.',
      });
    } catch (downloadError) {
      setError(errorMessage(downloadError, 'Failed to download the trip statement.'));
    } finally {
      setBusyId('');
    }
  }

  async function deleteStatement(statement) {
    setBusyId(String(statement._id));
    setError('');
    setMessage('');
    try {
      const res = await api.deleteTripStatement(statement._id);
      const deletedTrips = Number(res.data?.deletedTripCount) || 0;
      setMessage(`${statement.originalName} deleted successfully${deletedTrips ? ` along with ${deletedTrips} trip${deletedTrips === 1 ? '' : 's'}` : ''}.`);
      await reloadStatements();
    } catch (deleteError) {
      setError(errorMessage(deleteError, 'Failed to delete the trip statement.'));
    } finally {
      setBusyId('');
    }
  }

  function confirmDelete(statement) {
    Alert.alert(
      'Delete trip statement?',
      `Delete "${statement.originalName}"? This cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: () => deleteStatement(statement) },
      ]
    );
  }

  return (
    <Card title="Trip Statement Upload">
      {vehiclesLoading ? <Loading text="Loading vehicles..." /> : vehicles.length === 0 ? (
        <Muted>No vehicles available for trip statements.</Muted>
      ) : (
        <>
          <ComboBox
            label="Select Vehicle"
            value={vehicleId}
            options={vehicles.map((vehicle) => ({
              value: String(vehicle._id),
              label: `${vehicle.vehicleNumber}${vehicle.driverName ? ` | ${vehicle.driverName}` : ''}`,
            }))}
            onChange={(value) => setSelectedVehicleId(value)}
            placeholder="Type or select vehicle"
          />
          <Select
            label="Report Month"
            value={month}
            options={months.map((key) => ({ value: key, label: formatMonthLabel(key) }))}
            onChange={(value) => { if (value) setMonth(value); }}
            placeholder="Select month"
            dropdown
          />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.md }}>
            <Button title="Choose trip statement" variant="secondary" onPress={pickStatement} disabled={busy} />
            {file ? <Muted style={{ flexBasis: '100%' }}>{file.name}</Muted> : null}
            <Button title="Upload" onPress={uploadStatement} loading={saving} disabled={!file || busy} />
          </View>
          <ErrorText>{error}</ErrorText>
          {message ? <Muted style={{ color: colors.success, marginBottom: spacing.sm }}>{message}</Muted> : null}

          {loadingStatements ? <Loading text="Loading trip statements..." /> : statements.length === 0 ? (
            <Muted>No trip statements uploaded for {formatMonthLabel(month)}.</Muted>
          ) : (
            <View>
              <Text style={{ color: colors.ink, fontWeight: '700', marginBottom: spacing.sm }}>Uploaded trip statements</Text>
              {statements.map((statement) => {
                return (
                  <View key={statement._id} style={{ marginBottom: spacing.md }}>
                    <Text style={{ color: colors.ink, fontSize: 13, marginBottom: spacing.xs }}>{statement.originalName}</Text>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
                      <Button
                        title={busyId === String(statement._id) ? 'Downloading...' : 'Download'}
                        variant="secondary"
                        onPress={() => download(statement)}
                        disabled={busy}
                        style={{ flex: 1, minHeight: 38, paddingVertical: 8 }}
                        textStyle={{ fontSize: 13 }}
                      />
                      <Button
                        title="Delete"
                        variant="secondary"
                        onPress={() => confirmDelete(statement)}
                        disabled={busy}
                        style={{ flex: 1, minHeight: 38, paddingVertical: 8 }}
                        textStyle={{ fontSize: 13 }}
                      />
                      <Button
                        title="Create trip"
                        onPress={() => createTrips(statement)}
                        disabled={busy}
                        style={{ flex: 1, minHeight: 38, paddingVertical: 8 }}
                        textStyle={{ fontSize: 13 }}
                      />
                    </View>
                  </View>
                );
              })}
            </View>
          )}
        </>
      )}
    </Card>
  );
}
