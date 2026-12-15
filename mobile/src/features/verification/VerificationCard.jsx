import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Platform, ScrollView, Text, View } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { currentMonth, formatMonthLabel, monthKey, previousMonth } from '@kps/shared';
import { api, errorMessage } from '../../api';
import * as session from '../../session';
import { Button, Card, ComboBox, ErrorText, Loading, Muted, Select } from '../../ui';
import { colors, spacing } from '../../theme';

const MONTH_COUNT = 36;
const REFRESH_INTERVAL_MS = 30000;
const FILE_TYPES = [
  'application/pdf',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/csv',
];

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

function uploadsKey(uploads) {
  return uploads.map((upload) => String(upload._id)).sort().join(',');
}

function sumOf(rows, field) {
  return rows.reduce((total, row) => total + (Number(row[field]) || 0), 0);
}

async function fetchUploads(config, vehicleId, month) {
  const [current, previous] = await Promise.all([
    config.listUploads({ vehicleId, month }),
    config.listUploads({ vehicleId, month: previousMonth(new Date(`${month}-01T00:00:00`)) }),
  ]);
  return {
    uploads: current.data.uploads || [],
    previousUploads: previous.data.uploads || [],
  };
}

export default function VerificationCard({ vehicles, loading: vehiclesLoading, config }) {
  const months = useMemo(() => selectableMonths(), []);
  const [selectedVehicleId, setSelectedVehicleId] = useState('');
  const [month, setMonth] = useState(currentMonth());
  const [file, setFile] = useState(null);
  const [uploads, setUploads] = useState([]);
  const [previousUploads, setPreviousUploads] = useState([]);
  const [selectedUploadId, setSelectedUploadId] = useState('');
  const [calculation, setCalculation] = useState(null);
  const [loadingUploads, setLoadingUploads] = useState(false);
  const [calculating, setCalculating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [downloadingId, setDownloadingId] = useState('');
  const [deletingId, setDeletingId] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const reloadRef = useRef(null);

  const vehicleId = vehicles.some((vehicle) => String(vehicle._id) === String(selectedVehicleId))
    ? String(selectedVehicleId)
    : String(vehicles[0]?._id || '');
  const selectedVehicle = vehicles.find((vehicle) => String(vehicle._id) === vehicleId);
  const vehicleNumber = selectedVehicle?.vehicleNumber || '';
  const driverMobile = selectedVehicle?.driverMobile || '';

  const selectedUpload = uploads.find((upload) => String(upload._id) === String(selectedUploadId));
  const calculationUploads = useMemo(() => [...previousUploads, ...uploads], [previousUploads, uploads]);
  const currentKey = uploadsKey(calculationUploads);
  const rows = calculation && calculation.key === currentKey ? calculation.rows : null;
  const busy = Boolean(saving || calculating || downloadingId || deletingId);

  useEffect(() => {
    setSelectedVehicleId((currentId) => (
      vehicles.some((vehicle) => String(vehicle._id) === String(currentId))
        ? currentId
        : String(vehicles[0]?._id || '')
    ));
  }, [vehicles]);

  useEffect(() => {
    setFile(null);
    setCalculation(null);
    setUploads([]);
    setPreviousUploads([]);
    setSelectedUploadId('');
    setError('');
    setMessage('');
  }, [vehicleId, month]);

  useEffect(() => {
    if (!vehicleId || !month) {
      reloadRef.current = null;
      return undefined;
    }

    let active = true;
    let requestInFlight = false;

    async function reload(initialLoad) {
      if (requestInFlight) return;
      requestInFlight = true;
      if (initialLoad) setLoadingUploads(true);
      try {
        const data = await fetchUploads(config, vehicleId, month);
        if (!active) return;
        setUploads(data.uploads);
        setPreviousUploads(data.previousUploads);
        setSelectedUploadId((current) => (
          data.uploads.some((upload) => String(upload._id) === String(current))
            ? current
            : String(data.uploads[0]?._id || '')
        ));
      } catch (requestError) {
        if (active && initialLoad) setError(errorMessage(requestError, config.loadError));
      } finally {
        requestInFlight = false;
        if (active && initialLoad) setLoadingUploads(false);
      }
    }

    reloadRef.current = () => reload(false);
    reload(true);
    const intervalId = setInterval(() => reload(false), REFRESH_INTERVAL_MS);
    return () => {
      active = false;
      clearInterval(intervalId);
      reloadRef.current = null;
    };
  }, [config, month, vehicleId]);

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
          name: asset.name || `${config.statementName}-statement`,
          type: fileType(asset.name, asset.mimeType),
        };
      if (!uploadFile) throw new Error('The selected statement could not be opened.');
      setFile(uploadFile);
      setMessage('');
    } catch (pickerError) {
      setError(errorMessage(pickerError, `Failed to select a ${config.statementName} statement.`));
    }
  }

  async function uploadStatement() {
    if (!file || !vehicleId) return;
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const response = await config.createUpload({ vehicleId, month }, file);
      const created = response.data?.upload;
      setFile(null);
      setCalculation(null);
      if (created?._id) setSelectedUploadId(String(created._id));
      setMessage(config.uploadSuccess);
      await reloadRef.current?.();
    } catch (uploadError) {
      setError(errorMessage(uploadError, config.uploadError));
    } finally {
      setSaving(false);
    }
  }

  async function calculate() {
    if (!vehicleId || uploads.length === 0) return;
    if (calculationUploads.some((upload) => !config.hasRecords(upload))) {
      setError(config.recordsError);
      return;
    }
    const keyAtStart = currentKey;
    setCalculating(true);
    setError('');
    setMessage('');
    setCalculation(null);
    try {
      const tripResponse = await api.listTripsForVehicle(vehicleId);
      const calculatedRows = config.buildRows(
        tripResponse.data.trips || [],
        month,
        calculationUploads,
        vehicleNumber,
        driverMobile
      );
      setCalculation({ key: keyAtStart, rows: calculatedRows });
      if (config.calculateSuccess) setMessage(config.calculateSuccess);
    } catch (calculationError) {
      setError(errorMessage(calculationError, config.calculateError));
    } finally {
      setCalculating(false);
    }
  }

  async function downloadUpload(upload) {
    setDownloadingId(upload._id);
    setError('');
    try {
      if (Platform.OS === 'web') {
        const response = await config.downloadUpload(upload._id);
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
      const safeName = String(upload.originalName || `${config.statementName}-statement`).replace(/[\\/:*?"<>|]/g, '_');
      const localUri = `${FileSystem.cacheDirectory}${upload._id}-${safeName}`;
      const response = await FileSystem.downloadAsync(
        api.http.getUri({ url: `${config.downloadPath}/${upload._id}/file` }),
        localUri,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (response.status < 200 || response.status >= 300) {
        throw new Error(config.downloadError);
      }
      if (!await Sharing.isAvailableAsync()) throw new Error('File sharing is unavailable on this device.');
      await Sharing.shareAsync(response.uri, {
        mimeType: fileType(upload.originalName, upload.mimeType),
        dialogTitle: upload.originalName,
      });
    } catch (downloadError) {
      setError(errorMessage(downloadError, config.downloadError));
    } finally {
      setDownloadingId('');
    }
  }

  async function deleteUpload(upload) {
    setDeletingId(upload._id);
    setError('');
    setMessage('');
    try {
      await config.deleteUpload(upload._id);
      setCalculation(null);
      setUploads((current) => current.filter((entry) => String(entry._id) !== String(upload._id)));
      setMessage(config.deleteSuccess);
      await reloadRef.current?.();
    } catch (deleteError) {
      setError(errorMessage(deleteError, config.deleteError));
    } finally {
      setDeletingId('');
    }
  }

  function confirmDelete(upload) {
    Alert.alert(
      `Delete ${config.statementName} statement?`,
      `Delete "${upload.originalName}"? This cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: () => deleteUpload(upload) },
      ]
    );
  }

  const tableWidth = config.columns.reduce((total, column) => total + column.width, 0);

  return (
    <Card title={config.title}>
      <Muted style={{ marginBottom: spacing.md }}>{config.description}</Muted>
      {vehiclesLoading ? <Loading text="Loading vehicles..." /> : vehicles.length === 0 ? (
        <Muted>No vehicles available for {config.vehicleDescription}.</Muted>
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
            onChange={(value) => {
              if (value) setMonth(value);
            }}
            placeholder="Select month"
            dropdown
          />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.md }}>
            <Button title={`Choose ${config.statementName} statement`} variant="secondary" onPress={pickStatement} disabled={busy} />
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
              disabled={!file || busy || loadingUploads}
            />
          </View>
          <ErrorText>{error}</ErrorText>
          {message ? <Muted style={{ color: colors.success, marginBottom: spacing.sm }}>{message}</Muted> : null}

          <Text style={{ color: colors.ink, fontWeight: '700', marginBottom: spacing.sm }}>
            Saved {config.statementName} statements — {formatMonthLabel(month)}
          </Text>
          {loadingUploads ? <Loading text="Loading saved statements..." /> : uploads.length === 0 ? (
            <Muted style={{ marginBottom: spacing.md }}>
              No saved {config.statementName} statements for {vehicleNumber || 'this vehicle'} in this month.
            </Muted>
          ) : (
            <>
              <Select
                label="Select saved statement"
                value={selectedUploadId}
                options={uploads.map((upload) => ({
                  value: String(upload._id),
                  label: `${upload.originalName} · ${config.formatDate(upload.createdAt)}`,
                }))}
                onChange={(value) => {
                  setSelectedUploadId(value);
                  setMessage('');
                  setError('');
                }}
                placeholder="Select a saved statement"
                dropdown
              />
              <View style={{ flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.sm }}>
                <Button
                  title={downloadingId ? 'Downloading...' : 'Download Saved File'}
                  variant="secondary"
                  onPress={() => downloadUpload(selectedUpload)}
                  disabled={!selectedUpload || busy}
                  style={{ flex: 1, minHeight: 38, paddingVertical: 8 }}
                  textStyle={{ fontSize: 13 }}
                />
                <Button
                  title={deletingId ? 'Deleting...' : 'Delete Saved File'}
                  variant="secondary"
                  onPress={() => confirmDelete(selectedUpload)}
                  disabled={!selectedUpload || busy}
                  style={{ flex: 1, minHeight: 38, paddingVertical: 8 }}
                  textStyle={{ fontSize: 13 }}
                />
              </View>
            </>
          )}
          <Button
            title={calculating ? 'Calculating...' : config.calculateLabel}
            onPress={calculate}
            loading={calculating}
            disabled={uploads.length === 0 || loadingUploads || busy}
            style={{ marginBottom: spacing.md }}
          />

          <Text style={{ color: colors.ink, fontWeight: '700', marginTop: spacing.sm, marginBottom: spacing.xs }}>
            Trip comparison — {vehicleNumber}
          </Text>
          <Muted style={{ marginBottom: spacing.sm }}>{config.comparisonDescription}</Muted>
          {calculating ? <Loading text="Calculating..." /> : !selectedUpload ? (
            <Muted>Upload or select a {config.statementName} statement to calculate this comparison.</Muted>
          ) : !rows ? (
            <Muted>Calculate the {config.statementName} verification to use all saved statements.</Muted>
          ) : rows.length === 0 ? (
            <Muted>No trips found for this vehicle in {formatMonthLabel(month)}.</Muted>
          ) : (
            <ScrollView horizontal nestedScrollEnabled showsHorizontalScrollIndicator>
              <View style={{ width: tableWidth, borderWidth: 1, borderColor: colors.border }}>
                <View style={{ flexDirection: 'row', backgroundColor: '#e8f1eb' }}>
                  {config.columns.map((column) => (
                    <View key={column.key} style={{ width: column.width, padding: 8, borderRightWidth: 1, borderColor: colors.border }}>
                      <Text style={{ color: colors.ink, fontSize: 11, fontWeight: '700' }}>{column.label}</Text>
                    </View>
                  ))}
                </View>
                {rows.map((row, index) => (
                  <View key={row.id} style={{ flexDirection: 'row', backgroundColor: index % 2 ? '#f7fafc' : '#fff' }}>
                    {config.columns.map((column) => (
                      <View key={column.key} style={{ width: column.width, minHeight: 40, justifyContent: 'center', padding: 8, borderTopWidth: 1, borderColor: colors.border }}>
                        <Text style={{ color: colors.ink, fontSize: 11 }}>{column.value(row, index)}</Text>
                      </View>
                    ))}
                  </View>
                ))}
                <View style={{ flexDirection: 'row', backgroundColor: '#e8f1eb' }}>
                  {config.columns.map((column, index) => (
                    <View key={column.key} style={{ width: column.width, minHeight: 40, justifyContent: 'center', padding: 8, borderTopWidth: 1, borderColor: colors.border }}>
                      <Text style={{ color: colors.ink, fontSize: 11, fontWeight: '700' }}>
                        {index === 0 ? 'Total' : column.total ? column.total.format(sumOf(rows, column.total.field)) : ''}
                      </Text>
                    </View>
                  ))}
                </View>
              </View>
            </ScrollView>
          )}
        </>
      )}
    </Card>
  );
}
