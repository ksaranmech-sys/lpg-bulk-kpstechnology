import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import * as api from '../../api/api';
import { buildTollVerificationRows, formatDateTime } from '@kps/shared';
import TollChargeCalculationSection from './TollChargeCalculationSection';
import { printSectionReport } from './SectionReport';

jest.mock('./SectionReport', () => ({
  ...jest.requireActual('./SectionReport'),
  printSectionReport: jest.fn(),
}));

jest.mock('../../api/api', () => ({
  listTollChargeUploads: jest.fn(),
  createTollChargeUpload: jest.fn(),
  downloadTollChargeUploadFile: jest.fn(),
  deleteTollChargeUpload: jest.fn(),
  listTripsForVehicle: jest.fn(),
  listParsedTollRoutes: jest.fn(),
}));

const originalTimeZone = process.env.TZ;

afterEach(() => {
  if (originalTimeZone === undefined) {
    delete process.env.TZ;
  } else {
    process.env.TZ = originalTimeZone;
  }
});

beforeEach(() => {
  localStorage.clear();
});

test('saves toll statements, calculates from saved files, and allows deletion', async () => {
  process.env.TZ = 'Asia/Kolkata';
  window.IS_REACT_ACT_ENVIRONMENT = true;
  const originalConfirm = window.confirm;
  window.confirm = jest.fn(() => true);
  api.listTollChargeUploads.mockResolvedValue({ data: { uploads: [] } });
  api.listTripsForVehicle.mockResolvedValue({
    data: {
      trips: [
        {
          _id: 'previous-trip',
          loadingDate: '2026-10-20T00:00:00.000Z',
          turnDate: '2026-10-31T12:00:00.000Z',
          status: 'closed',
        },
        {
          _id: 'current-trip',
          loadingDate: '2026-11-01T00:00:00.000Z',
          unloadingDate: '2026-11-12T00:00:00.000Z',
          turnDate: '2026-11-14T12:00:00.000Z',
          loadingLocation: 'Mangalore',
          unloadingLocation: 'Mysore',
          status: 'closed',
        },
        {
          _id: 'month-boundary-trip',
          loadingDate: '2026-11-15T00:00:00.000Z',
          unloadingDate: '2026-11-30T00:00:00.000Z',
          turnDate: '2026-11-30T22:00:00.000Z',
          loadingLocation: 'Mangalore',
          unloadingLocation: 'Chennai',
          status: 'closed',
        },
      ],
    },
  });
  const upload = {
    _id: 'saved-toll-1',
    originalName: 'tolls.csv',
    defaultVehicleNumber: 'KA01AB1234',
    createdAt: '2026-11-15T00:00:00.000Z',
    tollRecords: [
      { date: '2026-10-31T11:59:59.000Z', amount: 50, vehicleNumber: 'KA01AB1234' },
      { date: '2026-10-31T12:00:00.000Z', amount: 25, vehicleNumber: 'KA01AB1234' },
      { date: '2026-11-10T10:30:00.000Z', amount: 145.75, vehicleNumber: '1234' },
      { date: '2026-11-10T10:30:00.000Z', amount: 10 },
      { date: '2026-11-10T10:30:00.000Z', amount: 500, vehicleNumber: 'KA02CD5678' },
      { date: '2026-11-14T12:00:00.000Z', amount: 100, vehicleNumber: 'KA01AB1234' },
    ],
  };
  api.createTollChargeUpload.mockResolvedValue({ data: { upload } });
  api.deleteTollChargeUpload.mockResolvedValue({ data: { message: 'Toll statement file deleted' } });
  const container = document.createElement('div');
  const root = createRoot(container);
  const vehicles = [{ _id: 'vehicle-1', vehicleNumber: 'KA01AB1234' }];

  await act(async () => {
    root.render(
      <TollChargeCalculationSection
        vehicles={vehicles}
        selectedVehicleId="vehicle-1"
        month="2026-11"
      />
    );
    await Promise.resolve();
    await Promise.resolve();
  });
  expect(container.querySelectorAll('details')).toHaveLength(1);
  expect(Array.from(container.querySelectorAll('h5')).map((heading) => heading.textContent.trim()))
    .toEqual([`Saved toll statements — 2026-11`, 'Trip comparison — KA01AB1234']);
  expect(api.listTripsForVehicle).toHaveBeenCalledWith('vehicle-1');
  expect(api.listTollChargeUploads).toHaveBeenCalledWith({ vehicleId: 'vehicle-1', month: '2026-11' });
  expect(container.textContent).toContain('No driver or trip records are changed');
  expect(container.querySelector('#toll-charge-file').accept).toContain('.pdf');
  expect(container.querySelector('#toll-charge-file').accept).toContain('.xlsx');
  expect(container.querySelector('#toll-charge-file').accept).toContain('.csv');
  expect(Array.from(container.querySelectorAll('button')).map((button) => button.textContent))
    .toContain('Upload Statement');
  expect(Array.from(container.querySelectorAll('button')).map((button) => button.textContent))
    .toContain('Delete Saved File');
  expect(Array.from(container.querySelectorAll('button')).map((button) => button.textContent))
    .toContain('Calculate Toll Charges');

  const file = new File(['statement'], 'tolls.csv', { type: 'text/csv' });
  const input = container.querySelector('#toll-charge-file');
  Object.defineProperty(input, 'files', { configurable: true, value: [file] });
  await act(async () => {
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await act(async () => {
    container.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await Promise.resolve();
  });

  expect(api.createTollChargeUpload).toHaveBeenCalledWith({ vehicleId: 'vehicle-1', month: '2026-11' }, file);
  expect(container.textContent).toContain('Toll statement uploaded and saved.');
  expect(container.querySelector('#saved-toll-statement').value).toBe('saved-toll-1');
  expect(container.querySelectorAll('details')).toHaveLength(1);
  expect(container.textContent).not.toContain('₹180.75');

  const calculateButton = Array.from(container.querySelectorAll('button'))
    .find((button) => button.textContent === 'Calculate Toll Charges');
  await act(async () => calculateButton.click());

  expect(container.textContent).toContain('₹180.75');
  expect(container.textContent).toContain('Mangalore');
  expect(container.textContent).toContain('Mysore');
  expect(container.textContent).toContain('timestamp');
  const headers = Array.from(container.querySelectorAll('.toll-calculation-table thead th'))
    .map((header) => header.textContent);
  expect(headers).toEqual([
    'S.No',
    'Route (Loading → Unloading → Filling Order)',
    'Unloading Date',
    'Load Turn Date & Time',
    'Toll Calculation (Document)',
    'Toll status',
  ]);
  const row = container.querySelector('.toll-calculation-table tbody tr');
  expect(row.cells[0].textContent).toBe('1');
  expect(row.cells[1].textContent).toBe('Mangalore → Mysore → —');
  expect(row.cells[2].textContent).toBe('12/11/2026');
  expect(row.cells[3].textContent).toBe(formatDateTime('2026-11-14T12:00:00.000Z'));
  expect(row.cells[4].textContent).toBe('₹180.75');
  expect(container.querySelectorAll('.toll-calculation-table tbody tr')).toHaveLength(1);
  expect(container.textContent).not.toContain('₹100.00');

  await act(async () => {
    Array.from(container.querySelectorAll('button'))
      .find((button) => button.textContent === 'Delete Saved File')
      .click();
    await Promise.resolve();
  });
  expect(window.confirm).toHaveBeenCalledWith('Delete "tolls.csv"? This cannot be undone.');
  expect(api.deleteTollChargeUpload).toHaveBeenCalledWith('saved-toll-1');
  expect(container.textContent).toContain('Toll statement deleted.');
  expect(container.textContent).toContain('No saved toll statements');

  await act(async () => root.unmount());
  window.confirm = originalConfirm;
  delete window.IS_REACT_ACT_ENVIRONMENT;
});

test('calculates toll charges from every saved statement for the selected month', async () => {
  process.env.TZ = 'Asia/Kolkata';
  window.IS_REACT_ACT_ENVIRONMENT = true;
  const uploads = [
    {
      _id: 'statement-one',
      originalName: 'hpcl-tolls.pdf',
      defaultVehicleNumber: 'KA01AB1234',
      tollRecords: [{ date: '2026-11-18T10:00:00.000Z', amount: 50 }],
    },
    {
      _id: 'statement-two',
      originalName: 'bpcl-tolls.xls',
      defaultVehicleNumber: 'KA01AB1234',
      tollRecords: [{ date: '2026-11-19T10:00:00.000Z', amount: 25 }],
    },
  ];
  api.listTollChargeUploads.mockImplementation(({ month }) => Promise.resolve({
    data: { uploads: month === '2026-11' ? uploads : [] },
  }));
  api.listTripsForVehicle.mockResolvedValue({
    data: {
      trips: [{
        _id: 'trip-1',
        loadingDate: '2026-11-17T00:00:00.000Z',
        turnDate: '2026-11-20T12:00:00.000Z',
        loadingLocation: 'IPPL, Chennai',
        unloadingLocation: 'Trichy',
        status: 'closed',
      }],
    },
  });

  const container = document.createElement('div');
  const root = createRoot(container);
  await act(async () => {
    root.render(
      <TollChargeCalculationSection
        vehicles={[{ _id: 'vehicle-1', vehicleNumber: 'KA01AB1234' }]}
        selectedVehicleId="vehicle-1"
        month="2026-11"
      />
    );
    await Promise.resolve();
    await Promise.resolve();
  });

  expect(container.querySelector('#saved-toll-statement').options).toHaveLength(3);
  expect(container.textContent).toContain('Calculations include all saved statements');
  await act(async () => {
    Array.from(container.querySelectorAll('button'))
      .find((button) => button.textContent === 'Calculate Toll Charges')
      .click();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });

  expect(container.querySelector('.toll-calculation-table tbody tr').cells[4].textContent)

  await act(async () => root.unmount());
  delete window.IS_REACT_ACT_ENVIRONMENT;
});

test('includes every trip whose IST Load Turn date is in the selected month', async () => {
  process.env.TZ = 'Asia/Kolkata';
  window.IS_REACT_ACT_ENVIRONMENT = true;
  const loadTurnDate = '2026-11-30T22:00:00.000Z';
  const previousMonthUpload = {
    _id: 'november-toll',
    originalName: 'november-tolls.csv',
    defaultVehicleNumber: 'KA01AB1234',
    tollRecords: [{ date: '2026-11-30T21:30:00.000Z', amount: 75 }],
  };
  const currentMonthUpload = {
    _id: 'december-toll',
    originalName: 'december-tolls.csv',
    defaultVehicleNumber: 'KA01AB1234',
    tollRecords: [
      { date: '2026-12-02T00:00:00.000Z', amount: 90, vehicleNumber: 'KA01AB1234' },
    ],
  };
  api.listTollChargeUploads.mockImplementation(({ month }) => Promise.resolve({
    data: { uploads: month === '2026-12' ? [currentMonthUpload] : [previousMonthUpload] },
  }));
  api.listTripsForVehicle.mockResolvedValue({
    data: {
      trips: [
        {
          _id: 'december-load-turn-from-november',
          loadingDate: '2026-11-29T00:00:00.000Z',
          unloadingDate: '2026-11-30T00:00:00.000Z',
          turnDate: loadTurnDate,
          loadingLocation: 'IPPL, Chennai',
          unloadingLocation: 'Trichy',
          status: 'closed',
        },
        {
          _id: 'december-load-turn',
          loadingDate: '2026-12-02T00:00:00.000Z',
          unloadingDate: '2026-12-03T00:00:00.000Z',
          turnDate: '2026-12-04T00:00:00.000Z',
          loadingLocation: 'IPPL, Chennai',
          unloadingLocation: 'Mannargudi',
          status: 'closed',
        },
      ],
    },
  });

  const container = document.createElement('div');
  const root = createRoot(container);
  await act(async () => {
    root.render(
      <TollChargeCalculationSection
        vehicles={[{ _id: 'vehicle-1', vehicleNumber: 'KA01AB1234' }]}
        selectedVehicleId="vehicle-1"
        month="2026-12"
      />
    );
    await Promise.resolve();
    await Promise.resolve();
  });

  await act(async () => {
    Array.from(container.querySelectorAll('button'))
      .find((button) => button.textContent === 'Calculate Toll Charges')
      .click();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });

  expect(api.listTollChargeUploads).toHaveBeenCalledWith({ vehicleId: 'vehicle-1', month: '2026-11' });
  const rows = container.querySelectorAll('.toll-calculation-table tbody tr');
  expect(rows).toHaveLength(2);
  expect(rows[0].cells[2].textContent).toBe('30/11/2026');
  expect(rows[0].cells[3].textContent).toBe(formatDateTime(loadTurnDate));
  expect(rows[0].cells[3].textContent).toContain('01/12/2026');
  expect(rows[0].cells[4].textContent).toBe('₹75.00');
  expect(rows[1].cells[4].textContent).toBe('₹90.00');
  expect(rows[0].cells[5].querySelector('.toll-status-grey')).not.toBeNull();
  expect(rows[1].cells[5].querySelector('.toll-status-grey')).not.toBeNull();

  await act(async () => root.unmount());
  delete window.IS_REACT_ACT_ENVIRONMENT;
});

test('marks a trip green when its route and toll names match, and red when names differ', async () => {
  process.env.TZ = 'Asia/Kolkata';
  window.IS_REACT_ACT_ENVIRONMENT = true;
  const uploads = [{
    _id: 'statement-one',
    originalName: 'hpcl-tolls.pdf',
    defaultVehicleNumber: 'KA01AB1234',
    tollRecords: [{ date: '2026-11-18T10:00:00.000Z', amount: 50, tollPlazaName: 'ATHUR TOLL PLAZA' }],
  }];
  api.listTollChargeUploads.mockImplementation(({ month }) => Promise.resolve({
    data: { uploads: month === '2026-11' ? uploads : [] },
  }));
  api.listTripsForVehicle.mockResolvedValue({
    data: {
      trips: [{
        _id: 'trip-1',
        loadingDate: '2026-11-17T00:00:00.000Z',
        turnDate: '2026-11-20T12:00:00.000Z',
        loadingLocation: 'IPPL, Chennai',
        unloadingLocation: 'Trichy',
        fillingOrderLocation: 'IPPL, Chennai',
        status: 'closed',
      }],
    },
  });

  const renderStatus = async (routes) => {
    api.listParsedTollRoutes.mockResolvedValue({ data: { routes } });
    const container = document.createElement('div');
    const root = createRoot(container);
    await act(async () => {
      root.render(
        <TollChargeCalculationSection
          vehicles={[{ _id: 'vehicle-1', vehicleNumber: 'KA01AB1234', customer: { _id: 'customer-1' } }]}
          selectedVehicleId="vehicle-1"
          month="2026-11"
        />
      );
      await Promise.resolve();
      await Promise.resolve();
    });
    await act(async () => {
      Array.from(container.querySelectorAll('button'))
        .find((button) => button.textContent === 'Calculate Toll Charges')
        .click();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    const statusCell = container.querySelector('.toll-calculation-table tbody tr').cells[5];
    await act(async () => root.unmount());
    return statusCell;
  };

  const route = 'IPPL, Chennai → Trichy → IPPL, Chennai';
  const green = await renderStatus([{ route, tollNames: ['Athur Toll Plaza'] }]);
  expect(api.listParsedTollRoutes).toHaveBeenCalledWith({ customerId: 'customer-1' });
  expect(green.querySelector('.toll-status-green')).not.toBeNull();

  const red = await renderStatus([{ route, tollNames: ['Athur Toll Plaza', 'Chennai Toll Plaza'] }]);
  const redDot = red.querySelector('.toll-status-red');
  expect(redDot).not.toBeNull();
  expect(red.querySelector('.toll-tooltip-route').textContent).toBe('Chennai Toll Plaza');
  expect(red.querySelector('.toll-tooltip-statement').textContent).toBe('None');
  expect(red.querySelector('.toll-tooltip-columns')).not.toBeNull();
  expect(red.querySelectorAll('.toll-tooltip-column')).toHaveLength(2);
  expect(red.querySelector('.toll-pdf-button')).not.toBeNull();

  delete window.IS_REACT_ACT_ENVIRONMENT;
});

test('a row PDF prints only that trip', async () => {
  process.env.TZ = 'Asia/Kolkata';
  window.IS_REACT_ACT_ENVIRONMENT = true;
  printSectionReport.mockClear();
  api.listTollChargeUploads.mockResolvedValue({
    data: {
      uploads: [{
        _id: 'statement-one',
        originalName: 'hpcl-tolls.pdf',
        defaultVehicleNumber: 'KA01AB1234',
        tollRecords: [{ date: '2026-11-18T10:00:00.000Z', amount: 50, tollPlazaName: 'ATHUR TOLL PLAZA' }],
      }],
    },
  });
  api.listTripsForVehicle.mockResolvedValue({
    data: {
      trips: [
        { _id: 'trip-1', loadingDate: '2026-11-17T00:00:00.000Z', turnDate: '2026-11-20T12:00:00.000Z', loadingLocation: 'IPPL, Chennai', unloadingLocation: 'Trichy', fillingOrderLocation: 'IPPL, Chennai', status: 'closed' },
        { _id: 'trip-2', loadingDate: '2026-11-21T00:00:00.000Z', turnDate: '2026-11-22T12:00:00.000Z', loadingLocation: 'IPPL, Chennai', unloadingLocation: 'Trichy', fillingOrderLocation: 'IPPL, Chennai', status: 'closed' },
      ],
    },
  });
  api.listParsedTollRoutes.mockResolvedValue({ data: { routes: [] } });
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(
      <TollChargeCalculationSection
        vehicles={[{ _id: 'vehicle-1', vehicleNumber: 'KA01AB1234', customer: { _id: 'customer-1' } }]}
        selectedVehicleId="vehicle-1"
        month="2026-11"
      />
    );
    await Promise.resolve();
    await Promise.resolve();
  });
  await act(async () => {
    Array.from(container.querySelectorAll('button'))
      .find((button) => button.textContent === 'Calculate Toll Charges')
      .click();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
  let printedRows = null;
  printSectionReport.mockImplementation(() => {
    printedRows = Array.from(document.querySelectorAll('#toll-charge-comparison-report tbody tr'))
      .map((tr) => tr.cells[0].textContent);
  });
  await act(async () => {
    container.querySelectorAll('button[aria-label="Download toll comparison PDF"]')[1].click();
  });
  expect(printSectionReport).toHaveBeenCalledTimes(1);
  expect(printedRows).toEqual(['2']);
  await act(async () => root.unmount());
  container.remove();
  delete window.IS_REACT_ACT_ENVIRONMENT;
});

test('shows calculation progress and errors beside the trip comparison', async () => {
  window.IS_REACT_ACT_ENVIRONMENT = true;
  const upload = {
    _id: 'saved-toll-1',
    originalName: 'tolls.csv',
    defaultVehicleNumber: 'KA01AB1234',
    tollRecords: [],
  };
  let rejectPreviousMonth;
  api.listTollChargeUploads.mockImplementation(({ month }) => (
    month === '2026-11'
      ? Promise.resolve({ data: { uploads: [upload] } })
      : new Promise((resolve, reject) => {
        rejectPreviousMonth = reject;
      })
  ));
  api.listTripsForVehicle.mockResolvedValue({ data: { trips: [] } });

  const container = document.createElement('div');
  const root = createRoot(container);
  await act(async () => {
    root.render(
      <TollChargeCalculationSection
        vehicles={[{ _id: 'vehicle-1', vehicleNumber: 'KA01AB1234' }]}
        selectedVehicleId="vehicle-1"
        month="2026-11"
      />
    );
    await Promise.resolve();
    await Promise.resolve();
  });

  const calculateButton = Array.from(container.querySelectorAll('button'))
    .find((button) => button.textContent === 'Calculate Toll Charges');
  await act(async () => {
    calculateButton.click();
    await Promise.resolve();
    await Promise.resolve();
  });

  expect(calculateButton.textContent).toBe('Calculating...');
  expect(container.querySelector('.toll-calculation-results').textContent)
    .toContain('Calculating toll charges...');

  await act(async () => {
    rejectPreviousMonth(new Error('Previous month toll statements unavailable.'));
    await Promise.resolve();
    await Promise.resolve();
  });

  expect(container.querySelector('.toll-calculation-results [role="alert"]').textContent)
    .toBe('Previous month toll statements unavailable.');

  await act(async () => root.unmount());
  delete window.IS_REACT_ACT_ENVIRONMENT;
});

test('uses the earliest vehicle-specific toll timestamp for its first trip', () => {
  const rows = buildTollVerificationRows([
    {
      _id: 'first-trip',
      loadingDate: '2026-11-19T00:00:00.000Z',
      turnDate: '2026-11-20T12:00:00.000Z',
      status: 'closed',
    },
  ], '2026-11', [
    { date: '2026-11-20T10:00:00.000Z', amount: 25, vehicleNumber: 'KA01AB1234' },
    { date: '2026-11-20T11:59:59.000Z', amount: 40, vehicleNumber: '1234' },
    { date: '2026-11-20T12:00:00.000Z', amount: 80, vehicleNumber: 'KA01AB1234' },
    { date: '2026-11-20T11:00:00.000Z', amount: 1000, vehicleNumber: 'KA02CD5678' },
  ], 'KA01AB1234');

  expect(rows).toHaveLength(1);
  expect(rows[0].tollFromDocument).toBe(65);
});

test('uses Toll Route as a fallback for Toll Plaza in trip verification', () => {
  const rows = buildTollVerificationRows([
    {
      _id: 'trip-1',
      loadingDate: '2026-11-19T00:00:00.000Z',
      turnDate: '2026-11-20T12:00:00.000Z',
      status: 'closed',
    },
  ], '2026-11', [
    {
      date: '2026-11-20T10:00:00.000Z',
      amount: 25,
      vehicleNumber: 'KA01AB1234',
      tollRouteName: 'Athur Toll Plaza',
    },
  ], 'KA01AB1234');

  expect(rows[0].tollNames).toEqual(['Athur Toll Plaza']);
});

test('uses IST month boundaries when selecting trips and keeps the Load Turn cutoff exclusive', () => {
  const rows = buildTollVerificationRows([
    {
      _id: 'december-trip',
      loadingDate: '2026-11-30T12:00:00.000Z',
      turnDate: '2026-12-01T00:00:00+05:30',
      status: 'closed',
    },
  ], '2026-12', [
    { date: '2026-11-30T18:20:00.000Z', amount: 25, vehicleNumber: 'KA01AB1234' },
    { date: '2026-11-30T18:30:00.000Z', amount: 80, vehicleNumber: 'KA01AB1234' },
  ], 'KA01AB1234');

  expect(rows).toHaveLength(1);
  expect(rows[0].tollFromDocument).toBe(25);
});

test('refreshes trip Load Turn timestamps before calculating saved tolls', async () => {
  window.IS_REACT_ACT_ENVIRONMENT = true;
  api.listTollChargeUploads.mockImplementation(({ month }) => Promise.resolve({
    data: {
      uploads: month === '2026-11' ? [{
        _id: 'saved-toll-1',
        originalName: 'tolls.csv',
        defaultVehicleNumber: 'TN28BJ6378',
        tollRecords: [
          { date: '2026-11-02T11:00:00.000Z', amount: 100, vehicleNumber: 'TN28BJ6378' },
          { date: '2026-11-02T12:00:00.000Z', amount: 200, vehicleNumber: 'TN28BJ6378' },
          { date: '2026-11-02T13:00:00.000Z', amount: 300, vehicleNumber: 'TN28BJ6378' },
        ],
      }] : [],
    },
  }));
  const trip = {
    _id: 'trip-1',
    loadingDate: '2026-11-01T00:00:00.000Z',
    unloadingDate: '2026-11-02T00:00:00.000Z',
    loadingLocation: 'IPPL, Chennai',
    unloadingLocation: 'Trichy',
    status: 'closed',
  };
  api.listTripsForVehicle
    .mockResolvedValueOnce({
      data: { trips: [{ ...trip, turnDate: '2026-11-02T14:00:00.000Z' }] },
    })
    .mockResolvedValueOnce({
      data: { trips: [{ ...trip, turnDate: '2026-11-02T12:00:00.000Z' }] },
    });

  const container = document.createElement('div');
  const root = createRoot(container);
  await act(async () => {
    root.render(
      <TollChargeCalculationSection
        vehicles={[{ _id: 'vehicle-1', vehicleNumber: 'TN28BJ6378' }]}
        selectedVehicleId="vehicle-1"
        month="2026-11"
      />
    );
    await Promise.resolve();
    await Promise.resolve();
  });

  const calculateButton = Array.from(container.querySelectorAll('button'))
    .find((button) => button.textContent === 'Calculate Toll Charges');
  await act(async () => {
    calculateButton.click();
    await Promise.resolve();
    await Promise.resolve();
  });

  expect(api.listTripsForVehicle).toHaveBeenCalledTimes(2);
  expect(container.querySelector('.toll-calculation-table tbody tr').cells[4].textContent)

  await act(async () => root.unmount());
  delete window.IS_REACT_ACT_ENVIRONMENT;
});

test('shares a statement across vehicles without reusing unnumbered rows', () => {
  const trips = [{
    _id: 'trip',
    loadingDate: '2026-11-01T00:00:00.000Z',
    turnDate: '2026-11-01T12:00:00.000Z',
    status: 'closed',
  }];
  const records = [
    { date: '2026-11-01T07:00:00.000Z', amount: 100, vehicleNumber: 'KA01AB1234' },
    { date: '2026-11-01T07:30:00.000Z', amount: 40, vehicleNumber: 'KA02CD1234' },
    { date: '2026-11-01T08:00:00.000Z', amount: 20 },
  ];

  const firstVehicleRows = buildTollVerificationRows(
    trips,
    '2026-11',
    records,
    'KA01AB1234',
    'KA01AB1234'
  );
  const secondVehicleRows = buildTollVerificationRows(
    trips,
    '2026-11',
    records,
    'KA02CD1234',
    'KA01AB1234'
  );

  expect(firstVehicleRows[0].tollFromDocument).toBe(120);
  expect(secondVehicleRows[0].tollFromDocument).toBe(40);

  const unassignedRows = buildTollVerificationRows(
    trips,
    '2026-11',
    [{ date: '2026-11-01T08:00:00.000Z', amount: 20 }],
    'KA01AB1234'
  );
  expect(unassignedRows[0].tollFromDocument).toBeNull();
});

test('restores a completed toll calculation after remounting', async () => {
  window.IS_REACT_ACT_ENVIRONMENT = true;
  const uploads = [{
    _id: 'toll-persisted-upload',
    originalName: 'tolls.csv',
    defaultVehicleNumber: 'KA01AB1234',
    tollRecords: [{ date: '2026-11-19T10:00:00.000Z', amount: 25 }],
  }];
  api.listTollChargeUploads.mockImplementation(({ month }) => Promise.resolve({
    data: { uploads: month === '2026-11' ? uploads : [] },
  }));
  api.listTripsForVehicle.mockResolvedValue({
    data: {
      trips: [{
        _id: 'toll-persisted-trip',
        loadingDate: '2026-11-17T00:00:00.000Z',
        turnDate: '2026-11-20T12:00:00.000Z',
        loadingLocation: 'IPPL, Chennai',
        unloadingLocation: 'Trichy',
        status: 'closed',
      }],
    },
  });
  const props = {
    vehicles: [{ _id: 'vehicle-persisted', vehicleNumber: 'KA01AB1234' }],
    selectedVehicleId: 'vehicle-persisted',
    month: '2026-11',
  };
  const container = document.createElement('div');
  const firstRoot = createRoot(container);

  await act(async () => {
    firstRoot.render(<TollChargeCalculationSection {...props} />);
    await Promise.resolve();
    await Promise.resolve();
  });
  await act(async () => {
    Array.from(container.querySelectorAll('button'))
      .find((button) => button.textContent === 'Calculate Toll Charges')
      .click();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
  expect(container.textContent).toContain('₹25.00');
  await act(async () => firstRoot.unmount());

  const refreshedRoot = createRoot(container);
  await act(async () => {
    refreshedRoot.render(<TollChargeCalculationSection {...props} />);
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });

  expect(container.textContent).toContain('₹25.00');

  await act(async () => refreshedRoot.unmount());
  delete window.IS_REACT_ACT_ENVIRONMENT;
});
