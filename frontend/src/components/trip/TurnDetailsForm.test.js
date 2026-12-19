import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import * as api from '../../api/api';
import TurnDetailsForm from './TurnDetailsForm';

const mockNavigate = jest.fn();

jest.mock('react-router-dom', () => ({
  ...jest.requireActual('react-router-dom'),
  useNavigate: () => mockNavigate,
}));

jest.mock('../../api/api', () => ({
  setTurnDetails: jest.fn(),
  closeTrip: jest.fn(),
}));

function changeInputValue(input, value) {
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  setValue.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

test('Load Turn accepts date and time in 15-minute slots and saves the timestamp', async () => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  api.setTurnDetails.mockResolvedValue({});
  api.closeTrip.mockResolvedValue({});
  const container = document.createElement('div');
  const root = createRoot(container);

  await act(async () => root.render(
    <TurnDetailsForm
      tripId="trip-1"
      trip={{
        loadingLocation: 'Loading',
        loadingDate: '2026-04-14T00:00:00.000Z',
        unloadingLocation: 'Unloading',
        unloadingDate: '2026-04-15T00:00:00.000Z',
        fillingOrderLocation: 'Loading',
      }}
      meta={{ routeKmTable: [{ loadingLocation: 'Loading', unloadingLocation: 'Unloading', km: 792 }] }}
    />
  ));

  const returnKmField = Array.from(container.querySelectorAll('.field'))
    .find((field) => field.querySelector('label')?.textContent === 'Trip KM Return (Two Way)');
  expect(returnKmField.querySelector('input').value).toBe('792');
  expect(returnKmField.querySelector('input').readOnly).toBe(true);
  expect(container.textContent).not.toContain('Manual KM Return');

  const dateInput = container.querySelector('input[type="date"]');
  const timeInput = container.querySelector('input[type="time"]');
  expect(dateInput).not.toBeNull();
  expect(timeInput.step).toBe('60');
  await act(async () => {
    const turnNumberField = Array.from(container.querySelectorAll('.field'))
      .find((field) => field.querySelector('label')?.textContent === 'Turn Number');
    changeInputValue(turnNumberField.querySelector('input'), '2');
    changeInputValue(dateInput, '2026-04-15');
    changeInputValue(timeInput, '14:30');
  });
  await act(async () => container.querySelector('form').dispatchEvent(
    new Event('submit', { bubbles: true, cancelable: true })
  ));

  expect(api.setTurnDetails).toHaveBeenCalledWith(
    'trip-1',
    expect.objectContaining({
      turnDate: new Date('2026-04-15T14:30').toISOString(),
      fillingOrderLocation: 'Loading',
    })
  );
  expect(api.setTurnDetails.mock.calls[0][1]).not.toHaveProperty('manualKmReturn');
  expect(api.closeTrip).not.toHaveBeenCalled();
  expect(mockNavigate).toHaveBeenCalledWith('/');
  await act(async () => root.unmount());
  global.IS_REACT_ACT_ENVIRONMENT = false;
});

test('uses the normal unloading location as the Load Turn return KM target on diverted trips', async () => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement('div');
  const root = createRoot(container);

  await act(async () => root.render(
    <TurnDetailsForm
      tripId="trip-divert"
      trip={{
        loadingLocation: 'Loading',
        loadingDate: '2026-04-14T00:00:00.000Z',
        unloadingLocation: 'Unloading',
        unloadingDate: '2026-04-15T00:00:00.000Z',
        fillingOrderLocation: 'Filling Order',
        isDiverted: true,
        divertUnloadingLocation: 'Diverted',
        divertDate: '2026-04-16T00:00:00.000Z',
      }}
      meta={{
        routeKmTable: [
          { loadingLocation: 'Filling Order', unloadingLocation: 'Unloading', km: 310 },
          { loadingLocation: 'Filling Order', unloadingLocation: 'Diverted', km: 410 },
        ],
      }}
    />
  ));

  const returnKmField = Array.from(container.querySelectorAll('.field'))
    .find((field) => field.querySelector('label')?.textContent === 'Trip KM Return (Two Way)');
  expect(returnKmField.querySelector('input').value).toBe('310');

  await act(async () => root.unmount());
  global.IS_REACT_ACT_ENVIRONMENT = false;
});

test('requires a manual return KM when the Load Turn route has no table default', async () => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  api.setTurnDetails.mockClear();
  api.closeTrip.mockClear();
  api.setTurnDetails.mockResolvedValue({});
  api.closeTrip.mockResolvedValue({});
  const container = document.createElement('div');
  const root = createRoot(container);

  await act(async () => root.render(
    <TurnDetailsForm
      tripId="trip-no-return-route"
      trip={{
        loadingLocation: 'Loading',
        loadingDate: '2026-04-14T00:00:00.000Z',
        unloadingLocation: 'Unloading',
        unloadingDate: '2026-04-15T00:00:00.000Z',
        fillingOrderLocation: 'Filling Order',
      }}
      meta={{ routeKmTable: [] }}
    />
  ));

  const form = container.querySelector('form');
  const returnKmField = Array.from(form.querySelectorAll('.field'))
    .find((field) => field.querySelector('label')?.textContent === 'Manual KM Return (One Way) (Required)');
  const manualKmInput = returnKmField.querySelector('input');
  expect(manualKmInput.required).toBe(true);
  expect(manualKmInput.placeholder).toBe('Required');

  await act(async () => {
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await Promise.resolve();
  });
  expect(container.textContent).toContain('Enter the required manual return KM for the route to the unloading location.');
  expect(api.setTurnDetails).not.toHaveBeenCalled();

  const turnNumberInput = Array.from(form.querySelectorAll('.field'))
    .find((field) => field.querySelector('label')?.textContent === 'Turn Number')
    .querySelector('input');
  const turnDateInput = form.querySelector('input[type="date"]');
  const turnTimeInput = form.querySelector('input[type="time"]');
  await act(async () => {
    changeInputValue(manualKmInput, '525');
    changeInputValue(turnNumberInput, '3');
    changeInputValue(turnDateInput, '2026-04-15');
    changeInputValue(turnTimeInput, '14:30');
  });
  await act(async () => form.dispatchEvent(
    new Event('submit', { bubbles: true, cancelable: true })
  ));
  expect(api.setTurnDetails).toHaveBeenCalledWith(
    'trip-no-return-route',
    expect.objectContaining({ manualKmReturn: 525 })
  );
  expect(api.closeTrip).not.toHaveBeenCalled();
  expect(mockNavigate).toHaveBeenCalledWith('/');

  await act(async () => root.unmount());
  global.IS_REACT_ACT_ENVIRONMENT = false;
});

test('defaults the filling order location to the loading location and allows closing', async () => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  api.setTurnDetails.mockClear();
  const container = document.createElement('div');
  const root = createRoot(container);

  await act(async () => root.render(
    <TurnDetailsForm
      tripId="trip-no-filling-location"
      trip={{
        loadingLocation: 'Loading',
        loadingDate: '2026-04-14T00:00:00.000Z',
        unloadingLocation: 'Unloading',
        unloadingDate: '2026-04-15T00:00:00.000Z',
      }}
      meta={{ routeKmTable: [] }}
    />
  ));

  const fillingInput = Array.from(container.querySelectorAll('.field'))
    .find((field) => field.querySelector('label')?.textContent === 'Filling Order Location')
    .querySelector('input');
  expect(fillingInput.value).toBe('Loading');
  expect(container.querySelector('button').disabled).toBe(false);
  expect(api.setTurnDetails).not.toHaveBeenCalled();

  await act(async () => root.unmount());

  global.IS_REACT_ACT_ENVIRONMENT = false;
});
