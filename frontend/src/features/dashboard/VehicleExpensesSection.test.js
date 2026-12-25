import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import VehicleExpensesSection from './VehicleExpensesSection';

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

async function renderSection(container) {
  const root = createRoot(container);
  await act(async () => {
    root.render(
      <VehicleExpensesSection vehicles={vehicles} expenses={expenses} loading={false} hideHeading />
    );
  });
  return root;
}

async function selectMonth(container, monthNumber) {
  const select = container.querySelector('#vehicle-expense-month');
  await act(async () => {
    select.value = monthNumber;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

test('shows all vehicles below the header controls', async () => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = await renderSection(container);

  const downloadButton = Array.from(container.querySelectorAll('button'))
    .find((button) => button.textContent.trim() === 'Download PDF');
  const report = container.querySelector('.vehicle-expenses-report');
  expect(downloadButton.compareDocumentPosition(report) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(report.textContent).toContain('KA01AB1234');
  expect(report.textContent).toContain('KA02CD5678');

  await act(async () => root.unmount());
  container.remove();
  global.IS_REACT_ACT_ENVIRONMENT = false;
});

test('filters the vehicle table by month for the current year', async () => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = await renderSection(container);

  expect(container.textContent).toContain(`Total ${year}: Rs 24,500`);
  expect(container.textContent).toContain(`January ${year}`);

  await selectMonth(container, '12');
  expect(container.textContent).toContain(`Total December ${year}: Rs 23,500`);
  expect(container.textContent).not.toContain(`January ${year}`);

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

  await selectMonth(container, '12');
  const downloadButton = Array.from(container.querySelectorAll('button'))
    .find((button) => button.textContent.trim() === 'Download PDF');
  await act(async () => downloadButton.click());

  expect(window.print).toHaveBeenCalledTimes(1);
  const printArea = container.querySelector('.vehicle-expenses-report');
  expect(printArea.textContent).toContain('KA01AB1234');
  expect(printArea.textContent).toContain('KA02CD5678');
  expect(printArea.textContent).toContain(`All vehicles - December ${year}: Rs 23,500`);

  window.print = originalPrint;
  await act(async () => root.unmount());
  container.remove();
  global.IS_REACT_ACT_ENVIRONMENT = false;
});

test('vehicles start collapsed and the toggle expands one table on screen', async () => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = await renderSection(container);

  const toggle = container.querySelector('button[aria-label="Expand KA01AB1234"]');
  expect(toggle.getAttribute('aria-expanded')).toBe('false');
  const section = toggle.closest('section');
  expect(section.querySelector('.vehicle-expenses-collapsed')).toBeTruthy();

  await act(async () => toggle.click());

  expect(container.querySelector('button[aria-label="Collapse KA01AB1234"]').getAttribute('aria-expanded')).toBe('true');
  expect(section.querySelector('.vehicle-expenses-collapsed')).toBeNull();
  expect(container.querySelector('.vehicle-expenses-report').textContent).toContain('KA01AB1234');

  await act(async () => root.unmount());
  container.remove();
  global.IS_REACT_ACT_ENVIRONMENT = false;
});

test('Vehicle filter defaults to all vehicles and narrows the report to one vehicle', async () => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = await renderSection(container);

  const vehicleSelect = container.querySelector('#vehicle-expense-vehicle');
  expect(vehicleSelect.value).toBe('all');
  await act(async () => {
    vehicleSelect.value = 'vehicle-2';
    vehicleSelect.dispatchEvent(new Event('change', { bubbles: true }));
  });

  const report = container.querySelector('.vehicle-expenses-report');
  expect(report.textContent).not.toContain('KA01AB1234');
  expect(report.textContent).toContain('KA02CD5678');
  expect(container.textContent).toContain(`Total ${year}: Rs 500`);

  await act(async () => root.unmount());
  container.remove();
  global.IS_REACT_ACT_ENVIRONMENT = false;
});
