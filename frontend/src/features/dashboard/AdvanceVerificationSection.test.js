import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import * as api from '../../api/api';
import AdvanceVerificationSection from './AdvanceVerificationSection';

jest.mock('../../api/api', () => ({
  listAdvanceVerifications: jest.fn().mockResolvedValue({ data: { uploads: [] } }),
  listTripsForVehicle: jest.fn().mockResolvedValue({ data: { trips: [] } }),
  createAdvanceVerification: jest.fn(),
  downloadAdvanceVerificationFile: jest.fn(),
  deleteAdvanceVerification: jest.fn(),
  getMeta: jest.fn(),
  downloadVerificationSample: jest.fn(),
}));

beforeEach(() => {
  api.getMeta.mockResolvedValue({ data: { verificationSamples: [] } });
});

function mockUploadsForMonth(mock, month, response) {
  mock.mockImplementation(({ month: requestedMonth }) => Promise.resolve(
    requestedMonth === month ? response : { data: { uploads: [] } }
  ));
}

test('offers vehicle/month statement upload and compares advances with the statement', async () => {
  localStorage.clear();
  window.IS_REACT_ACT_ENVIRONMENT = true;
  const date = new Date();
  const month = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
  mockUploadsForMonth(api.listAdvanceVerifications, month, {
    data: {
      uploads: [{
        _id: 'advance-upload-1',
        originalName: 'advance-statement.xlsx',
        defaultVehicleNumber: 'KA01AB1234',
        createdAt: `${month}-04T00:00:00.000Z`,
        advanceRecords: [{ date: `${month}-02T00:00:00.000Z`, amount: 1250 }],
      }, {
        _id: 'advance-upload-2',
        originalName: 'advance-statement-correction.csv',
        defaultVehicleNumber: 'KA01AB1234',
        createdAt: `${month}-05T00:00:00.000Z`,
        advanceRecords: [{ date: `${month}-02T00:00:00.000Z`, amount: 875 }],
      }],
    },
  });
  api.listTripsForVehicle.mockResolvedValue({
    data: {
      trips: [{
        _id: 'previous-trip',
        loadingDate: `${month}-01T00:00:00.000Z`,
        turnDate: `${month}-01T00:00:00.000Z`,
      }, {
        _id: 'trip-1',
        loadingDate: `${month}-02T00:00:00.000Z`,
        unloadingDate: `${month}-03T00:00:00.000Z`,
        turnDate: `${month}-03T00:00:00.000Z`,
        loadingLocation: 'Loading depot',
        unloadingLocation: 'Customer site',
        driverAdvances: [{ amount: 1500 }],
      }],
    },
  });
  const vehicles = [{ _id: 'vehicle-1', vehicleNumber: 'KA01AB1234', driverMobile: '9876543210' }];
  const container = document.createElement('div');
  const root = createRoot(container);

  await act(async () => {
    root.render(<AdvanceVerificationSection vehicles={vehicles} loading={false} />);
  });
  expect(container.querySelectorAll('details')).toHaveLength(0);
  expect(Array.from(container.querySelectorAll('h5')).map((heading) => heading.textContent.trim()))
    .toEqual([`Saved advance statements — ${month}`, 'Trip comparison — KA01AB1234']);
  expect(container.textContent).toContain('Advance Verification');
  expect(container.querySelector('#advance-verification-vehicle').value).toBe('vehicle-1');
  expect(container.querySelector('#advance-verification-month').type).toBe('month');
  expect(container.querySelector('#advance-verification-file').accept).toContain('.pdf');
  expect(container.querySelector('#advance-verification-file').accept).toContain('.xls');
  expect(container.querySelector('#advance-verification-file').accept).toContain('.xlsx');
  expect(container.querySelector('#advance-verification-file').accept).toContain('.csv');
  expect(api.listAdvanceVerifications).toHaveBeenCalledWith({ vehicleId: 'vehicle-1', month });
  expect(container.textContent).toContain('advance-statement.xlsx');
  expect(Array.from(container.querySelectorAll('button'))
    .map((button) => button.textContent.trim())).toEqual(expect.arrayContaining([
    'Download',
    'Delete',
    'Calculate Advance Verification',
  ]));
  expect(container.querySelector('#saved-advance-statement')).toBeNull();
  api.listTripsForVehicle.mockResolvedValue({
    data: {
      trips: [{
        _id: 'previous-trip',
        loadingDate: `${month}-01T00:00:00.000Z`,
        turnDate: `${month}-01T00:00:00.000Z`,
      }, {
        _id: 'trip-1',
        loadingDate: `${month}-02T00:00:00.000Z`,
        unloadingDate: `${month}-03T00:00:00.000Z`,
        turnDate: `${month}-03T00:00:00.000Z`,
        loadingLocation: 'Loading depot',
        unloadingLocation: 'Customer site',
        driverAdvances: [{ amount: 1750 }],
      }],
    },
  });
  await act(async () => {
    Array.from(container.querySelectorAll('button'))
      .find((button) => button.textContent.trim() === 'Calculate Advance Verification')
      .click();
  });
  const advanceHeaders = Array.from(container.querySelectorAll('thead th')).map((header) => header.textContent);
  expect(advanceHeaders).toEqual([
    'S.No',
    'Load Turn',
    'Loading',
    'Unloading',
    'Unloading Date',
    'Advance (Driver)',
    'Advance (Bank)',
    'Advance Vehicle(Total)',
  ]);
  expect(Array.from(container.querySelectorAll('table.advance-comparison-table tbody td'))
    .map((cell) => cell.dataset.label).slice(-8)).toEqual([
    'S.No',
    'Load Turn',
    'Loading',
    'Unloading',
    'Unloading Date',
    'Advance (Driver)',
    'Advance (Bank)',
    'Advance Vehicle(Total)',
  ]);
  expect(container.textContent).toContain(
    new Date(`${month}-01T00:00:00.000Z`).toLocaleDateString('en-IN', { timeZone: 'UTC' })
  );
  expect(container.textContent).toContain('Loading depot');
  expect(container.textContent).toContain('Customer site');
  expect(container.textContent).toContain('₹1,750');
  expect(container.textContent).toContain('₹2,125');
  expect(container.textContent).not.toContain('₹875');
  expect(container.textContent).not.toContain('₹1,250');

  await act(async () => root.unmount());
  delete window.IS_REACT_ACT_ENVIRONMENT;
});

test('includes the previous month statement for a trip that started last month', async () => {
  localStorage.clear();
  window.IS_REACT_ACT_ENVIRONMENT = true;
  const date = new Date();
  const month = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
  const previousDate = new Date(date.getFullYear(), date.getMonth() - 1, 1);
  const previous = `${previousDate.getFullYear()}-${String(previousDate.getMonth() + 1).padStart(2, '0')}`;
  const previousUpload = {
    _id: 'advance-previous-upload',
    originalName: 'advance-previous.csv',
    advanceRecords: [{ date: `${previous}-28T00:00:00.000Z`, amount: 500 }],
  };
  api.listAdvanceVerifications.mockImplementation(({ month: requestedMonth }) => Promise.resolve({
    data: {
      uploads: requestedMonth === previous ? [previousUpload]
        : requestedMonth === month ? [{ _id: 'advance-current-upload', originalName: 'advance.csv', advanceRecords: [] }]
          : [],
    },
  }));
  api.listTripsForVehicle.mockResolvedValue({
    data: {
      trips: [{
        _id: 'advance-cross-month-trip',
        loadingDate: `${previous}-27T00:00:00.000Z`,
        unloadingDate: `${month}-01T00:00:00.000Z`,
        turnDate: `${month}-02T00:00:00.000Z`,
        driverAdvances: [{ amount: 500 }],
      }],
    },
  });
  const container = document.createElement('div');
  const root = createRoot(container);

  try {
    await act(async () => root.render(
      <AdvanceVerificationSection
        vehicles={[{ _id: 'vehicle-cross', vehicleNumber: 'KA01AB1234' }]}
        loading={false}
        selectedVehicleId="vehicle-cross"
        month={month}
      />
    ));
    await act(async () => {
      Array.from(container.querySelectorAll('button'))
        .find((button) => button.textContent.trim() === 'Calculate Advance Verification')
        .click();
    });
    expect(api.listAdvanceVerifications).toHaveBeenCalledWith({ vehicleId: 'vehicle-cross', month: previous });
    expect(container.textContent).toContain('₹500');
  } finally {
    await act(async () => root.unmount());
    delete window.IS_REACT_ACT_ENVIRONMENT;
  }
});

test('calculates from previous and next month statements when this month has none', async () => {
  localStorage.clear();
  window.IS_REACT_ACT_ENVIRONMENT = true;
  const date = new Date();
  const month = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
  const nextDate = new Date(date.getFullYear(), date.getMonth() + 1, 1);
  const next = `${nextDate.getFullYear()}-${String(nextDate.getMonth() + 1).padStart(2, '0')}`;
  api.listAdvanceVerifications.mockImplementation(({ month: requestedMonth }) => Promise.resolve({
    data: {
      uploads: requestedMonth === next ? [{
        _id: 'advance-next-upload',
        originalName: 'advance-next.csv',
        advanceRecords: [{ date: `${month}-02T00:00:00.000Z`, vehicleNumber: 'KA01AB1234', amount: 700 }],
      }] : [],
    },
  }));
  api.listTripsForVehicle.mockResolvedValue({
    data: {
      trips: [{
        _id: 'next-statement-trip',
        loadingDate: `${month}-01T00:00:00.000Z`,
        unloadingDate: `${month}-04T00:00:00.000Z`,
        turnDate: `${month}-05T00:00:00.000Z`,
        driverAdvances: [{ amount: 700 }],
      }],
    },
  });
  const container = document.createElement('div');
  const root = createRoot(container);

  try {
    await act(async () => root.render(
      <AdvanceVerificationSection
        vehicles={[{ _id: 'vehicle-next', vehicleNumber: 'KA01AB1234' }]}
        loading={false}
        selectedVehicleId="vehicle-next"
        month={month}
      />
    ));
    const calculateButton = Array.from(container.querySelectorAll('button'))
      .find((button) => button.textContent.trim() === 'Calculate Advance Verification');
    expect(calculateButton.disabled).toBe(false);
    await act(async () => calculateButton.click());
    expect(api.listAdvanceVerifications).toHaveBeenCalledWith({ vehicleId: 'vehicle-next', month: next });
    expect(container.textContent).toContain('₹700');
  } finally {
    await act(async () => root.unmount());
    delete window.IS_REACT_ACT_ENVIRONMENT;
  }
});

test('restores a completed advance calculation after remounting', async () => {
  localStorage.clear();
  window.IS_REACT_ACT_ENVIRONMENT = true;
  const date = new Date();
  const month = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
  mockUploadsForMonth(api.listAdvanceVerifications, month, {
    data: {
      uploads: [{
        _id: 'advance-persisted-upload',
        originalName: 'advance.csv',
        advanceRecords: [{ date: `${month}-02T00:00:00.000Z`, vehicleNumber: 'KA01AB1234', amount: 875 }],
      }],
    },
  });
  api.listTripsForVehicle.mockResolvedValue({
    data: {
      trips: [{
        _id: 'advance-persisted-trip',
        loadingDate: `${month}-01T00:00:00.000Z`,
        unloadingDate: `${month}-03T00:00:00.000Z`,
        turnDate: `${month}-03T00:00:00.000Z`,
        driverAdvances: [{ amount: 1500 }],
      }],
    },
  });
  const props = {
    vehicles: [{ _id: 'vehicle-persisted', vehicleNumber: 'KA01AB1234' }],
    loading: false,
    selectedVehicleId: 'vehicle-persisted',
    month,
  };
  const container = document.createElement('div');
  const firstRoot = createRoot(container);

  await act(async () => firstRoot.render(<AdvanceVerificationSection {...props} />));
  await act(async () => {
    Array.from(container.querySelectorAll('button'))
      .find((button) => button.textContent.trim() === 'Calculate Advance Verification')
      .click();
  });
  expect(container.textContent).toContain('₹875');
  await act(async () => firstRoot.unmount());

  const refreshedRoot = createRoot(container);
  await act(async () => refreshedRoot.render(<AdvanceVerificationSection {...props} />));

  expect(container.textContent).toContain('₹875');
  await act(async () => refreshedRoot.unmount());
  delete window.IS_REACT_ACT_ENVIRONMENT;
});
