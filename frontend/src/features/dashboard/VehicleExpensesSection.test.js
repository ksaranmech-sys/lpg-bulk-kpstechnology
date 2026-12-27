import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import VehicleExpensesSection from './VehicleExpensesSection';
import { reportToRows } from './SectionReport';

const vehicles = [
  { _id: 'vehicle-1', vehicleNumber: 'KA01AB1234' },
  { _id: 'vehicle-2', vehicleNumber: 'KA02CD5678' },
];
const year = new Date().getFullYear();
const expenses = [
  { vehicle: 'vehicle-1', category: 'Safety Valve', amount: 23000, date: new Date(year, 11, 5) },
  { vehicle: 'vehicle-1', category: 'Tyre', amount: 1000, date: new Date(year, 0, 10) },
  { vehicle: 'vehicle-2', category: 'Service', amount: 500, date: new Date(year, 11, 20) },
];

async function renderSection(container, filters = {}) {
  const root = createRoot(container);
  await act(async () => {
    root.render(
      <VehicleExpensesSection
        vehicles={vehicles}
        expenses={expenses}
        loading={false}
        vehicleFilter={filters.vehicle ?? 'all'}
        year={year}
        month={filters.month ?? 'all'}
        hideHeading
      />
    );
  });
  return root;
}

test('filters the vehicle table by the month passed in', async () => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = await renderSection(container, { month: '12' });

  expect(container.textContent).toContain(`Total December ${year}: Rs 23,500`);
  expect(container.textContent).not.toContain(`January ${year}`);

  await act(async () => root.unmount());
  container.remove();
  global.IS_REACT_ACT_ENVIRONMENT = false;
});

test('all vehicles and all months are shown by default', async () => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = await renderSection(container);

  expect(container.textContent).toContain(`Total ${year}: Rs 24,500`);
  expect(container.textContent).toContain(`January ${year}`);
  expect(container.querySelector('.vehicle-expenses-report').textContent).toContain('KA01AB1234');
  expect(container.querySelector('.vehicle-expenses-report').textContent).toContain('KA02CD5678');

  await act(async () => root.unmount());
  container.remove();
  global.IS_REACT_ACT_ENVIRONMENT = false;
});

test('the Excel rows label each vehicle table and carry the period title', async () => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = await renderSection(container, { vehicle: 'vehicle-2', month: '12' });

  const rows = reportToRows(container.querySelector('#vehicle-expenses-report')).map((cells) => cells.join(' | '));
  expect(rows[0]).toBe(`Vehicle Expenses - December ${year}`);
  expect(rows).toContain('KA02CD5678 Driver: Unassigned');
  expect(rows).not.toContain('KA01AB1234 Driver: Unassigned');

  await act(async () => root.unmount());
  container.remove();
  global.IS_REACT_ACT_ENVIRONMENT = false;
});

test('a vehicle filter narrows the report to one vehicle', async () => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = await renderSection(container, { vehicle: 'vehicle-2' });

  const report = container.querySelector('.vehicle-expenses-report');
  expect(report.textContent).not.toContain('KA01AB1234');
  expect(report.textContent).toContain('KA02CD5678');
  expect(container.textContent).toContain(`Total ${year}: Rs 500`);

  await act(async () => root.unmount());
  container.remove();
  global.IS_REACT_ACT_ENVIRONMENT = false;
});
