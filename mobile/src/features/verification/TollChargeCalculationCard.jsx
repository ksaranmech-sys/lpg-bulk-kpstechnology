import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert, Platform, ScrollView, Text, View,
} from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import {
  buildTollVerificationRows,
  currentMonth,
  formatDateLong,
  formatDateTime,
  formatMonthLabel,
  monthKey,
  previousMonth,
} from '@kps/shared';
import { api, errorMessage } from '../../api';
import * as session from '../../session';
import { Button, Card, ErrorText, Loading, Muted, Select } from '../../ui';
import { colors, spacing } from '../../theme';

const MONTH_COUNT = 36;
const FILE_TYPES = [
  'application/pdf',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/csv',
];
const tollAmountFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const columns = [
  { key: 'sNo', label: 'S.No', width: 52 },
  { key: 'loading', label: 'Loading', width: 110 },
  { key: 'unloading', label: 'Unloading', width: 120 },
  { key: 'unloadingDate', label: 'Unloading Date', width: 112 },
  { key: 'loadTurnDate', label: 'Load Turn Date & Time', width: 170 },
  { key: 'tollFromDocument', label: 'Toll Calculation (Document)', width: 180 },
];
const tableWidth = columns.reduce((total, column) => total + column.width, 0);

function selectableMonths(today = new Date()) {
  return Array.from({ length: MONTH_COUNT }, (_, index) => (
    monthKey(new Date(today.getFullYear(), today.getMonth() - index, 1))
  ));
}

function fileType(name, mimeType) {
  if (mimeType) return mimeType;
  const extension = String(name || '').split('.').pop().toLowerCase();
  if (extension === 'pdf') return 'application/pdf';
  if (extension === 'xls') return 'application/vnd.ms-excel';
  if (extension === 'xlsx') return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  if (extension === 'csv') return 'text/csv';
  return 'application/octet-stream';
}

function tollRecordsFromUploads(uploads) {
  return uploads.flatMap((upload) => {
    if (!Array.isArray(upload.tollRecords)) {
      throw new Error('A saved toll statement does not contain transaction records.');
    }
    return upload.tollRecords.map((record) => ({
      ...record,
      vehicleNumber: record.vehicleNumber || upload.defaultVehicleNumber || '',
    }));
  });
}

export default function TollChargeCalculationCard({ vehicles, loading: vehiclesLoading }) {
  const months = useMemo(() => selectableMonths(), []);
  const [selectedVehicleId, setSelectedVehicleId] = useState('');
  const [month, setMonth] = useState(currentMonth());
  const [file, setFile] = useState(null);
  const [uploads, setUploads] = useState([]);
  const [rows, setRows] = useState(null);
  const [loadingUploads, setLoadingUploads] = useState(false);
  const [calculating, setCalculating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [downloadingId, setDownloadingId] = useState('');
  const [deletingId, setDeletingId] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const vehicleId = vehicles.some((vehicle) => String(vehicle._id) === String(selectedVehicleId))
    ? String(selectedVehicleId)
    : String(vehicles[0]?._id || '');
  const selectedVehicle = vehicles.find((vehicle) => String(vehicle._id) === vehicleId);

  useEffect(() => {
    setSelectedVehicleId((currentId) => (
      vehicles.some((vehicle) => String(vehicle._id) === String(currentId))
        ? currentId
        : String(vehicles[0]?._id || '')
    ));
  }, [vehicles]);

  useEffect(() => {
    if (!vehicleId || !month) {
      setUploads([]);
      setRows(null);
      setLoadingUploads(false);
      return undefined;
    }

    let active = true;
    setUploads([]);
    setRows(null);
    setLoadingUploads(true);
    setError('');
    api.listTollChargeUploads({ vehicleId, month })
      .then((response) => {
        if (active) setUploads(response.data.uploads || []);
      })
      .catch((requestError) => {
        if (active) setError(errorMessage(requestError, 'Failed to load saved toll statements.'));
      })
      .finally(() => {
        if (active) setLoadingUploads(false);
      });

    return () => { active = false; };
  }, [month, refreshKey, vehicleId]);

  async function pickStatement() {
    setError('');
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: FILE_TYPES,
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      const uploadFile = Platform.OS === 'web'
        ? asset.file
        : {
          uri: asset.uri,
          name: asset.name || 'toll-statement',
          type: fileType(asset.name, asset.mimeType),
        };
      if (!uploadFile) throw new Error('The selected statement could not be opened.');
      setFile(uploadFile);
      setRows(null);
      setMessage('');
    } catch (pickerError) {
      setError(errorMessage(pickerError, 'Failed to select a toll statement.'));
    }
  }

  async function uploadStatement() {
    if (!file || !vehicleId) return;
    setSaving(true);
    setError('');
    setMessage('');
    try {
      await api.createTollChargeUpload({ vehicleId, month }, file);
      setFile(null);
      setRows(null);
      setMessage('Toll statement uploaded and saved.');
      setRefreshKey((current) => current + 1);
    } catch (uploadError) {
      setError(errorMessage(uploadError, 'Failed to upload toll statement.'));
    } finally {
      setSaving(false);
    }
  }

  async function calculateTolls() {
    if (!vehicleId || uploads.length === 0) return;
    setCalculating(true);
    setError('');
    setMessage('');
    setRows(null);
    try {
      const [tripResponse, previousUploadsResponse] = await Promise.all([
        api.listTripsForVehicle(vehicleId),
        api.listTollChargeUploads({ vehicleId, month: previousMonth(new Date(`${month}-01T00:00:00`)) }),
      ]);
      if (!Array.isArray(previousUploadsResponse.data.uploads)) {
        throw new Error('The previous month toll statements could not be loaded.');
      }
      const records = tollRecordsFromUploads([
        ...previousUploadsResponse.data.uploads,
        ...uploads,
      ]);
      setRows(buildTollVerificationRows(
        tripResponse.data.trips || [],
        month,
        records,
        selectedVehicle?.vehicleNumber || ''
      ));
    } catch (calculationError) {
      setError(errorMessage(calculationError, 'Failed to calculate toll charges.'));
    } finally {
      setCalculating(false);
    }
  }

  async function downloadUpload(upload) {
    setDownloadingId(upload._id);
    setError('');
    try {
      if (Platform.OS === 'web') {
        const response = await api.downloadTollChargeUploadFile(upload._id);
        const url = URL.createObjectURL(response.data);
        const link = document.createElement('a');
        link.href = url;
        link.download = upload.originalName;
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        return;
      }

      if (!FileSystem.cacheDirectory) throw new Error('File downloads are unavailable on this device.');
      const { token } = await session.getSession();
      if (!token) throw new Error('Your session has expired. Sign in again to download this statement.');
      const safeName = String(upload.originalName || 'toll-statement').replace(/[\\/:*?"<>|]/g, '_');
      const localUri = `${FileSystem.cacheDirectory}${upload._id}-${safeName}`;
      const response = await FileSystem.downloadAsync(
        api.http.getUri({ url: `/toll-charge-calculations/${upload._id}/file` }),
        localUri,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (response.status < 200 || response.status >= 300) {
        throw new Error('Failed to download the toll statement.');
      }
      if (!await Sharing.isAvailableAsync()) throw new Error('File sharing is unavailable on this device.');
      await Sharing.shareAsync(response.uri, {
        mimeType: fileType(upload.originalName, upload.mimeType),
        dialogTitle: upload.originalName,
      });
    } catch (downloadError) {
      setError(errorMessage(downloadError, 'Failed to download the toll statement.'));
    } finally {
      setDownloadingId('');
    }
  }

  function confirmDelete(upload) {
    Alert.alert(
      'Delete toll statement?',
      `Delete "${upload.originalName}"? This cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            setDeletingId(upload._id);
            setError('');
            setMessage('');
            try {
              await api.deleteTollChargeUpload(upload._id);
              setUploads((current) => current.filter((entry) => entry._id !== upload._id));
              setRows(null);
              setMessage('Toll statement deleted.');
            } catch (deleteError) {
              setError(errorMessage(deleteError, 'Failed to delete the toll statement.'));
            } finally {
              setDeletingId('');
            }
          },
        },
      ]
    );
  }

  return (
    <Card title="Toll Charge Calculation">
      <Muted style={{ marginBottom: spacing.md }}>
        Upload a toll statement to compare toll charges with trip records. Calculations include all saved statements for this month and the previous month; trip records are not changed.
      </Muted>
      {vehiclesLoading ? <Loading text="Loading vehicles..." /> : vehicles.length === 0 ? (
        <Muted>No vehicles available for toll calculation.</Muted>
      ) : (
        <>
          <Select
            label="Select Vehicle"
            value={vehicleId}
            options={vehicles.map((vehicle) => ({
              value: String(vehicle._id),
              label: `${vehicle.vehicleNumber}${vehicle.driverName ? ` | ${vehicle.driverName}` : ''}`,
            }))}
            onChange={(value) => {
              setSelectedVehicleId(value);
              setRows(null);
              setFile(null);
              setMessage('');
              setError('');
            }}
            placeholder="Select vehicle"
            dropdown
          />
          <Select
            label="Report Month"
            value={month}
            options={months.map((key) => ({ value: key, label: formatMonthLabel(key) }))}
            onChange={(value) => {
              if (!value) return;
              setMonth(value);
              setRows(null);
              setFile(null);
              setMessage('');
              setError('');
            }}
            placeholder="Select month"
            dropdown
          />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.md }}>
            <Button title="Choose Toll Statement" variant="secondary" onPress={pickStatement} disabled={saving} />
            {file ? (
              <>
                <Muted style={{ flexBasis: '100%' }}>{file.name}</Muted>
                <Button title="Remove File" variant="secondary" onPress={() => setFile(null)} disabled={saving} />
              </>
            ) : null}
            <Button
              title="Upload Statement"
              onPress={uploadStatement}
              loading={saving}
              disabled={!file || loadingUploads}
            />
          </View>
          <ErrorText>{error}</ErrorText>
          {message ? <Muted style={{ color: colors.success, marginBottom: spacing.sm }}>{message}</Muted> : null}

          <Text style={{ color: colors.ink, fontWeight: '700', marginBottom: spacing.sm }}>
            Saved toll statements — {month}
          </Text>
          {loadingUploads ? <Loading text="Loading saved statements..." /> : uploads.length === 0 ? (
            <Muted style={{ marginBottom: spacing.md }}>No saved toll statements for {formatMonthLabel(month)}.</Muted>
          ) : uploads.map((upload) => (
            <View key={upload._id} style={{ paddingVertical: spacing.sm, borderBottomWidth: 1, borderColor: colors.border }}>
              <Muted style={{ marginBottom: spacing.xs }}>
                {upload.originalName} · {formatDateLong(upload.createdAt)}
              </Muted>
              <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                <Button
                  title={downloadingId === upload._id ? 'Downloading...' : 'Download'}
                  variant="secondary"
                  onPress={() => downloadUpload(upload)}
                  disabled={Boolean(downloadingId || deletingId)}
                  style={{ flex: 1, minHeight: 38, paddingVertical: 8 }}
                  textStyle={{ fontSize: 13 }}
                />
                <Button
                  title={deletingId === upload._id ? 'Deleting...' : 'Delete'}
                  variant="secondary"
                  onPress={() => confirmDelete(upload)}
                  disabled={Boolean(downloadingId || deletingId)}
                  style={{ flex: 1, minHeight: 38, paddingVertical: 8 }}
                  textStyle={{ fontSize: 13 }}
                />
              </View>
            </View>
          ))}
          <Button
            title={calculating ? 'Calculating...' : 'Calculate Toll Charges'}
            onPress={calculateTolls}
            loading={calculating}
            disabled={uploads.length === 0 || loadingUploads || calculating}
            style={{ marginTop: spacing.md }}
          />
          <Text style={{ color: colors.ink, fontWeight: '700', marginTop: spacing.lg, marginBottom: spacing.xs }}>
            Trip comparison — {selectedVehicle?.vehicleNumber}
          </Text>
          <Muted style={{ marginBottom: spacing.sm }}>
            Toll charges are summed from the previous trip&apos;s Load Turn timestamp (inclusive) up to the current trip&apos;s Load Turn timestamp (exclusive).
          </Muted>
          {calculating ? <Loading text="Calculating toll charges..." /> : null}
          {!calculating && rows === null ? (
            <Muted>Upload a toll statement and calculate to view this comparison.</Muted>
          ) : null}
          {!calculating && rows && rows.length === 0 ? (
            <Muted>No trips with a Load Turn timestamp in {formatMonthLabel(month)}.</Muted>
          ) : null}
          {!calculating && rows?.length > 0 ? (
            <ScrollView horizontal nestedScrollEnabled showsHorizontalScrollIndicator>
              <View style={{ width: tableWidth, borderWidth: 1, borderColor: colors.border }}>
                <View style={{ flexDirection: 'row', backgroundColor: '#e8f1eb' }}>
                  {columns.map((column) => (
                    <View key={column.key} style={{ width: column.width, padding: 8, borderRightWidth: 1, borderColor: colors.border }}>
                      <Text style={{ color: colors.ink, fontSize: 11, fontWeight: '700' }}>{column.label}</Text>
                    </View>
                  ))}
                </View>
                {rows.map((row, index) => (
                  <View key={row.id} style={{ flexDirection: 'row', backgroundColor: index % 2 ? '#f7fafc' : '#fff' }}>
                    {columns.map((column) => {
                      let value = row[column.key];
                      if (column.key === 'sNo') value = index + 1;
                      if (column.key === 'unloadingDate') value = row.unloadingDate ? formatDateLong(row.unloadingDate) : '—';
                      if (column.key === 'loadTurnDate') value = row.loadTurnDate ? formatDateTime(row.loadTurnDate) : '—';
                      if (column.key === 'tollFromDocument') {
                        value = row.tollFromDocument == null ? '—' : tollAmountFormatter.format(row.tollFromDocument);
                      }
                      return (
                        <View key={column.key} style={{ width: column.width, minHeight: 40, justifyContent: 'center', padding: 8, borderTopWidth: 1, borderColor: colors.border }}>
                          <Text style={{ color: colors.ink, fontSize: 11 }}>{value || '—'}</Text>
                        </View>
                      );
                    })}
                  </View>
                ))}
              </View>
            </ScrollView>
          ) : null}
        </>
      )}
    </Card>
  );
}
