import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import * as api from '../../api/api';
import { previousMonth } from '@kps/shared';
import VerificationCombinedSection from './VerificationCombinedSection';
import { getDashboardSelectionStorageKey } from './verificationStorage';

jest.mock('../../api/api', () => ({
  listVerificationArchives: jest.fn(),
  generateVerificationArchive: jest.fn(),
  downloadVerificationArchiveFile: jest.fn(),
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
});

test('restores the selected vehicle but always shows the previous month', async () => {
  window.IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear();
  const vehicles = [
    { _id: 'vehicle-1', vehicleNumber: 'KA01AB1234', customer: { _id: 'customer-1' } },
    { _id: 'vehicle-2', vehicleNumber: 'KA02CD5678', customer: { _id: 'customer-1' } },
  ];
  const selectionStorageKey = getDashboardSelectionStorageKey(vehicles);
  const month = previousMonth(new Date());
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
  const monthInput = container.querySelector('#verification-month');
  expect(monthInput.value).toBe(monthLabelForTest(month));
  expect(monthInput.readOnly).toBe(true);
  expect(container.querySelector('[data-testid="verification-vehicle-field"]').nextElementSibling)
    .toBe(container.querySelector('[data-testid="verification-month-field"]'));
  expect(container.querySelector('[data-testid="diesel"]').textContent).toBe(`vehicle-2|${month}`);
  expect(container.querySelector('[data-testid="advance"]').textContent).toBe(`vehicle-2|${month}`);
  expect(container.querySelector('[data-testid="toll"]').textContent).toBe(`vehicle-2|${month}`);
  expect(container.textContent).toContain('Previous months are kept in the archive.');
  expect(container.textContent).toContain('Saved 10/12/2026');

  await act(async () => root.unmount());
  delete window.IS_REACT_ACT_ENVIRONMENT;
});

test('saves a selected month PDF for the customer and downloads the archived file', async () => {
  window.IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear();
  const vehicles = [
    { _id: 'vehicle-1', vehicleNumber: 'KA01AB1234', customer: { _id: 'customer-1', companyName: 'Fleet One' } },
    { _id: 'vehicle-2', vehicleNumber: 'KA02CD5678', customer: { _id: 'customer-1', companyName: 'Fleet One' } },
  ];
  const month = previousMonth(new Date());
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
    await act(async () => container.querySelector('button').click());

    expect(api.generateVerificationArchive).toHaveBeenCalledWith({
      customerId: 'customer-1',
      month,
    });
    expect(URL.createObjectURL).toHaveBeenCalledWith(expect.any(Blob));
    expect(HTMLAnchorElement.prototype.click).toHaveBeenCalled();
    expect(container.textContent).toContain(`The ${monthLabelForTest(month)} PDF is saved in the archive and downloaded.`);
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
