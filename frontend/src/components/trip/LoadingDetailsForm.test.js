import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import * as api from '../../api/api';
import LoadingDetailsForm from './LoadingDetailsForm';

jest.mock('../../api/api', () => ({
  setLoadingDetailsWithPhoto: jest.fn(),
}));

function changeInputValue(input, value) {
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  setValue.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

test('loading date accepts and saves the selected time', async () => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  api.setLoadingDetailsWithPhoto.mockResolvedValue({});
  const container = document.createElement('div');
  const root = createRoot(container);

  await act(async () => root.render(
    <LoadingDetailsForm
      tripId="trip-1"
      trip={{ entryMinDate: null }}
      meta={{ routeKmTable: [] }}
      onSaved={jest.fn()}
    />
  ));

  const dateInput = container.querySelector('input[type="date"]');
  const timeInput = container.querySelector('input[type="time"]');
  expect(dateInput).not.toBeNull();
  expect(dateInput.required).toBe(true);
  expect(timeInput).not.toBeNull();
  expect(timeInput.required).toBe(false);
  expect(timeInput.step).toBe('900');
  await act(async () => {
    changeInputValue(dateInput, '2026-04-15');
    changeInputValue(timeInput, '13:45');
    changeInputValue(container.querySelector('input[placeholder="e.g. 17.8"]'), '17.8');
  });
  await act(async () => container.querySelector('form').dispatchEvent(
    new Event('submit', { bubbles: true, cancelable: true })
  ));

  expect(api.setLoadingDetailsWithPhoto).toHaveBeenCalledWith(
    'trip-1',
    expect.objectContaining({ loadingDate: new Date('2026-04-15T13:45').toISOString() }),
    null
  );
  await act(async () => root.unmount());
  global.IS_REACT_ACT_ENVIRONMENT = false;
});

test('saves the loading date when the optional time is omitted', async () => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  api.setLoadingDetailsWithPhoto.mockResolvedValue({});
  const container = document.createElement('div');
  const root = createRoot(container);

  await act(async () => root.render(
    <LoadingDetailsForm
      tripId="trip-1"
      trip={{ entryMinDate: null }}
      meta={{ routeKmTable: [] }}
      onSaved={jest.fn()}
    />
  ));

  await act(async () => {
    changeInputValue(container.querySelector('input[type="date"]'), '2026-04-15');
    changeInputValue(container.querySelector('input[placeholder="e.g. 17.8"]'), '17.8');
  });
  await act(async () => container.querySelector('form').dispatchEvent(
    new Event('submit', { bubbles: true, cancelable: true })
  ));

  expect(api.setLoadingDetailsWithPhoto).toHaveBeenCalledWith(
    'trip-1',
    expect.objectContaining({ loadingDate: new Date('2026-04-15T00:00').toISOString() }),
    null
  );
  await act(async () => root.unmount());
  global.IS_REACT_ACT_ENVIRONMENT = false;
});
