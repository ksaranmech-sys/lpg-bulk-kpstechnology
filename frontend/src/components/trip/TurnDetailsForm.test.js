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
      }}
      meta={{ routeKmTable: [] }}
    />
  ));

  const dateInput = container.querySelector('input[type="datetime-local"]');
  expect(dateInput).not.toBeNull();
  expect(dateInput.step).toBe('900');
  await act(async () => {
    changeInputValue(container.querySelector('input[type="number"]'), '2');
    changeInputValue(dateInput, '2026-04-15T14:30');
  });
  await act(async () => container.querySelector('form').dispatchEvent(
    new Event('submit', { bubbles: true, cancelable: true })
  ));

  expect(api.setTurnDetails).toHaveBeenCalledWith(
    'trip-1',
    expect.objectContaining({ turnDate: new Date('2026-04-15T14:30').toISOString() })
  );
  expect(api.closeTrip).toHaveBeenCalledWith('trip-1');
  await act(async () => root.unmount());
  global.IS_REACT_ACT_ENVIRONMENT = false;
});
