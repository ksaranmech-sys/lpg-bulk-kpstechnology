import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import VehicleExpensesCombinedSection from './VehicleExpensesCombinedSection';

jest.mock('./VehicleExpensesSection', () => ({
  __esModule: true,
  default: () => <div>Expense summary</div>,
  vehicleExpensesPeriodLabel: () => '2026',
  printVehicleExpenses: jest.fn(),
  downloadVehicleExpensesExcel: jest.fn(),
}));

jest.mock('./VehicleExpenseManagementSection', () => ({ vehicles }) => (
  <div>Expense manager for {vehicles.length} vehicles</div>
));

test('shows the expense summary and manager without a separate vehicle picker', async () => {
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
  expect(container.querySelector('#combined-expense-vehicle')).toBeNull();
  expect(container.textContent).toContain('Expense summary');
  expect(container.textContent).toContain('Expense manager for 2 vehicles');

  await act(async () => root.unmount());
  global.IS_REACT_ACT_ENVIRONMENT = false;
});
