import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import DriverList from './DriverList';
import SalarySection from './SalarySection';
import * as api from '../../api/api';

jest.mock('../../api/api', () => ({
  getDriverMonthlySalary: jest.fn().mockResolvedValue({ data: { salaryBalance: 0 } }),
}));

async function selectVehicle(container, inputId, vehicleNumber) {
  const input = container.querySelector(`#${inputId}`);
  await act(async () => input.focus());
  await act(async () => {
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setValue.call(input, vehicleNumber);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () => {
    Array.from(container.querySelectorAll('[role="option"]'))
      .find((option) => option.textContent === vehicleNumber)
      .click();
  });
}

test('filters salary cards by vehicle', async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  api.getDriverMonthlySalary.mockResolvedValue({ data: { salaryBalance: 0 } });
  const vehicles = [
    { _id: 'vehicle-1', vehicleNumber: 'KA01AB1234' },
    { _id: 'vehicle-2', vehicleNumber: 'KA02CD5678' },
  ];
  const container = document.createElement('div');
  const root = createRoot(container);

  await act(async () => {
    root.render(
      <MemoryRouter>
        <SalarySection
          user={{ role: 'customer_admin', customer: 'customer-1' }}
          customerData={{ customer: { companyName: 'KPS Transports' }, vehicles }}
          allDriverUsers={[
            { id: 'driver-1', name: 'Driver One', joiningDate: '2020-01-01', vehicle: 'vehicle-1' },
            { id: 'driver-2', name: 'Driver Two', joiningDate: '2020-01-01', vehicle: 'vehicle-2' },
          ]}
          leaves={[]}
          leavesLoading={false}
        />
      </MemoryRouter>
    );
  });
  await act(async () => {});

  expect(container.querySelectorAll('.salary-summary-block')).toHaveLength(2);
  await selectVehicle(container, 'salary-vehicle-filter', 'KA02CD5678');
  expect(container.querySelectorAll('.salary-summary-block')).toHaveLength(1);
  expect(container.textContent).toContain('Driver Two');
  expect(container.textContent).not.toContain('Driver One');

  await act(async () => root.unmount());
  globalThis.IS_REACT_ACT_ENVIRONMENT = false;
});

test('filters vehicle and driver rows by vehicle', async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const vehicles = [
    { _id: 'vehicle-1', vehicleNumber: 'KA01AB1234', corporation: 'IOC' },
    { _id: 'vehicle-2', vehicleNumber: 'KA02CD5678', corporation: 'BPCL' },
  ];
  const container = document.createElement('div');
  const root = createRoot(container);

  await act(async () => {
    root.render(
      <MemoryRouter>
        <DriverList
          user={{ customer: 'customer-1' }}
          vehicles={vehicles}
          setVehicles={jest.fn()}
          customerData={null}
          setCustomerData={jest.fn()}
          driverUsers={[
            { id: 'driver-1', name: 'Driver One', joiningDate: '2020-01-01', vehicle: 'vehicle-1' },
            { id: 'driver-2', name: 'Driver Two', joiningDate: '2020-01-01', vehicle: 'vehicle-2' },
          ]}
        />
      </MemoryRouter>
    );
  });

  expect(container.querySelectorAll('.list-item')).toHaveLength(2);
  await selectVehicle(container, 'driver-list-vehicle-filter', 'KA02CD5678');
  expect(container.querySelectorAll('.list-item')).toHaveLength(1);
  expect(container.textContent).toContain('KA02CD5678, BPCL');
  expect(container.textContent).toContain('Driver Two');
  expect(container.textContent).not.toContain('KA01AB1234');
  expect(container.textContent).not.toContain('Driver One');

  await act(async () => root.unmount());
  globalThis.IS_REACT_ACT_ENVIRONMENT = false;
});

