import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import VehicleReminderMaintenanceSection from './VehicleReminderMaintenanceSection';

jest.mock('./VehicleReminderEditor', () => ({ vehicles, selectedVehicleId, periodControls }) => (
  <div>
    <span>Reminder for {vehicles.find((vehicle) => vehicle._id === selectedVehicleId)?.vehicleNumber}</span>
    {periodControls}
  </div>
));

jest.mock('./VehicleMaintenanceSection', () => ({ vehicles, selectedVehicleId, periodControls }) => (
  <div>
    <span>Maintenance for {vehicles.find((vehicle) => vehicle._id === selectedVehicleId)?.vehicleNumber}</span>
    {periodControls}
  </div>
));

jest.mock('./VehicleMonthlyTripKm', () => ({ vehicleId, periodControls }) => (
  <div>
    <span>Trip KM for {vehicleId}</span>
    {periodControls}
  </div>
));

jest.mock('../driver/VehicleWarrantyDetails', () => ({ vehicle, periodControls }) => (
  <div>
    <span>Warranty for {vehicle?.vehicleNumber}</span>
    {periodControls}
  </div>
));

jest.mock('../driver/VehicleTyreDetails', () => ({ vehicle, periodControls }) => (
  <div>
    <span>Tyres for {vehicle?.vehicleNumber}</span>
    {periodControls}
  </div>
));

test('uses one vehicle selector for reminders and maintenance', async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const vehicles = [
    { _id: 'vehicle-1', vehicleNumber: 'KA01AB1234' },
    { _id: 'vehicle-2', vehicleNumber: 'KA02CD5678' },
  ];
  const container = document.createElement('div');
  const root = createRoot(container);

  await act(async () => {
    root.render(
      <VehicleReminderMaintenanceSection
        vehicles={vehicles}
        loading={false}
        setVehicles={() => {}}
        onVehicleUpdated={() => {}}
      />
    );
  });

  const combinedVehicleSelect = container.querySelector('#combined-reminder-vehicle');
  expect(combinedVehicleSelect).not.toBeNull();
  expect(combinedVehicleSelect.value).toBe('all');
  expect(container.textContent).toContain('Reminder for KA01AB1234');
  expect(container.textContent).toContain('Maintenance for KA01AB1234');
  expect(container.textContent).toContain('Warranty for KA01AB1234');
  expect(container.textContent).toContain('Tyres for KA01AB1234');
  const content = container.querySelector('details > .dashboard-disclosure-content');
  const sections = Array.from(content.children)
    .filter((child) => child.tagName === 'DETAILS')
    .map((section) => section.querySelector(':scope > summary').textContent.trim());
  expect(sections).toEqual([
    'Warranty Details/Major work done',
    'Reminder / Expiry Dates',
    'Monthly Trip KM',
    'Vehicle Maintenance',
    'Tyre Details',
  ]);
  expect(Array.from(content.children)
    .filter((child) => child.tagName === 'DETAILS')
    .map((section) => section.style.marginTop)).toEqual(['12px', '12px', '12px', '12px', '12px']);

  await act(async () => {
    combinedVehicleSelect.value = 'vehicle-2';
    combinedVehicleSelect.dispatchEvent(new Event('change', { bubbles: true }));
  });

  expect(container.textContent).toContain('Reminder for KA02CD5678');
  expect(container.textContent).toContain('Maintenance for KA02CD5678');
  expect(container.textContent).toContain('Warranty for KA02CD5678');
  expect(container.textContent).toContain('Tyres for KA02CD5678');

  await act(async () => root.unmount());
  globalThis.IS_REACT_ACT_ENVIRONMENT = false;
});

test('every section has a period selector and a Download PDF button', async () => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement('div');
  const root = createRoot(container);

  await act(async () => {
    root.render(
      <VehicleReminderMaintenanceSection
        vehicles={[{ _id: 'vehicle-1', vehicleNumber: 'KA01AB1234' }]}
        loading={false}
        setVehicles={() => {}}
        onVehicleUpdated={() => {}}
      />
    );
  });

  const downloads = Array.from(container.querySelectorAll('button')).filter((button) => button.textContent === 'Download PDF');
  expect(downloads).toHaveLength(6);
  const combinedVehicleSelect = container.querySelector('#combined-reminder-vehicle');
  expect(combinedVehicleSelect).not.toBeNull();
  expect(combinedVehicleSelect.value).toBe('all');
  expect(Array.from(combinedVehicleSelect.options).map((option) => option.textContent)).toContain('All vehicles');
  const yearLabels = Array.from(container.querySelectorAll('label')).filter((label) => label.textContent === 'Year');
  const monthLabels = Array.from(container.querySelectorAll('label')).filter((label) => label.textContent === 'Month');
  expect(yearLabels).toHaveLength(5);
  expect(monthLabels).toHaveLength(5);
  expect(container.querySelectorAll('.section-period-form')).toHaveLength(5);

  await act(async () => root.unmount());
  globalThis.IS_REACT_ACT_ENVIRONMENT = false;
});
