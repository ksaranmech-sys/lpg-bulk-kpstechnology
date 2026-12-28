import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import * as api from '../../api/api';
import VehicleTyreDetails from './VehicleTyreDetails';

jest.mock('../../api/api', () => ({
  updateVehicleTyres: jest.fn(),
  listTripsForVehicle: jest.fn(),
  getVehicleIncomeKm: jest.fn(),
  getVehicle: jest.fn(),
}));

test('shows the latest cumulative trip KM box at the top left of tyre details', async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const now = new Date().toISOString();
  api.listTripsForVehicle.mockResolvedValue({
    data: { trips: [{ status: 'closed', driverKm: 1546, loadingDate: now, closeDate: now }] },
  });
  api.getVehicleIncomeKm.mockResolvedValue({
    data: { months: [{ monthKey: '2026-12', km: 1546, tripCount: 1 }] },
  });
  const container = document.createElement('div');
  const root = createRoot(container);

  await act(async () => {
    root.render(<VehicleTyreDetails vehicle={{ _id: 'vehicle-2', vehicleNumber: 'KA01AB9999', tyres: [] }} />);
  });

  const header = container.querySelector('form > div');
  expect(header.lastElementChild.getAttribute('aria-label')).toBe('Latest cumulative trip KM');
  expect(header.textContent).toContain('1546 km');
  expect(header.querySelector('h3').textContent).toBe('Tyre Details - KA01AB9999');
});

test('renders tyre details as a bordered table with labeled inputs for each position', async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  api.listTripsForVehicle.mockResolvedValue({
    data: { trips: [{ status: 'closed', driverKm: 350, loadingDate: '2026-11-01', closeDate: '2026-11-01' }] },
  });
  api.getVehicleIncomeKm.mockResolvedValue({
    data: { months: [{ monthKey: '2026-11', km: 350, tripCount: 1 }] },
  });
  api.getVehicle.mockResolvedValue({
    data: { vehicle: { _id: 'vehicle-1', vehicleNumber: 'KA01AB1234', lastKnownOdometer: 1000 } },
  });
  const container = document.createElement('div');
  const root = createRoot(container);

  await act(async () => {
    root.render(
      <VehicleTyreDetails
        vehicle={{
          _id: 'vehicle-1',
          vehicleNumber: 'KA01AB1234',
          lastKnownOdometer: 1000,
          tyres: [{ position: 1, tyreNumber: 'TYRE-001', installedOdometerKm: 500, startingTripKm: 100, manualTripMileageKm: 250 }],
        }}
      />
    );
  });

  const table = container.querySelector('.tyre-details-table');
  expect(table).not.toBeNull();
  expect(table.querySelectorAll('thead th')).toHaveLength(7);
  expect(table.querySelector('thead').textContent).toContain('Installed ODO (km)/Starting Cumulative Trip KM');
  expect(table.querySelector('thead').textContent).toContain('Mileage upto now (km)/Trip Mileage upto now');
  expect(table.querySelector('thead').textContent).not.toContain('Installed Odometer');
  expect(table.querySelectorAll('tbody tr')).toHaveLength(9);
  expect(table.querySelector('tbody th[scope="row"]').textContent).toBe('Front Tyre');
  expect(container.querySelector('[aria-label="Tyre Number 1 for Front Tyre"]').value).toBe('TYRE-001');
  expect(container.querySelector('[aria-label="Tyre Number 2 for Front Tyre"]')).not.toBeNull();
  expect(container.querySelector('.tyre-number-fields').children).toHaveLength(2);
  expect(container.querySelectorAll('.tyre-number-field span')).toHaveLength(0);
  expect(container.querySelector('[aria-label="Mileage upto now for Front Tyre (km)"]').value).toBe('500');
  expect(container.querySelector('[aria-label="Starting Cumulative Trip KM for Front Tyre"]').value).toBe('100');
  expect(container.querySelector('[aria-label="Trip Mileage upto now for Front Tyre (km)"]').value).toBe('250');
  expect(container.querySelector('[aria-label="Mileage upto now for Front Tyre (km)"]').readOnly).toBe(true);
  expect(container.querySelector('[aria-label="Trip Mileage upto now for Front Tyre (km)"]').readOnly).toBe(true);
  expect(container.querySelectorAll('.tyre-split')).toHaveLength(18);
  [
    'Installed ODO for Front Tyre (km)',
    'Starting Cumulative Trip KM for Front Tyre',
    'Mileage upto now for Front Tyre (km)',
    'Trip Mileage upto now for Front Tyre (km)',
    'Expected Mileage for Front Tyre (km)',
  ].forEach((label) => {
    const input = container.querySelector(`[aria-label="${label}"]`);
    expect(input.maxLength).toBe(8);
    expect(input.inputMode).toBe('numeric');
  });
  expect(container.querySelectorAll('.tyre-details-input')).toHaveLength(81);

  const startingTripInput = container.querySelector('[aria-label="Starting Cumulative Trip KM for Front Tyre"]');
  const tripMileageInput = container.querySelector('[aria-label="Trip Mileage upto now for Front Tyre (km)"]');
  const startingTripSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  await act(async () => {
    startingTripSetter.call(startingTripInput, '150');
    startingTripInput.dispatchEvent(new Event('input', { bubbles: true }));
  });
  expect(tripMileageInput.value).toBe('200');

  await act(async () => root.unmount());
  globalThis.IS_REACT_ACT_ENVIRONMENT = false;
});
