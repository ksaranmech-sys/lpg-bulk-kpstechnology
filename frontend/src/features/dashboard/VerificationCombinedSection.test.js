import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import * as api from '../../api/api';
import { currentMonth, previousMonth } from '@kps/shared';
import VerificationCombinedSection from './VerificationCombinedSection';
import { getDashboardSelectionStorageKey } from './verificationStorage';

jest.mock('../../api/api', () => ({
  listVerificationArchives: jest.fn(),
  generateVerificationArchive: jest.fn(),
  downloadVerificationArchiveFile: jest.fn(),
  downloadVerificationSample: jest.fn(),
  uploadVerificationSample: jest.fn(),
  deleteVerificationSample: jest.fn(),
  createDieselVerification: jest.fn(),
  createAdvanceVerification: jest.fn(),
  createTollChargeUpload: jest.fn(),
  detectTripStatement: jest.fn(),
  uploadTripStatement: jest.fn(),
  listTripStatements: jest.fn(),
  downloadTripStatement: jest.fn(),
  deleteTripStatement: jest.fn(),
  createTrip: jest.fn(),
  createTripsFromTripStatement: jest.fn(),
  listDieselVerifications: jest.fn(),
  listAdvanceVerifications: jest.fn(),
  listTollChargeUploads: jest.fn(),
  getMeta: jest.fn(),
}));

jest.mock('../../components/SearchableVehicleSelect', () => {
  const ReactRuntime = require('react');
  return ({ id, vehicles, value, onChange }) => ReactRuntime.createElement(
    'select',
    { id, value, onChange: (event) => onChange(event.target.value) },
    vehicles.map((vehicle) => ReactRuntime.createElement(
      'option',
      { key: vehicle._id, value: vehicle._id },
      vehicle.vehicleNumber
    ))
  );
});

jest.mock('./DashboardDisclosure', () => {
  const ReactRuntime = require('react');
  return ({ children }) => ReactRuntime.createElement('div', null, children);
});

jest.mock('./DieselVerificationSection', () => {
  const ReactRuntime = require('react');
  return ({ selectedVehicleId, month }) => ReactRuntime.createElement(
    'div',
    { 'data-testid': 'diesel' },
    `${selectedVehicleId}|${month}`
  );
});

jest.mock('./AdvanceVerificationSection', () => {
  const ReactRuntime = require('react');
  return ({ selectedVehicleId, month }) => ReactRuntime.createElement(
    'div',
    { 'data-testid': 'advance' },
    `${selectedVehicleId}|${month}`
  );
});

jest.mock('./TollChargeCalculationSection', () => {
  const ReactRuntime = require('react');
  return ({ selectedVehicleId, month }) => ReactRuntime.createElement(
    'div',
    { 'data-testid': 'toll' },
    `${selectedVehicleId}|${month}`
  );
});

beforeEach(() => {
  jest.clearAllMocks();
  api.listVerificationArchives.mockResolvedValue({ data: { archives: [] } });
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
  api.createDieselVerification.mockResolvedValue({ data: { upload: { _id: 'diesel-1', originalName: 'diesel.xlsx' } } });
  api.listDieselVerifications.mockResolvedValue({ data: { uploads: [] } });
  api.listAdvanceVerifications.mockResolvedValue({ data: { uploads: [] } });
  api.listTollChargeUploads.mockResolvedValue({ data: { uploads: [] } });
});

test('restores the selected vehicle and offers the current month and the three latest completed months', async () => {
  window.IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear();
  const vehicles = [
    { _id: 'vehicle-1', vehicleNumber: 'KA01AB1234', customer: { _id: 'customer-1' } },
    { _id: 'vehicle-2', vehicleNumber: 'KA02CD5678', customer: { _id: 'customer-1' } },
  ];
  const selectionStorageKey = getDashboardSelectionStorageKey(vehicles);
  const month = previousMonth(new Date());
  const currentMonthKey = currentMonth(new Date());
  api.listVerificationArchives.mockResolvedValue({
    data: {
      archives: [{
        _id: 'archive-1',
        month: '2026-11',
        fileName: 'verification-2026-11.pdf',
        vehicleCount: 2,
        generatedAt: '2026-12-09T18:30:00.000Z',
      }],
    },
  });
  localStorage.setItem(`${selectionStorageKey}:vehicle`, 'vehicle-2');
  localStorage.setItem(`${selectionStorageKey}:month`, '2026-03');
  const container = document.createElement('div');
  const root = createRoot(container);

  await act(async () => root.render(<VerificationCombinedSection vehicles={vehicles} loading={false} />));

  expect(container.querySelector('#verification-vehicle').value).toBe('vehicle-2');
  const monthSelect = container.querySelector('#verification-month');
  const availableMonths = Array.from(monthSelect.options).map((option) => option.value);
  expect(availableMonths).toHaveLength(4);
  expect(availableMonths[0]).toBe(currentMonthKey);
  expect(availableMonths[1]).toBe(month);
  expect(availableMonths).not.toContain('2026-03');
  expect(monthSelect.value).toBe(month);
  expect(container.querySelector('[data-testid="verification-vehicle-field"]').nextElementSibling)
    .toBe(container.querySelector('[data-testid="verification-month-field"]'));
  expect(container.querySelector('[data-testid="diesel"]').textContent).toBe(`vehicle-2|${month}`);
  expect(container.querySelector('[data-testid="advance"]').textContent).toBe(`vehicle-2|${month}`);
  expect(container.querySelector('[data-testid="toll"]').textContent).toBe(`vehicle-2|${month}`);
  expect(container.textContent).toContain('The current month and the last three completed months are selectable; older months are archived.');
  expect(container.textContent).toContain('Saved 10/12/2026');

  await act(async () => root.unmount());
  delete window.IS_REACT_ACT_ENVIRONMENT;
});

test('offers sample download and super admins can upload an Excel sample', async () => {
  window.IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear();
  api.getMeta.mockResolvedValue({
    data: {
      verificationSamples: [
        { id: 'sample-1', originalName: 'Driver-Diesel-sample.xlsx' },
        { id: 'sample-2', originalName: 'Advance-sample.xlsx' },
      ],
    },
  });
  const vehicles = [
    { _id: 'vehicle-1', vehicleNumber: 'KA01AB1234', customer: { _id: 'customer-1' } },
  ];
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
      <VerificationCombinedSection vehicles={vehicles} loading={false} user={{ role: 'super_admin' }} />
    ));
    expect(container.textContent).toContain('Upload sample');
    expect(container.querySelector('#trip-statement-upload')).not.toBeNull();
    expect(container.textContent).toContain('Upload');
    expect(container.textContent).toContain('Create trip');
    expect(container.textContent).toContain('Uploaded trip statements');
    expect(container.textContent).toContain('KPSTechnology-trips.xlsx');
    expect(Array.from(container.querySelectorAll('button')).some((button) => button.textContent === 'Delete')).toBe(true);
    expect(container.querySelector('#uploaded-sample-file')).not.toBeNull();
    const uploadedSampleOptions = Array.from(container.querySelector('#uploaded-sample-file').options)
      .map((option) => option.textContent);
    expect(uploadedSampleOptions).toContain('Driver-Diesel-sample.xlsx');
    expect(uploadedSampleOptions).toContain('Advance-sample.xlsx');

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
    const sampleForm = fileInput.closest('form');
    await act(async () => sampleForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));

    expect(api.uploadVerificationSample).toHaveBeenCalledWith(file1);
    expect(api.uploadVerificationSample).toHaveBeenCalledWith(file2);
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

test('uploads a trip statement without parsing it', async () => {
  window.IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear();
  const vehicles = [
    { _id: 'vehicle-1', vehicleNumber: 'KA01AB1234', customer: { _id: 'customer-1' } },
  ];
  api.uploadTripStatement.mockResolvedValue({
    data: { type: 'trip', upload: { _id: 'trip-1', originalName: 'advance.xlsx' } },
  });
  const container = document.createElement('div');
  const root = createRoot(container);

  try {
    await act(async () => root.render(
      <VerificationCombinedSection vehicles={vehicles} loading={false} user={{ role: 'super_admin' }} />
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
      { vehicleId: 'vehicle-1', month: expect.any(String) },
      expect.any(File)
    );
    expect(container.textContent).toContain('Trip statement uploaded successfully.');
    expect(container.textContent).toContain('Press Create trip to create trips.');
  } finally {
    await act(async () => root.unmount());
    delete window.IS_REACT_ACT_ENVIRONMENT;
  }
});

test('saves a selected month PDF for the customer and downloads the archived file', async () => {
  window.IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear();
  const vehicles = [
    { _id: 'vehicle-1', vehicleNumber: 'KA01AB1234', customer: { _id: 'customer-1', companyName: 'Fleet One' } },
    { _id: 'vehicle-2', vehicleNumber: 'KA02CD5678', customer: { _id: 'customer-1', companyName: 'Fleet One' } },
  ];
  api.generateVerificationArchive.mockResolvedValue({
    data: new Blob(['%PDF'], { type: 'application/pdf' }),
  });
  const createObjectURL = URL.createObjectURL;
  const anchorClick = HTMLAnchorElement.prototype.click;
  const timeout = window.setTimeout;
  URL.createObjectURL = jest.fn(() => 'blob:verification-report');
  HTMLAnchorElement.prototype.click = jest.fn();
  window.setTimeout = jest.fn();
  const container = document.createElement('div');
  const root = createRoot(container);

  try {
    await act(async () => root.render(<VerificationCombinedSection vehicles={vehicles} loading={false} />));
    const selectedMonth = container.querySelector('#verification-month').options[1].value;
    await act(async () => changeSelectValue(container.querySelector('#verification-month'), selectedMonth));
    const printButton = Array.from(container.querySelectorAll('button'))
      .find((button) => button.textContent === 'Print / Save PDF');
    await act(async () => printButton.click());

    expect(api.generateVerificationArchive).toHaveBeenCalledWith({
      customerId: 'customer-1',
      month: selectedMonth,
    });
    expect(URL.createObjectURL).toHaveBeenCalledWith(expect.any(Blob));
    expect(HTMLAnchorElement.prototype.click).toHaveBeenCalled();
    expect(container.textContent).toContain(`The ${monthLabelForTest(selectedMonth)} PDF is saved in the archive and downloaded.`);
  } finally {
    await act(async () => root.unmount());
    URL.createObjectURL = createObjectURL;
    HTMLAnchorElement.prototype.click = anchorClick;
    window.setTimeout = timeout;
    delete window.IS_REACT_ACT_ENVIRONMENT;
  }
});

function monthLabelForTest(month) {
  const [year, monthNumber] = month.split('-').map(Number);
  return new Date(Date.UTC(year, monthNumber - 1, 1)).toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function changeSelectValue(element, value) {
  const setValue = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
  setValue.call(element, value);
  element.dispatchEvent(new Event('change', { bubbles: true }));
}
