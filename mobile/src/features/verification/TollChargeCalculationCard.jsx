import React from 'react';
import { buildTollVerificationRows, formatDateLong, formatDateTime } from '@kps/shared';
import { api } from '../../api';
import VerificationCard from './VerificationCard';

const tollAmountFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function formatToll(value) {
  return value == null ? '—' : tollAmountFormatter.format(value);
}

function tollRecordsFromUploads(uploads) {
  return uploads.flatMap((upload) => upload.tollRecords.map((record) => ({
    ...record,
    vehicleNumber: record.vehicleNumber || upload.defaultVehicleNumber || '',
  })));
}

const config = {
  title: 'Toll Charge Calculation',
  statementName: 'toll',
  vehicleDescription: 'toll calculation',
  description: 'Upload a toll statement to compare toll charges with trip records. Calculations include all saved statements for this month and the previous month; trip records are not changed.',
  comparisonDescription: 'Toll charges are summed from the previous trip\'s Load Turn timestamp (inclusive) up to the current trip\'s Load Turn timestamp (exclusive).',
  downloadPath: '/toll-charge-calculations',
  listUploads: api.listTollChargeUploads,
  createUpload: api.createTollChargeUpload,
  downloadUpload: api.downloadTollChargeUploadFile,
  deleteUpload: api.deleteTollChargeUpload,
  buildRows: (trips, month, uploads, vehicleNumber) => buildTollVerificationRows(
    trips,
    month,
    tollRecordsFromUploads(uploads),
    vehicleNumber
  ),
  hasRecords: (upload) => Array.isArray(upload.tollRecords),
  recordsError: 'A saved toll statement does not contain transaction records.',
  formatDate: formatDateLong,
  calculateLabel: 'Calculate Toll Charges',
  calculateError: 'Failed to calculate toll charges.',
  uploadSuccess: 'Toll statement uploaded and saved.',
  loadError: 'Failed to load saved toll statements.',
  uploadError: 'Failed to upload toll statement.',
  downloadError: 'Failed to download the toll statement.',
  deleteError: 'Failed to delete the toll statement.',
  deleteSuccess: 'Toll statement deleted.',
  columns: [
    { key: 'sNo', label: 'S.No', width: 52, value: (_, index) => index + 1 },
    { key: 'loading', label: 'Loading', width: 110, value: (row) => row.loading || '—' },
    { key: 'unloading', label: 'Unloading', width: 120, value: (row) => row.unloading || '—' },
    { key: 'unloadingDate', label: 'Unloading Date', width: 112, value: (row) => (row.unloadingDate ? formatDateLong(row.unloadingDate) : '—') },
    { key: 'loadTurnDate', label: 'Load Turn Date & Time', width: 170, value: (row) => (row.loadTurnDate ? formatDateTime(row.loadTurnDate) : '—') },
    { key: 'tollFromDocument', label: 'Toll Calculation (Document)', width: 180, value: (row) => formatToll(row.tollFromDocument), total: { field: 'tollFromDocument', format: formatToll } },
  ],
};

export default function TollChargeCalculationCard({ vehicles, loading }) {
  return <VerificationCard vehicles={vehicles} loading={loading} config={config} />;
}
