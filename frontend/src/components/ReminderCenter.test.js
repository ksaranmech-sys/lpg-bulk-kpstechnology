import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import ReminderCenter from './ReminderCenter';

test('automatically shows all reminders when loaded and again after a fresh mount', async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement('div');
  const root = createRoot(container);
  const reminders = [
    {
      key: 'document-1',
      type: 'document',
      vehicleNumber: 'KA01AB1234',
      itemName: 'Insurance',
      statusText: '01/01/2000 (Expired)',
    },
    {
      key: 'maintenance-1',
      type: 'maintenance',
      vehicleNumber: 'KA01AB1234',
      itemName: 'Clutch Oil',
      statusText: 'Overdue by 4,248 km',
    },
  ];

  await act(async () => root.render(<ReminderCenter reminders={[]} />));
  expect(container.querySelector('button')).toBeNull();

  await act(async () => root.render(<ReminderCenter reminders={reminders} />));
  const button = container.querySelector('.reminder-button');
  expect(button.textContent).toContain('Vehicle maintenance and reminders');
  expect(button.textContent).toContain('2');

  expect(container.querySelector('[role="dialog"]')).not.toBeNull();
  expect(container.textContent).toContain('Reminder: Vehicle Maintenance and Expiry Dates');
  expect(container.textContent).toContain('These components are due soon or overdue:');
  expect(container.textContent).toContain('KA01AB1234 - Clutch Oil - Overdue by 4,248 km');
  expect(container.textContent).toContain('KA01AB1234 - Insurance - 01/01/2000 (Expired)');

  await act(async () => container.querySelector('[role="dialog"] button').click());
  expect(container.querySelector('[role="dialog"]')).toBeNull();

  await act(async () => button.click());
  expect(container.querySelector('[role="dialog"]')).not.toBeNull();

  await act(async () => container.querySelector('[role="dialog"] button').click());
  expect(container.querySelector('[role="dialog"]')).toBeNull();

  await act(async () => root.render(<ReminderCenter reminders={reminders} />));
  expect(container.querySelector('[role="dialog"]')).toBeNull();

  const updatedReminders = [
    ...reminders,
    {
      key: 'maintenance-2',
      type: 'maintenance',
      vehicleNumber: 'KA02CD5678',
      itemName: 'Engine Oil',
      statusText: 'Due in 50 km',
    },
  ];
  await act(async () => root.render(<ReminderCenter reminders={updatedReminders} />));
  expect(container.querySelector('[role="dialog"]')).not.toBeNull();
  expect(container.textContent).toContain('KA02CD5678 - Engine Oil - Due in 50 km');

  await act(async () => container.querySelector('[role="dialog"] button').click());
  expect(container.querySelector('[role="dialog"]')).toBeNull();

  await act(async () => root.unmount());
  const refreshedRoot = createRoot(container);
  await act(async () => refreshedRoot.render(<ReminderCenter reminders={reminders} />));
  expect(container.querySelector('[role="dialog"]')).not.toBeNull();

  await act(async () => refreshedRoot.unmount());
  globalThis.IS_REACT_ACT_ENVIRONMENT = false;
});
