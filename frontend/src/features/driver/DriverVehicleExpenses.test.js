import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import DriverVehicleExpenses from './DriverVehicleExpenses';
import * as api from '../../api/api';

jest.mock('../../api/api', () => ({
  listVehicleExpenses: jest.fn(),
}));

test('maintenance defaults to all vehicles and all months, with collapsed vehicle cards', async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const vehicles = [
    { _id: 'vehicle-1', vehicleNumber: 'KA01AB1234' },
    { _id: 'vehicle-2', vehicleNumber: 'KA02CD5678' },
  ];
  const today = new Date().toISOString();
  api.listVehicleExpenses.mockResolvedValue({
    data: {
      expenses: [
        { _id: 'expense-1', category: 'Oil', amount: 500, date: today, note: 'Oil change', vehicle: { _id: 'vehicle-1' } },
        { _id: 'expense-2', category: 'Battery', amount: 900, date: today, note: 'Battery swap', vehicle: { _id: 'vehicle-2' } },
      ],
    },
  });
  const container = document.createElement('div');
  const root = createRoot(container);

  await act(async () => {
    root.render(
      <DriverVehicleExpenses
        customerId="customer-1"
        vehicle={vehicles[0]}
        vehicles={vehicles}
        setError={jest.fn()}
        kind="maintenance"
      />,
    );
  });
  expect(container.querySelector('#maintenance-vehicle-filter').value).toBe('all');
  expect(container.querySelector('#maintenance-month-filter').value).toBe('all');
  const groupHeaders = () =>
    Array.from(container.querySelectorAll('button[aria-expanded]')).map((button) => button.textContent);
  expect(groupHeaders().some((text) => text.includes('KA01AB1234'))).toBe(true);
  expect(groupHeaders().some((text) => text.includes('KA02CD5678'))).toBe(true);
  expect(container.textContent).not.toContain('Oil change');

  await act(async () => {
    const select = container.querySelector('#maintenance-vehicle-filter');
    select.value = 'vehicle-1';
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
  expect(groupHeaders().some((text) => text.includes('KA02CD5678'))).toBe(false);
  expect(groupHeaders().some((text) => text.includes('KA01AB1234'))).toBe(true);

  await act(async () => root.unmount());
  globalThis.IS_REACT_ACT_ENVIRONMENT = false;
});
