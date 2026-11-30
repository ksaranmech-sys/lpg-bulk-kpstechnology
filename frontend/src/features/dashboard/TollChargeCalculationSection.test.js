import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import * as api from '../../api/api';
import TollChargeCalculationSection from './TollChargeCalculationSection';

jest.mock('../../api/api', () => ({
  calculateTollCharges: jest.fn(),
  listTripsForVehicle: jest.fn(),
}));

test('sums the selected vehicle toll records within each trip interval', async () => {
  window.IS_REACT_ACT_ENVIRONMENT = true;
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
      ],
    },
  });
  api.calculateTollCharges.mockResolvedValue({
    data: {
      records: [
        { date: '2026-10-31', amount: 50, vehicleNumber: 'KA01AB1234' },
        { date: '2026-11-10', amount: 145.75, vehicleNumber: '1234' },
        { date: '2026-11-10', amount: 10 },
        { date: '2026-11-10', amount: 500, vehicleNumber: 'KA02CD5678' },
        { date: '2026-11-14', amount: 100, vehicleNumber: 'KA01AB1234' },
      ],
    },
  });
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
  expect(api.listTripsForVehicle).toHaveBeenCalledWith('vehicle-1');
  expect(container.textContent).toContain('no driver or trip records are changed');
  expect(container.querySelector('#toll-charge-file').accept).toContain('.pdf');
  expect(container.querySelector('#toll-charge-file').accept).toContain('.xlsx');
  expect(container.querySelector('#toll-charge-file').accept).toContain('.csv');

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

  expect(api.calculateTollCharges).toHaveBeenCalledWith(file);
  expect(container.textContent).toContain('₹205.75');
  expect(container.textContent).toContain('Mangalore');
  expect(container.textContent).toContain('Mysore');
  expect(container.textContent).toContain('inclusive');
  const headers = Array.from(container.querySelectorAll('.toll-calculation-table thead th'))
    .map((header) => header.textContent);
  expect(headers).toEqual([
    'S.No',
    'Loading',
    'Unloading',
    'Unloading Date',
    'Toll Calculation (Document)',
  ]);
  const row = container.querySelector('.toll-calculation-table tbody tr');
  expect(row.cells[0].textContent).toBe('1');
  expect(row.cells[3].textContent).toBe('12/11/2026');
  expect(row.cells[4].textContent).toBe('₹205.75');

  await act(async () => root.unmount());
  delete window.IS_REACT_ACT_ENVIRONMENT;
});
