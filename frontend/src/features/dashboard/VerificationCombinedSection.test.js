import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import * as api from '../../api/api';
import VerificationCombinedSection from './VerificationCombinedSection';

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

function changeValue(element, value) {
  const prototype = element.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  const setValue = Object.getOwnPropertyDescriptor(prototype, 'value').set;
  setValue.call(element, value);
  element.dispatchEvent(new Event('change', { bubbles: true }));
}

test('restores selected vehicle and month after remounting', async () => {
  window.IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear();
  const vehicles = [
    { _id: 'vehicle-1', vehicleNumber: 'KA01AB1234', customer: { _id: 'customer-1' } },
    { _id: 'vehicle-2', vehicleNumber: 'KA02CD5678', customer: { _id: 'customer-1' } },
  ];
  const container = document.createElement('div');
  const firstRoot = createRoot(container);

  await act(async () => firstRoot.render(<VerificationCombinedSection vehicles={vehicles} loading={false} />));
  await act(async () => {
    changeValue(container.querySelector('#verification-vehicle'), 'vehicle-2');
    changeValue(container.querySelector('#verification-month'), '2026-03');
  });
  expect(container.querySelector('[data-testid="diesel"]').textContent).toBe('vehicle-2|2026-03');
  await act(async () => firstRoot.unmount());

  const refreshedRoot = createRoot(container);
  await act(async () => refreshedRoot.render(<VerificationCombinedSection vehicles={vehicles} loading={false} />));

  expect(container.querySelector('#verification-vehicle').value).toBe('vehicle-2');
  expect(container.querySelector('#verification-month').value).toBe('2026-03');
  expect(container.querySelector('[data-testid="diesel"]').textContent).toBe('vehicle-2|2026-03');
  expect(container.querySelector('[data-testid="advance"]').textContent).toBe('vehicle-2|2026-03');
  expect(container.querySelector('[data-testid="toll"]').textContent).toBe('vehicle-2|2026-03');

  await act(async () => refreshedRoot.unmount());
  delete window.IS_REACT_ACT_ENVIRONMENT;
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
    await act(async () => changeValue(container.querySelector('#verification-month'), '2026-03'));
    await act(async () => container.querySelector('button').click());

    expect(api.generateVerificationArchive).toHaveBeenCalledWith({
      customerId: 'customer-1',
      month: '2026-03',
    });
    expect(URL.createObjectURL).toHaveBeenCalledWith(expect.any(Blob));
    expect(HTMLAnchorElement.prototype.click).toHaveBeenCalled();
    expect(container.textContent).toContain('The March 2026 PDF is saved in the archive and downloaded.');
  } finally {
    await act(async () => root.unmount());
    URL.createObjectURL = createObjectURL;
    HTMLAnchorElement.prototype.click = anchorClick;
    window.setTimeout = timeout;
    delete window.IS_REACT_ACT_ENVIRONMENT;
  }
});
