import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import VerificationCombinedSection from './VerificationCombinedSection';

jest.mock('../../components/SearchableVehicleSelect', () => {
  const ReactRuntime = require('react');
  return ({ id, vehicles, value, onChange }) => ReactRuntime.createElement(
    'select',
    { id, value, onChange: (event) => onChange(event.target.value) },
    vehicles.map((vehicle) => ReactRuntime.createElement(
      'option',
      { key: vehicle._id, value: vehicle._id },
      vehicle.vehicleNumber
    ))
  );
});

jest.mock('./DashboardDisclosure', () => {
  const ReactRuntime = require('react');
  return ({ children }) => ReactRuntime.createElement('div', null, children);
});

jest.mock('./DieselVerificationSection', () => {
  const ReactRuntime = require('react');
  return ({ selectedVehicleId, month }) => ReactRuntime.createElement(
    'div',
    { 'data-testid': 'diesel' },
    `${selectedVehicleId}|${month}`
  );
});

jest.mock('./AdvanceVerificationSection', () => {
  const ReactRuntime = require('react');
  return ({ selectedVehicleId, month }) => ReactRuntime.createElement(
    'div',
    { 'data-testid': 'advance' },
    `${selectedVehicleId}|${month}`
  );
});

jest.mock('./TollChargeCalculationSection', () => {
  const ReactRuntime = require('react');
  return ({ selectedVehicleId, month }) => ReactRuntime.createElement(
    'div',
    { 'data-testid': 'toll' },
    `${selectedVehicleId}|${month}`
  );
});

function changeValue(element, value) {
  const prototype = element.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  const setValue = Object.getOwnPropertyDescriptor(prototype, 'value').set;
  setValue.call(element, value);
  element.dispatchEvent(new Event('change', { bubbles: true }));
}

test('restores selected vehicle and month after remounting', async () => {
  window.IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear();
  const vehicles = [
    { _id: 'vehicle-1', vehicleNumber: 'KA01AB1234', customer: { _id: 'customer-1' } },
    { _id: 'vehicle-2', vehicleNumber: 'KA02CD5678', customer: { _id: 'customer-1' } },
  ];
  const container = document.createElement('div');
  const firstRoot = createRoot(container);

  await act(async () => firstRoot.render(<VerificationCombinedSection vehicles={vehicles} loading={false} />));
  await act(async () => {
    changeValue(container.querySelector('#verification-vehicle'), 'vehicle-2');
    changeValue(container.querySelector('#verification-month'), '2026-03');
  });
  expect(container.querySelector('[data-testid="diesel"]').textContent).toBe('vehicle-2|2026-03');
  await act(async () => firstRoot.unmount());

  const refreshedRoot = createRoot(container);
  await act(async () => refreshedRoot.render(<VerificationCombinedSection vehicles={vehicles} loading={false} />));

  expect(container.querySelector('#verification-vehicle').value).toBe('vehicle-2');
  expect(container.querySelector('#verification-month').value).toBe('2026-03');
  expect(container.querySelector('[data-testid="diesel"]').textContent).toBe('vehicle-2|2026-03');
  expect(container.querySelector('[data-testid="advance"]').textContent).toBe('vehicle-2|2026-03');
  expect(container.querySelector('[data-testid="toll"]').textContent).toBe('vehicle-2|2026-03');

  await act(async () => refreshedRoot.unmount());
  delete window.IS_REACT_ACT_ENVIRONMENT;
});
