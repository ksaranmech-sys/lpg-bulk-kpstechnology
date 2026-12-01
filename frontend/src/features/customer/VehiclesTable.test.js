import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import * as api from '../../api/api';
import VehiclesTable from './VehiclesTable';

jest.mock('../../api/api', () => ({
  addVehicleToCustomer: jest.fn(),
  updateVehicle: jest.fn(),
  deleteVehicle: jest.fn(),
}));

const vehicle = {
  _id: 'vehicle-1',
  vehicleNumber: 'KA01AB1234',
  corporation: 'Bharat Petroleum',
  driverName: 'Driver One',
};

async function renderTable(props) {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement('div');
  const root = createRoot(container);
  await act(async () => root.render(<VehiclesTable {...props} />));
  return {
    container,
    unmount: async () => {
      await act(async () => root.unmount());
      globalThis.IS_REACT_ACT_ENVIRONMENT = false;
    },
  };
}

function changeValue(element, value) {
  const isSelect = element.tagName === 'SELECT';
  const prototype = isSelect ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  const setValue = Object.getOwnPropertyDescriptor(prototype, 'value').set;
  setValue.call(element, value);
  element.dispatchEvent(new Event(isSelect ? 'change' : 'input', { bubbles: true }));
}

test('customer admins can delete vehicles but cannot add them', async () => {
  const view = await renderTable({
    customerId: 'customer-1',
    data: { vehicles: [vehicle] },
    setData: jest.fn(),
    user: { role: 'customer_admin' },
  });

  expect(view.container.textContent).not.toContain('Add Vehicle');
  expect(view.container.textContent).toContain('Delete selected');
  expect(view.container.querySelector('input[type="checkbox"]')).not.toBeNull();

  await view.unmount();
});

test('super admins can add vehicles', async () => {
  const view = await renderTable({
    customerId: 'customer-1',
    data: { vehicles: [vehicle] },
    setData: jest.fn(),
    user: { role: 'super_admin' },
  });

  expect(view.container.textContent).toContain('Add Vehicle');
  expect(view.container.textContent).toContain('Edit selected');
  expect(view.container.textContent).toContain('Delete selected');
  expect(view.container.querySelector('input[type="checkbox"]')).not.toBeNull();

  await view.unmount();
});

test('super admins can manage all vehicles and choose a customer when adding', async () => {
  api.addVehicleToCustomer.mockResolvedValue({
    data: {
      vehicle: {
        _id: 'vehicle-2',
        vehicleNumber: 'KA02AB1234',
        corporation: 'IOC',
        customer: 'customer-1',
      },
    },
  });
  const setData = jest.fn();
  const view = await renderTable({
    data: { vehicles: [vehicle] },
    setData,
    user: { role: 'super_admin' },
    customers: [{ _id: 'customer-1', companyName: 'Customer One' }],
  });

  expect(view.container.textContent).toContain('Add Vehicle');
  expect(view.container.textContent).toContain('Edit selected');
  expect(view.container.textContent).toContain('Delete selected');
  expect(view.container.querySelector('[aria-label="Customer for new vehicle"] option[value="customer-1"]')).not.toBeNull();
  expect(view.container.textContent).toContain('Customer One');

  await act(async () => {
    changeValue(view.container.querySelector('[aria-label="Customer for new vehicle"]'), 'customer-1');
    changeValue(view.container.querySelector('input[pattern="[A-Za-z]{2}.*"]'), 'KA02AB1234');
    changeValue(view.container.querySelector('[aria-label="Corporation"]'), 'IOC');
  });
  await act(async () => view.container.querySelector('form').dispatchEvent(
    new Event('submit', { bubbles: true, cancelable: true })
  ));
  expect(api.addVehicleToCustomer).toHaveBeenCalledWith('customer-1', {
    vehicleNumber: 'KA02AB1234',
    corporation: 'IOC',
  });
  expect(setData).toHaveBeenCalled();

  await view.unmount();
});

test('customer detail can show vehicles without add, delete, or expense controls', async () => {
  const view = await renderTable({
    customerId: 'customer-1',
    data: { vehicles: [vehicle] },
    setData: jest.fn(),
    user: { role: 'super_admin' },
    managementEnabled: false,
    vehicleExpenses: [{ vehicle: 'vehicle-1', amount: 100, date: new Date().toISOString() }],
  });

  expect(view.container.textContent).toContain('KA01AB1234');
  expect(view.container.textContent).not.toContain('Add Vehicle');
  expect(view.container.textContent).not.toContain('Delete selected');
  expect(view.container.textContent).not.toContain('Expenses');
  expect(view.container.querySelector('input[type="checkbox"]')).toBeNull();

  await view.unmount();
});
