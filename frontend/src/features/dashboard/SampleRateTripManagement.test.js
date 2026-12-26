import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import * as api from '../../api/api';
import SampleRateTripManagement from './SampleRateTripManagement';

jest.mock('../../api/api', () => ({
  downloadVerificationSample: jest.fn(),
  uploadVerificationSample: jest.fn(),
  deleteVerificationSample: jest.fn(),
  detectTripStatement: jest.fn(),
  uploadTripStatement: jest.fn(),
  listTripStatements: jest.fn(),
  downloadTripStatement: jest.fn(),
  deleteTripStatement: jest.fn(),
  createTrip: jest.fn(),
  createTripsFromTripStatement: jest.fn(),
  getMeta: jest.fn(),
  getRateRevisions: jest.fn(),
  getRateKmTable: jest.fn(),
  uploadRateSheet: jest.fn(),
  applyRateRevision: jest.fn(),
  deleteRateRevision: jest.fn(),
}));

jest.mock('./DashboardDisclosure', () => {
  const ReactRuntime = require('react');
  return ({ children }) => ReactRuntime.createElement('div', null, children);
});

beforeEach(() => {
  jest.clearAllMocks();
  api.getRateRevisions.mockResolvedValue({ data: { pending: null, current: null } });
  api.getRateKmTable.mockResolvedValue({ data: { sheet: null } });
  api.downloadVerificationSample.mockResolvedValue({
    data: new Blob(['excel'], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
    headers: { 'content-disposition': 'attachment; filename="verification-sample.xlsx"' },
  });
  api.uploadVerificationSample.mockResolvedValue({
    data: { message: 'Sample Excel uploaded successfully.', id: 'sample-1', originalName: 'verification-sample.xlsx' },
  });
  api.deleteVerificationSample.mockResolvedValue({
    data: { message: 'Sample Excel deleted successfully.', deletedId: 'sample-1' },
  });
  api.getMeta.mockResolvedValue({
    data: { verificationSamples: [] },
  });
  api.detectTripStatement.mockResolvedValue({ data: { type: 'diesel' } });
  api.uploadTripStatement.mockResolvedValue({ data: { type: 'advance', upload: { _id: 'advance-1' } } });
  api.listTripStatements.mockResolvedValue({
    data: { uploads: [{ _id: 'trip-1', originalName: 'KPSTechnology-trips.xlsx' }] },
  });
  api.deleteTripStatement.mockResolvedValue({
    data: { message: 'Trip statement deleted successfully.', deletedId: 'trip-1' },
  });
  api.createTrip.mockResolvedValue({
    data: { trip: { _id: 'trip-created-1' } },
  });
  api.createTripsFromTripStatement.mockResolvedValue({
    data: {
      created: [
        { vehicleNumber: 'KA01AH6269', tripId: 'trip-created-1', action: 'updated' },
        { vehicleNumber: 'TN28BL6304', tripId: 'trip-created-2', action: 'created' },
      ],
      skipped: [],
      createdCount: 2,
    },
  });
});

test('offers sample download and super admins can upload an Excel sample', async () => {
  window.IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear();
  api.getMeta.mockResolvedValue({
    data: {
      verificationSamples: [
        { id: 'sample-1', originalName: 'Trip-sample.xlsx', sampleType: 'Trip Create Sample' },
        { id: 'sample-2', originalName: 'Advance-sample.xlsx', sampleType: 'Advance statement sample' },
      ],
    },
  });
  const customers = [{ _id: 'customer-1', companyName: 'KPS Transport' }];
  const createObjectURL = URL.createObjectURL;
  const anchorClick = HTMLAnchorElement.prototype.click;
  const timeout = window.setTimeout;
  URL.createObjectURL = jest.fn(() => 'blob:sample');
  HTMLAnchorElement.prototype.click = jest.fn();
  window.setTimeout = jest.fn();
  const container = document.createElement('div');
  const root = createRoot(container);

  try {
    await act(async () => root.render(
      <SampleRateTripManagement customers={customers} user={{ role: 'super_admin' }} />
    ));
    expect(container.textContent).toContain('Upload sample');
    expect(container.querySelector('#trip-statement-upload')).not.toBeNull();
    expect(container.textContent).toContain('Upload');
    expect(container.textContent).toContain('Create trip');
    expect(container.textContent).toContain('Uploaded trip statements');
    expect(container.textContent).toContain('KPSTechnology-trips.xlsx');
    expect(Array.from(container.querySelectorAll('button')).some((button) => button.textContent === 'Delete')).toBe(true);
    expect(container.querySelector('#uploaded-sample-file')).toBeNull();
    const sampleRows = Array.from(container.querySelectorAll('.sample-tiles .toll-saved-item'));
    expect(sampleRows.map((row) => row.querySelector('.toll-saved-name').textContent)).toEqual([
      'Trip-sample.xlsx',
      'Rate Management sample (not uploaded)',
      'KM Table sample (not uploaded)',
    ]);
    const rowDownloads = sampleRows.map((row) => row.querySelector('button'));
    expect(rowDownloads[0].disabled).toBe(false);
    expect(rowDownloads[1]).toBeNull();
    expect(rowDownloads[2]).toBeNull();
    await act(async () => rowDownloads[0].click());
    expect(api.downloadVerificationSample).toHaveBeenCalledWith('sample-1');

    expect(Array.from(container.querySelectorAll('button')).some((button) => button.textContent === 'Download sample')).toBe(false);

    const fileInput = container.querySelector('#verification-sample-file');
    const file1 = new File(['excel'], 'custom-sample.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const file2 = new File(['excel'], 'advance-sample.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    api.uploadVerificationSample.mockImplementation(async (file) => ({
      data: {
        message: 'Sample Excel uploaded successfully.',
        id: `sample-${file.name}`,
        originalName: file.name,
      },
    }));
    Object.defineProperty(fileInput, 'files', { configurable: true, value: [file1, file2] });
    await act(async () => fileInput.dispatchEvent(new Event('change', { bubbles: true })));
    const typeSelect1 = container.querySelector('#verification-sample-type-0');
    typeSelect1.value = 'Trip Create Sample';
    await act(async () => typeSelect1.dispatchEvent(new Event('change', { bubbles: true })));
    const typeSelect2 = container.querySelector('#verification-sample-type-1');
    typeSelect2.value = 'KM Table sample';
    await act(async () => typeSelect2.dispatchEvent(new Event('change', { bubbles: true })));
    const sampleForm = fileInput.closest('form');
    await act(async () => sampleForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));

    expect(api.uploadVerificationSample).toHaveBeenCalledWith(file1, 'Trip Create Sample');
    expect(api.uploadVerificationSample).toHaveBeenCalledWith(file2, 'KM Table sample');
    expect(container.textContent).toContain('2 sample Excel files uploaded successfully.');

    api.getMeta.mockResolvedValue({
      data: { verificationSamples: [{ id: 'sample-2', originalName: 'Advance-sample.xlsx' }] },
    });
    const deleteButton = Array.from(container.querySelectorAll('button'))
      .find((button) => button.textContent === 'Delete');
    await act(async () => deleteButton.click());

    expect(api.deleteVerificationSample).toHaveBeenCalled();
    expect(container.textContent).toContain('deleted successfully');
  } finally {
    await act(async () => root.unmount());
    URL.createObjectURL = createObjectURL;
    HTMLAnchorElement.prototype.click = anchorClick;
    window.setTimeout = timeout;
    delete window.IS_REACT_ACT_ENVIRONMENT;
  }
});

test('hides the sample upload form from non-super-admin users', async () => {
  window.IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear();
  api.getMeta.mockResolvedValue({ data: { verificationSamples: [] } });
  const container = document.createElement('div');
  const root = createRoot(container);

  await act(async () => root.render(
    <SampleRateTripManagement customers={[]} user={{ role: 'customer_admin' }} />
  ));
  expect(container.querySelector('#verification-sample-file')).toBeNull();
  expect(container.textContent).not.toContain('Upload sample Excel');
  act(() => root.unmount());
});

test('uploads a trip statement without parsing it', async () => {
  window.IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear();
  const customers = [{ _id: 'customer-1', companyName: 'KPS Transport' }];
  api.uploadTripStatement.mockResolvedValue({
    data: { type: 'trip', upload: { _id: 'trip-1', originalName: 'advance.xlsx' } },
  });
  const container = document.createElement('div');
  const root = createRoot(container);

  try {
    await act(async () => root.render(
      <SampleRateTripManagement customers={customers} user={{ role: 'super_admin' }} />
    ));
    const fileInput = container.querySelector('#trip-statement-upload');
    const file = new File(['excel'], 'advance.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    Object.defineProperty(fileInput, 'files', { configurable: true, value: [file] });
    await act(async () => fileInput.dispatchEvent(new Event('change', { bubbles: true })));
    const form = fileInput.closest('form');
    await act(async () => form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));

    expect(api.uploadTripStatement).toHaveBeenCalledWith(
      { customerId: 'customer-1', month: expect.any(String) },
      expect.any(File)
    );
    expect(container.textContent).toContain('Trip statement uploaded successfully.');
    expect(container.textContent).toContain('Press Create trip to create trips.');
  } finally {
    await act(async () => root.unmount());
  }
});

test('says when a same-name trip statement replaced the earlier upload', async () => {
  window.IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear();
  const customers = [{ _id: 'customer-1', companyName: 'KPS Transport' }];
  api.uploadTripStatement.mockResolvedValue({
    data: { type: 'trip', replaced: true, upload: { _id: 'trip-1', originalName: 'advance.xlsx' } },
  });
  const container = document.createElement('div');
  const root = createRoot(container);

  try {
    await act(async () => root.render(
      <SampleRateTripManagement customers={customers} user={{ role: 'super_admin' }} />
    ));
    const fileInput = container.querySelector('#trip-statement-upload');
    const file = new File(['excel'], 'advance.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    Object.defineProperty(fileInput, 'files', { configurable: true, value: [file] });
    await act(async () => fileInput.dispatchEvent(new Event('change', { bubbles: true })));
    const form = fileInput.closest('form');
    await act(async () => form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));

    expect(container.textContent).toContain('Older statement with this file name was removed');
  } finally {
    await act(async () => root.unmount());
    delete window.IS_REACT_ACT_ENVIRONMENT;
  }
});

test('archive lists statements for the selected current month with Download and Delete', async () => {
  window.IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear();
  const now = new Date();
  const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  api.listTripStatements.mockImplementation(async ({ month }) => ({
    data: { uploads: month === currentMonth ? [{ _id: 'current-1', originalName: 'current-trips.xlsx' }] : [] },
  }));
  const customers = [{ _id: 'customer-1', companyName: 'KPS Transport' }];
  const container = document.createElement('div');
  const root = createRoot(container);

  try {
    await act(async () => root.render(
      <SampleRateTripManagement customers={customers} user={{ role: 'super_admin' }} />
    ));
    const monthSelect = container.querySelector('#trip-month');
    monthSelect.value = currentMonth;
    await act(async () => monthSelect.dispatchEvent(new Event('change', { bubbles: true })));
    const archiveButton = Array.from(container.querySelectorAll('button'))
      .find((button) => button.textContent === 'View archived statements');
    await act(async () => archiveButton.click());

    expect(container.textContent).toContain('current-trips.xlsx');
    const buttons = Array.from(container.querySelectorAll('button')).map((button) => button.textContent);
    expect(buttons).toContain('Download');
    expect(buttons).toContain('Delete');
  } finally {
    await act(async () => root.unmount());
    delete window.IS_REACT_ACT_ENVIRONMENT;
  }
});

test('shows an error on the trip statement card when the statement list fails', async () => {
  window.IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear();
  api.listTripStatements.mockRejectedValue({
    response: { status: 500, data: { error: 'Statement list unavailable.' } },
  });
  const customers = [{ _id: 'customer-1', companyName: 'KPS Transport' }];
  const container = document.createElement('div');
  const root = createRoot(container);

  try {
    await act(async () => root.render(
      <SampleRateTripManagement customers={customers} user={{ role: 'super_admin' }} />
    ));
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('Statement list unavailable.');
  } finally {
    await act(async () => root.unmount());
    delete window.IS_REACT_ACT_ENVIRONMENT;
  }
});

