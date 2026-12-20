import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import VehicleExpensesSection from './VehicleExpensesSection';

const vehicles = [
  { _id: 'vehicle-1', vehicleNumber: 'KA01AB1234' },
  { _id: 'vehicle-2', vehicleNumber: 'KA02CD5678' },
];
const expenses = [
  { vehicle: 'vehicle-1', category: 'Safety Valve', amount: 23000, date: new Date(2025, 11, 5) },
  { vehicle: 'vehicle-1', category: 'Tyre', amount: 1000, date: new Date(2025, 0, 10) },
  { vehicle: 'vehicle-2', category: 'Service', amount: 500, date: new Date(2025, 11, 20) },
];

async function renderSection(container) {
  const root = createRoot(container);
  await act(async () => {
    root.render(
      <VehicleExpensesSection vehicles={vehicles} expenses={expenses} loading={false} hideHeading />
    );
  });
  return root;
}

async function selectYear(container, year) {
  const select = container.querySelector('#vehicle-expense-year');
  await act(async () => {
    select.value = year;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

// Tab 0 is "All months"; tabs 1-12 are January-December.
async function selectMonthTab(container, index) {
  const tab = container.querySelectorAll('[role="tab"]')[index];
  await act(async () => tab.click());
}

test('shows all vehicles, with year and month controls above the vehicle selector', async () => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = await renderSection(container);

  const yearSelect = container.querySelector('#vehicle-expense-year');
  const vehicleInput = container.querySelector('#vehicle-expense-vehicle');
  expect(yearSelect.compareDocumentPosition(vehicleInput) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(vehicleInput.compareDocumentPosition(container.querySelector('.vehicle-expenses-report')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(container.textContent).toContain('KA01AB1234');
  expect(container.textContent).toContain('KA02CD5678');

  await act(async () => root.unmount());
  container.remove();
  global.IS_REACT_ACT_ENVIRONMENT = false;
});

test('filters the vehicle table by selected year and month', async () => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = await renderSection(container);

  await selectYear(container, '2025');
  expect(container.textContent).toContain('Total 2025: Rs 24,500');
  expect(container.textContent).toContain('January 2025');

  await selectMonthTab(container, 12);
  expect(container.textContent).toContain('Total December 2025: Rs 23,500');
  expect(container.textContent).not.toContain('January 2025');

  await act(async () => root.unmount());
  container.remove();
  global.IS_REACT_ACT_ENVIRONMENT = false;
});

test('Download PDF prints every vehicle for the selected period', async () => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = await renderSection(container);
  const originalPrint = window.print;
  window.print = jest.fn();

  await selectYear(container, '2025');
  await selectMonthTab(container, 12);
  const downloadButton = Array.from(container.querySelectorAll('button'))
    .find((button) => button.textContent.trim() === 'Download PDF');
  await act(async () => downloadButton.click());

  expect(window.print).toHaveBeenCalledTimes(1);
  const printArea = container.querySelector('.vehicle-expenses-report');
  expect(printArea.textContent).toContain('KA01AB1234');
  expect(printArea.textContent).toContain('KA02CD5678');
  expect(printArea.textContent).toContain('All vehicles - December 2025: Rs 23,500');

  window.print = originalPrint;
  await act(async () => root.unmount());
  container.remove();
  global.IS_REACT_ACT_ENVIRONMENT = false;
});
