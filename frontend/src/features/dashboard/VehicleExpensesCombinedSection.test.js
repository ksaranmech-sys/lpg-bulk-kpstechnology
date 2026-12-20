import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import VehicleExpensesCombinedSection from './VehicleExpensesCombinedSection';

jest.mock('./VehicleExpensesSection', () => {
  const SearchableVehicleSelect = require('../../components/SearchableVehicleSelect').default;
  return ({ vehicles, selectedVehicleId, onSelectedVehicleId }) => (
    <div>
      <SearchableVehicleSelect
        id="combined-expense-vehicle"
        vehicles={vehicles}
        value={selectedVehicleId}
        onChange={onSelectedVehicleId}
      />
      Expense summary for {vehicles.find((vehicle) => vehicle._id === selectedVehicleId)?.vehicleNumber}
    </div>
  );
});

jest.mock('./VehicleExpenseManagementSection', () => ({ vehicles, selectedVehicleId }) => (
  <div>Expense manager for {vehicles.find((vehicle) => vehicle._id === selectedVehicleId)?.vehicleNumber}</div>
));

test('uses one selector for the expense summary and expense manager', async () => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  const vehicles = [
    { _id: 'vehicle-1', vehicleNumber: 'KA01AB1234' },
    { _id: 'vehicle-2', vehicleNumber: 'KA02CD5678' },
  ];
  const container = document.createElement('div');
  const root = createRoot(container);

  await act(async () => {
    root.render(
      <VehicleExpensesCombinedSection
        vehicles={vehicles}
        expenses={[]}
        loading={false}
        customerId="customer-1"
        canManage
      />
    );
  });

  const expensesSection = container.querySelector('[data-dashboard-section="vehicle-expenses"]');
  expect(expensesSection.tagName).toBe('DETAILS');
  expect(expensesSection.open).toBe(false);
  const managementSection = Array.from(container.querySelectorAll('details'))
    .find((section) => section.querySelector(':scope > summary')?.textContent.includes('Manage Vehicle Expenses'));
  expect(managementSection).not.toBeNull();
  expect(managementSection.open).toBe(true);
  await act(async () => {
    expensesSection.querySelector(':scope > summary').click();
  });
  expect(expensesSection.open).toBe(true);
  expect(managementSection.open).toBe(true);
  expect(container.querySelectorAll('[role="combobox"]')).toHaveLength(1);
  expect(container.textContent).toContain('Expense summary for KA01AB1234');
  expect(container.textContent).toContain('Expense manager for KA01AB1234');

  const vehicleInput = container.querySelector('#combined-expense-vehicle');
  await act(async () => vehicleInput.focus());
  await act(async () => {
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setValue.call(vehicleInput, 'KA02CD5678');
    vehicleInput.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () => {
    Array.from(container.querySelectorAll('[role="option"]'))
      .find((option) => option.textContent === 'KA02CD5678')
      .click();
  });

  expect(container.textContent).toContain('Expense summary for KA02CD5678');
  expect(container.textContent).toContain('Expense manager for KA02CD5678');

  await act(async () => root.unmount());
  global.IS_REACT_ACT_ENVIRONMENT = false;
});
